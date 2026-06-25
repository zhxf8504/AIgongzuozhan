import { Pool } from 'pg';
import { PointsModel } from '../../models/PointsModel';

/**
 * 退点来源类型
 */
export enum RefundSourceType {
  CLOUD_RENDER = 'cloud_render',
  STORYBOARD = 'storyboard',
  INSPIRATION = 'inspiration',
}

/**
 * ========== 五审-2：云端退款状态白名单 ==========
 * 不可凭空写死。上线前必须先执行 `SELECT DISTINCT status FROM render_tasks;`
 * 统计线上实际状态值，若存在 failed_permanent / FAILED / task_failed /
 * timeout_refund / completed_with_error 等变体，必须补进白名单，
 * 否则合法失败任务会被误挡导致不退点。
 *
 * 支持环境变量 CLOUD_REFUNDABLE_STATUS（逗号分隔）覆盖，便于上线时按实际枚举调整。
 *
 * !!! 上线红线：部署前务必对照 SELECT DISTINCT status FROM render_tasks; 校验本白名单 !!!
 */
const CLOUD_REFUNDABLE_STATUS: string[] = (
  process.env.CLOUD_REFUNDABLE_STATUS || 'failed,timeout,error,cancelled'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * 统一退点服务 - 资金安全执行版 v4.5
 *
 * 关键修复:
 * 问题一: 锁与事务唯一收口在此服务（方案 A），调用方不得自建事务/不得 FOR UPDATE
 * 问题二: 任务行 SELECT ... FOR UPDATE，并先把状态原子切到 refunding
 * 问题三: 退款绑定 source_consume_record_id
 * 问题四: 退款金额来自原消费流水 consume.amount，不信任 task.points_cost
 * 问题五: 外部传入金额不取绝对值，原消费流水才取绝对值
 * 问题十: refund_status 状态机 NULL -> refunding -> refunded
 * 三审-1: generation_tasks 无 engine 字段，按表分开写 SELECT（方案 B）
 * 三审-3: consumeRecordId 以任务表为准 + 强校验 consume 流水
 * 三审-4: 可重试 vs 不可重试错误分流，不可重试提交 invalid_*
 * 三审-5: 已退点视为幂等成功，修正任务 refund_status=refunded
 * 四审-1: 23505 后用独立小事务重确认退款流水，修正用 WHERE refund_status IS NULL
 * 四审-2: CLOUD_RENDER 退款前补 status 白名单，成功任务禁止退款
 * 五审-1: refundPoints() 已退点抛 REFUND_ALREADY_EXISTS，catch 同 23505 走幂等成功
 * 五审-2: 云端白名单对照线上真实枚举（环境变量可覆盖）
 */
export class UnifiedRefundService {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  /**
   * 统一退点入口
   * 注意：调用方不要自己开事务、不要 FOR UPDATE，只传 taskId / sourceId
   */
  async refund(params: {
    userId: number;
    sourceType: RefundSourceType;
    taskId: number;            // 数据库自增 ID（用于锁任务行）
    sourceId: string;          // 业务幂等键，如 render_task:123
    consumeRecordId?: number;  // 调用方期望值，仅用于一致性校验，最终以任务表为准
    reason: string;
    engine?: string;
    expectedCost?: number;     // 任务表 points_cost，仅作校验，不作退款金额
  }): Promise<{ success: boolean; message: string; refundRecordId?: number; refundedAmount?: number }> {

    const client = await this.pool.connect();

    try {
      await client.query('BEGIN');

      const isCloud = params.sourceType === RefundSourceType.CLOUD_RENDER;
      const taskTable = isCloud ? 'render_tasks' : 'generation_tasks';

      // ========== 问题二 + 三审-1：锁任务行 FOR UPDATE，按表分开写 SELECT ==========
      // generation_tasks 无 engine 字段，不能统一查 engine（否则 column does not exist）
      const taskCheck = isCloud
        ? await client.query(
            `SELECT id, user_id, points_cost, refund_status, status, consume_record_id, error_message, engine
             FROM render_tasks
             WHERE id = $1
             FOR UPDATE`,
            [params.taskId]
          )
        : await client.query(
            `SELECT id, user_id, points_cost, refund_status, status, consume_record_id, error_message
             FROM generation_tasks
             WHERE id = $1
             FOR UPDATE`,
            [params.taskId]
          );

      if (taskCheck.rows.length === 0) {
        await client.query('ROLLBACK');
        return { success: false, message: `任务不存在: task_id=${params.taskId}` };
      }

      const task = taskCheck.rows[0];

      if (task.user_id !== params.userId) {
        await client.query('ROLLBACK');
        return { success: false, message: '任务归属用户不匹配' };
      }

      // ========== 问题十：refund_status 状态机判断 ==========
      // refunded -> 幂等成功；其他非 NULL（refunding/no_cost/invalid_*）-> 跳过
      if (task.refund_status === 'refunded') {
        await client.query('ROLLBACK');
        return { success: true, message: '任务已退款（幂等）' };
      }
      if (task.refund_status !== null && task.refund_status !== undefined) {
        await client.query('ROLLBACK');
        return { success: false, message: `任务退款状态为 ${task.refund_status}，不予退款` };
      }

      // 同步任务必须 status = 'failed' 才退（问题六：扣点失败/未完成不退）
      if (!isCloud && task.status !== 'failed') {
        await client.query('ROLLBACK');
        return { success: false, message: `任务状态为 ${task.status}，非 failed，不予退款` };
      }

      // ========== 四审-2 / 五审-2：云端任务退款状态白名单（成功任务绝对不退款）==========
      if (isCloud && !CLOUD_REFUNDABLE_STATUS.includes(task.status)) {
        await client.query('ROLLBACK');
        return { success: false, message: `云端任务状态为 ${task.status}，非失败类状态，不予退款` };
      }

      // ========== 三审-3：consumeRecordId 以任务表为准，不信任调用方 ==========
      const consumeRecordId = task.consume_record_id;

      // 问题六：未绑定消费流水 -> 标记 no_cost（提交，不退款）
      if (!consumeRecordId) {
        await client.query(
          `UPDATE ${taskTable} SET refund_status = 'no_cost', updated_at = NOW() WHERE id = $1`,
          [params.taskId]
        );
        await client.query('COMMIT');
        return { success: false, message: '任务未绑定消费流水，标记 no_cost，不予退款' };
      }

      // 调用方传入值若与任务表不一致 -> 拒绝（数据问题，不重试）
      if (params.consumeRecordId != null && params.consumeRecordId !== consumeRecordId) {
        await client.query(
          `UPDATE ${taskTable} SET refund_status = 'invalid_consume',
             error_message = $2, updated_at = NOW() WHERE id = $1`,
          [params.taskId, `调用方 consumeRecordId(${params.consumeRecordId}) 与任务表(${consumeRecordId}) 不一致`]
        );
        await client.query('COMMIT');
        return { success: false, message: '调用方 consumeRecordId 与任务表不一致，标记 invalid_consume' };
      }

      // ========== 问题二：原子切到 refunding，抢占处理权 ==========
      const claim = await client.query(
        `UPDATE ${taskTable}
         SET refund_status = 'refunding', updated_at = NOW()
         WHERE id = $1 AND refund_status IS NULL`,
        [params.taskId]
      );
      if (claim.rowCount === 0) {
        // 已被其他 worker 抢占
        await client.query('ROLLBACK');
        return { success: false, message: '该任务正在被其他流程退款，跳过' };
      }

      // ========== 锁定 consume 流水（用于读金额 + 后续幂等判定来源）==========
      const consumeRes = await client.query(
        `SELECT id, amount, related_id, user_id, type
         FROM points_records
         WHERE id = $1
         FOR UPDATE`,
        [consumeRecordId]
      );

      // 三审-4：consume 不存在属于数据问题 -> 不可重试，提交 invalid_consume
      if (consumeRes.rows.length === 0) {
        await client.query(
          `UPDATE ${taskTable} SET refund_status = 'invalid_consume',
             error_message = $2, updated_at = NOW() WHERE id = $1`,
          [params.taskId, `原消费流水不存在: consume_record_id=${consumeRecordId}`]
        );
        await client.query('COMMIT');
        return { success: false, message: `原消费流水不存在: consume_record_id=${consumeRecordId}` };
      }

      const consume = consumeRes.rows[0];

      // ========== 三审-3：原消费流水强校验（数据问题一律不可重试）==========
      const invalidConsume = (msg: string, status = 'invalid_consume') => ({ msg, status });
      let invalid: { msg: string; status: string } | null = null;
      if (consume.type !== 'consume') {
        invalid = invalidConsume(`流水类型非 consume: ${consume.type}`);
      } else if (consume.user_id !== params.userId) {
        invalid = invalidConsume(`消费流水归属用户不匹配: ${consume.user_id} != ${params.userId}`);
      } else if (consume.related_id !== params.sourceId) {
        invalid = invalidConsume(`消费流水 related_id(${consume.related_id}) 与 sourceId(${params.sourceId}) 不匹配`);
      } else if (!(Number(consume.amount) < 0)) {
        // 全局约定：consume.amount 必须为负数；正数/0 视为脏数据，禁止 Math.abs 自纠正
        invalid = invalidConsume(`消费流水金额非负数(${consume.amount})，疑似脏数据`, 'invalid_amount');
      }

      if (invalid) {
        await client.query(
          `UPDATE ${taskTable} SET refund_status = $2,
             error_message = $3, updated_at = NOW() WHERE id = $1`,
          [params.taskId, invalid.status, invalid.msg]
        );
        await client.query('COMMIT');
        return { success: false, message: invalid.msg };
      }

      // 三审-5：检查是否已存在对应退款流水（钱已退过）-> 幂等成功
      const existRefund = await client.query(
        `SELECT id FROM points_records
         WHERE user_id = $1 AND type = 'refund' AND source_consume_record_id = $2`,
        [params.userId, consume.id]
      );
      if (existRefund.rows.length > 0) {
        // 钱已经退过，只修正任务状态为 refunded，不再加余额
        if (isCloud) {
          await client.query(
            `UPDATE render_tasks SET refund_status = 'refunded', updated_at = NOW() WHERE id = $1`,
            [params.taskId]
          );
        } else {
          await client.query(
            `UPDATE generation_tasks SET refund_status = 'refunded', refunded_at = NOW(), updated_at = NOW() WHERE id = $1`,
            [params.taskId]
          );
        }
        await client.query('COMMIT');
        return { success: true, message: '该消费流水已退点，修正任务状态为 refunded（幂等成功）', refundRecordId: existRefund.rows[0].id };
      }

      // 问题四/五：退款金额 = 原消费流水绝对值（已校验为负数），task.points_cost 仅校验
      const refundAmount = Math.abs(Number(consume.amount));
      if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
        await client.query(
          `UPDATE ${taskTable} SET refund_status = 'invalid_amount',
             error_message = $2, updated_at = NOW() WHERE id = $1`,
          [params.taskId, `原消费流水金额不合法: ${consume.amount}`]
        );
        await client.query('COMMIT');
        return { success: false, message: `原消费流水金额不合法: ${consume.amount}` };
      }

      // 校验（不阻断退款，仅告警）：task.points_cost 与原消费金额是否一致
      if (params.expectedCost != null && Number(params.expectedCost) !== refundAmount) {
        console.warn(`[UnifiedRefund] points_cost(${params.expectedCost}) 与原消费流水(${refundAmount}) 不一致，以原消费流水为准 task=${params.taskId}`);
      }

      // ========== 问题一/三：使用同一 client + 绑定 source_consume_record_id 退点 ==========
      const record = await PointsModel.refundPoints(
        params.userId,
        refundAmount,
        params.reason,
        params.sourceId,
        consume.id,   // source_consume_record_id
        client        // 同一事务
      );

      // ========== 问题十：refunding -> refunded ==========
      if (isCloud) {
        await client.query(
          `UPDATE render_tasks SET refund_status = 'refunded', updated_at = NOW() WHERE id = $1`,
          [params.taskId]
        );
      } else {
        await client.query(
          `UPDATE generation_tasks SET refund_status = 'refunded', refunded_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [params.taskId]
        );
      }

      // 插入通知记录（同一事务）
      await client.query(
        `INSERT INTO refund_notifications (user_id, amount, reason, is_read, created_at)
         VALUES ($1, $2, $3, false, NOW())`,
        [params.userId, refundAmount, params.reason]
      );

      await client.query('COMMIT');

      return { success: true, message: '退点成功', refundRecordId: record.id, refundedAmount: refundAmount };

    } catch (error: any) {
      // ========== 三审-4：可重试错误 ROLLBACK（refunding 回 NULL 下轮重试）==========
      try { await client.query('ROLLBACK'); } catch {}

      if (error?.code === '23505' || error?.code === 'REFUND_ALREADY_EXISTS') {
        // ========== 四审-1 + 五审-1：唯一索引拦截(23505) 或 应用层查到已退点(REFUND_ALREADY_EXISTS) ==========
        // 两者都表示钱已退过 -> 幂等成功。
        // ROLLBACK 后事务内写入的 refunding 已回滚为 NULL，需开独立小事务重新锁行 +
        // 重新确认 points_records 已有对应退款流水后，用 WHERE refund_status IS NULL OR ='refunding'
        // 把任务改 refunded，避免停留 NULL 被反复退、刷日志。
        const isCloud = params.sourceType === RefundSourceType.CLOUD_RENDER;
        const fixClient = await this.pool.connect();
        try {
          await fixClient.query('BEGIN');

          // 1) 重新锁任务行
          const lockSql = isCloud
            ? `SELECT consume_record_id, refund_status FROM render_tasks WHERE id = $1 FOR UPDATE`
            : `SELECT consume_record_id, refund_status FROM generation_tasks WHERE id = $1 FOR UPDATE`;
          const lockRes = await fixClient.query(lockSql, [params.taskId]);

          if (lockRes.rows.length > 0) {
            const t = lockRes.rows[0];
            // 2) 重新确认确实已有对应退款流水（钱真的退过）
            const confirmed = await fixClient.query(
              `SELECT id FROM points_records
               WHERE user_id = $1 AND type = 'refund' AND source_consume_record_id = $2`,
              [params.userId, t.consume_record_id]
            );
            // 3) 仅在已确认退款流水存在、且任务未处于终态 refunded 时修正
            if (confirmed.rows.length > 0 && t.refund_status !== 'refunded') {
              if (isCloud) {
                await fixClient.query(
                  `UPDATE render_tasks SET refund_status = 'refunded', updated_at = NOW()
                   WHERE id = $1 AND (refund_status IS NULL OR refund_status = 'refunding')`,
                  [params.taskId]
                );
              } else {
                await fixClient.query(
                  `UPDATE generation_tasks SET refund_status = 'refunded', refunded_at = NOW(), updated_at = NOW()
                   WHERE id = $1 AND (refund_status IS NULL OR refund_status = 'refunding')`,
                  [params.taskId]
                );
              }
            }
          }

          await fixClient.query('COMMIT');
        } catch {
          try { await fixClient.query('ROLLBACK'); } catch {}
        } finally {
          fixClient.release();
        }
        return { success: true, message: '该消费流水已退点（幂等拦截），按幂等成功处理' };
      }

      // 其余异常（连接断/死锁/网络）按可重试处理：refunding 已随 ROLLBACK 回 NULL
      return { success: false, message: `退点异常（可重试）: ${error.message}` };
    } finally {
      client.release();
    }
  }
}
