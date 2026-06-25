import { Pool } from 'pg';
import { PointsModel } from '../../models/PointsModel';

/**
 * 按消费流水退点服务（图片生成等「前端直扣点、不建任务表」路径专用）
 *
 * 背景：
 * - 角色/场景/物品图片生成走前端 POST /api/points/consume 直接扣点，
 *   不创建 generation_tasks/render_tasks 行，因此统一退点服务 SyncRefundChecker
 *   够不到这条路径。
 * - 该服务以「原消费流水 ID」为幂等键退点，供 OrphanConsumeRefundChecker 兜底扫描调用。
 *
 * 资金安全要点（与 UnifiedRefundService 一致）：
 * - 金额一律取原消费流水 amount 的绝对值（已校验为负数），绝不信任外部金额。
 * - 退点流水绑定 source_consume_record_id，DB 唯一索引 uq_points_refund_source_consume 保证幂等。
 * - 已退点（REFUND_ALREADY_EXISTS / PG 23505）视为幂等成功，不重复加钱。
 * - 退点成功后把原消费流水 settled_at 置 NOW()，作为终态，避免兜底扫描器重复命中。
 */
export class PointsRefundService {
  /**
   * 按消费流水 ID 退点（幂等）。所有锁/事务收口在此方法。
   *
   * @param pool             连接池
   * @param consumeRecordId  原消费流水 ID（points_records.id，type='consume'）
   * @param reason           退点原因（写入退点流水 description）
   * @param expectUserId     可选：期望用户 ID，用于一致性校验（不传则以流水为准）
   */
  static async refundByConsumeRecord(
    pool: Pool,
    consumeRecordId: number,
    reason: string,
    expectUserId?: number
  ): Promise<{ success: boolean; message: string; refunded?: number; balanceAfter?: number; refundRecordId?: number }> {
    if (!Number.isInteger(consumeRecordId) || consumeRecordId <= 0) {
      return { success: false, message: `consumeRecordId 非法: ${consumeRecordId}` };
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1) 锁定原消费流水
      const consumeRes = await client.query(
        `SELECT id, user_id, type, amount, related_id, description
         FROM points_records
         WHERE id = $1
         FOR UPDATE`,
        [consumeRecordId]
      );
      if (consumeRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, message: `原消费流水不存在: id=${consumeRecordId}` };
      }
      const consume = consumeRes.rows[0];

      // 2) 强校验：必须是 consume 流水 + 金额为负 + 用户一致（数据问题一律不退）
      if (consume.type !== 'consume') {
        await client.query('ROLLBACK');
        return { success: false, message: `流水类型非 consume: ${consume.type}` };
      }
      if (expectUserId != null && consume.user_id !== expectUserId) {
        await client.query('ROLLBACK');
        return { success: false, message: `消费流水归属用户不匹配: ${consume.user_id} != ${expectUserId}` };
      }
      if (!(Number(consume.amount) < 0)) {
        // 全局约定：consume.amount 必须为负，正数/0 视为脏数据，禁止 Math.abs 自纠正
        await client.query('ROLLBACK');
        return { success: false, message: `消费流水金额非负数(${consume.amount})，疑似脏数据` };
      }

      const userId = consume.user_id;
      const refundAmount = Math.abs(Number(consume.amount));
      if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
        await client.query('ROLLBACK');
        return { success: false, message: `原消费流水金额不合法: ${consume.amount}` };
      }

      // 3) 已退点检查（幂等）：钱已退过则只补结算标记
      const existRefund = await client.query(
        `SELECT id FROM points_records
         WHERE user_id = $1 AND type = 'refund' AND source_consume_record_id = $2`,
        [userId, consume.id]
      );
      if (existRefund.rows.length > 0) {
        await client.query(
          `UPDATE points_records SET settled_at = NOW() WHERE id = $1 AND settled_at IS NULL`,
          [consume.id]
        );
        await client.query('COMMIT');
        return { success: true, message: '该消费流水已退点（幂等成功）', refundRecordId: existRefund.rows[0].id, refunded: refundAmount };
      }

      // 4) 同事务退点（绑定 source_consume_record_id）
      const record = await PointsModel.refundPoints(
        userId,
        refundAmount,
        reason,
        consume.related_id || undefined,
        consume.id,
        client
      );

      // 5) 标记原消费流水为已结算（终态），避免兜底扫描器重复命中
      await client.query(
        `UPDATE points_records SET settled_at = NOW() WHERE id = $1`,
        [consume.id]
      );

      // 6) 写退点通知（与统一退点服务一致）
      await client.query(
        `INSERT INTO refund_notifications (user_id, amount, reason, is_read, created_at)
         VALUES ($1, $2, $3, false, NOW())`,
        [userId, refundAmount, reason]
      );

      await client.query('COMMIT');
      return {
        success: true,
        message: '退点成功',
        refunded: refundAmount,
        balanceAfter: record.balance_after,
        refundRecordId: record.id,
      };
    } catch (error: any) {
      try { await client.query('ROLLBACK'); } catch {}

      // 唯一索引拦截 / 应用层已退点 -> 幂等成功（独立小事务补结算标记）
      if (error?.code === '23505' || error?.code === 'REFUND_ALREADY_EXISTS') {
        try {
          await pool.query(
            `UPDATE points_records SET settled_at = NOW() WHERE id = $1 AND settled_at IS NULL`,
            [consumeRecordId]
          );
        } catch {}
        return { success: true, message: '该消费流水已退点（幂等拦截），按幂等成功处理' };
      }

      return { success: false, message: `退点异常（可重试）: ${error.message}` };
    } finally {
      client.release();
    }
  }
}
