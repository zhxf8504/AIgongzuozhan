import pool from '../database/pool';
import { UserPoints, PointsRecord } from './types';

export class PointsModel {
  /**
   * 初始化用户点数账户（注册时调用）
   */
  static async initUserPoints(userId: number, initialPoints: number = 0): Promise<UserPoints> {
    const result = await pool.query(
      `INSERT INTO user_points (user_id, balance)
       VALUES ($1, $2)
       RETURNING *`,
      [userId, initialPoints]
    );
    return result.rows[0];
  }

  /**
   * 获取用户点数余额
   */
  static async getBalance(userId: number): Promise<number> {
    const result = await pool.query(
      'SELECT balance FROM user_points WHERE user_id = $1',
      [userId]
    );
    return result.rows[0]?.balance || 0;
  }

  /**
   * 增加点数（充值、赠送、调整）
   * 使用事务确保一致性
   */
  static async addPoints(
    userId: number,
    amount: number,
    type: 'recharge' | 'bonus' | 'adjust',
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 更新余额：只有 recharge 类型才计入 total_recharged
      // 使用 ON CONFLICT 实现安全的 UPSERT（PostgreSQL 原生语法）
      const balanceResult = await client.query(
        `INSERT INTO user_points (user_id, balance, total_recharged, total_consumed, updated_at)
         VALUES ($1, $2, 
                CASE WHEN $3 = 'recharge' THEN $2 ELSE (SELECT COALESCE(total_recharged, 0) FROM user_points WHERE user_id = $1) END,
                COALESCE((SELECT total_consumed FROM user_points WHERE user_id = $1), 0),
                CURRENT_TIMESTAMP)
         ON CONFLICT (user_id) DO UPDATE SET
           balance = user_points.balance + $2,
           total_recharged = CASE WHEN $3 = 'recharge' 
                                  THEN user_points.total_recharged + $2 
                                  ELSE user_points.total_recharged END,
           updated_at = CURRENT_TIMESTAMP
         RETURNING balance`,
        [userId, amount, type]
      );

      if (balanceResult.rows.length === 0 || balanceResult.rows[0]?.balance === undefined) {
        throw new Error('Failed to update user points: no rows affected');
      }

      const newBalance = balanceResult.rows[0].balance;

      // 记录流水
      const recordResult = await client.query(
        `INSERT INTO points_records (user_id, type, amount, balance_after, description, related_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [userId, type, amount, newBalance, description, relatedId]
      );

      await client.query('COMMIT');
      return recordResult.rows[0];
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * 消耗点数（生成图片、视频）
   * 使用事务确保一致性，余额不足时抛出错误
   *
   * v4.5（问题八）：支持传入 client，用于「建任务 + 扣点 + 绑定流水」同事务。
   * - 传入 client 时复用其事务（不自行 BEGIN/COMMIT/release），由调用方收口事务。
   * - 不传 client 时保持旧行为：自建连接 + 事务（向后兼容现有调用点）。
   * 余额不足抛出带 code='INSUFFICIENT_BALANCE' 的错误，调用方据此返回 402 / 标 charge_failed。
   *
   * @param client 可选：传入外部 DB client，复用其事务
   */
  static async consumePoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string,
    client?: any
  ): Promise<PointsRecord> {
    const owner = client || await pool.connect();

    try {
      if (!client) {
        await owner.query('BEGIN');
      }

      const cost = Number(amount);
      if (!Number.isInteger(cost) || cost <= 0) {
        throw new Error(`扣点金额不合法: ${amount}`);
      }

      // 检查余额并扣减（余额不足直接拒绝，不会落库为可退款任务）
      const balanceResult = await owner.query(
        `UPDATE user_points
         SET balance = balance - $1,
             total_consumed = total_consumed + $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $2 AND balance >= $1
         RETURNING balance`,
        [cost, userId]
      );

      if (balanceResult.rows.length === 0) {
        // 余额不足，抛出可识别错误（调用方据此返回 402 / 标记 charge_failed）
        const err: any = new Error('点数余额不足');
        err.code = 'INSUFFICIENT_BALANCE';
        throw err;
      }

      const newBalance = balanceResult.rows[0].balance;

      // 记录流水（负数）
      const recordResult = await owner.query(
        `INSERT INTO points_records (user_id, type, amount, balance_after, description, related_id)
         VALUES ($1, 'consume', $2, $3, $4, $5)
         RETURNING *`,
        [userId, -cost, newBalance, description, relatedId]
      );

      if (!client) {
        await owner.query('COMMIT');
      }
      return recordResult.rows[0];
    } catch (error) {
      if (!client) {
        await owner.query('ROLLBACK');
      }
      throw error;
    } finally {
      if (!client && owner.release) {
        owner.release();
      }
    }
  }

  /**
   * 退回点数（生成失败时补偿）
   * 使用事务确保一致性
   *
   * v4.5 改造：
   * - 问题一：接受 client 参数，复用传入连接，确保退点在同一事务内。
   * - 问题三：新增 sourceConsumeRecordId，退款流水绑定原消费流水 ID，写入 source_consume_record_id。
   * - 问题五：金额不取 Math.abs，外部金额非法直接拒绝（资金系统不帮错误参数纠正）。
   * - 四审-3：sourceConsumeRecordId 强制必传有效正整数，防止绕过统一服务跳过幂等检查。
   * - 五审-1：应用层查到已退点时抛 code='REFUND_ALREADY_EXISTS'，便于统一服务识别为幂等成功。
   *
   * @param sourceConsumeRecordId 原消费流水 ID（绑定幂等，必传有效正整数）
   * @param client 可选：传入外部 DB client，复用其事务
   */
  static async refundPoints(
    userId: number,
    amount: number,
    description: string | undefined,
    relatedId: string | undefined,
    sourceConsumeRecordId: number,
    client?: any
  ): Promise<PointsRecord> {
    const owner = client || await pool.connect();

    try {
      if (!client) {
        await owner.query('BEGIN');
      }

      // ========== 问题五：金额硬校验，外部金额不取 Math.abs，非法直接拒绝 ==========
      const refundAmount = Number(amount);
      if (!Number.isInteger(refundAmount) || refundAmount <= 0) {
        throw new Error(`退点金额不合法: ${amount}`);
      }

      // ========== 四审-3：sourceConsumeRecordId 强制必传有效正整数 ==========
      if (!Number.isInteger(sourceConsumeRecordId) || sourceConsumeRecordId <= 0) {
        throw new Error(`sourceConsumeRecordId 必须传入有效原消费流水ID: ${sourceConsumeRecordId}`);
      }

      // ========== 问题三：用 source_consume_record_id 做应用层幂等 ==========
      const existing = await owner.query(
        `SELECT id FROM points_records
         WHERE user_id = $1
           AND type = 'refund'
           AND source_consume_record_id = $2`,
        [userId, sourceConsumeRecordId]
      );
      if (existing.rows.length > 0) {
        // ========== 五审-1：已退点错误带专用 code，统一服务识别为幂等成功 ==========
        const err: any = new Error('该消费流水已退点，无法重复退点');
        err.code = 'REFUND_ALREADY_EXISTS';
        throw err;
      }

      // 退款时 total_consumed 只能减少到0，不能变成负数
      const balanceResult = await owner.query(
        `UPDATE user_points
         SET balance = balance + $1,
             total_consumed = GREATEST(0, total_consumed - $1),
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $2
         RETURNING balance`,
        [refundAmount, userId]
      );

      if (balanceResult.rows.length === 0) {
        throw new Error('User points account not found');
      }

      const newBalance = balanceResult.rows[0].balance;

      // ========== 问题三：插入退款流水时写入 source_consume_record_id ==========
      const recordResult = await owner.query(
        `INSERT INTO points_records
         (user_id, type, amount, balance_after, description, related_id, source_consume_record_id)
         VALUES ($1, 'refund', $2, $3, $4, $5, $6)
         RETURNING *`,
        [userId, refundAmount, newBalance, description, relatedId, sourceConsumeRecordId]
      );

      if (!client) {
        await owner.query('COMMIT');
      }
      return recordResult.rows[0];
    } catch (error) {
      if (!client) {
        await owner.query('ROLLBACK');
      }
      throw error;
    } finally {
      if (!client && owner.release) {
        owner.release();
      }
    }
  }

  /**
   * 获取点数流水记录
   */
  static async getRecords(
    userId: number,
    limit: number = 50,
    offset: number = 0
  ): Promise<PointsRecord[]> {
    const result = await pool.query(
      `SELECT * FROM points_records
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return result.rows;
  }

  /**
   * 获取用户点数统计
   */
  static async getStats(userId: number): Promise<UserPoints | null> {
    const result = await pool.query(
      'SELECT * FROM user_points WHERE user_id = $1',
      [userId]
    );
    return result.rows[0] || null;
  }
}
