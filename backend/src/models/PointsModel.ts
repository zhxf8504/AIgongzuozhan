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
      // 如果 user_points 记录不存在，先创建（UPSERT）
      const balanceResult = await client.query(
        `WITH upsert AS (
           UPDATE user_points
           SET balance = balance + $1,
               total_recharged = total_recharged + CASE WHEN $2 = 'recharge' THEN $1 ELSE 0 END,
               updated_at = CURRENT_TIMESTAMP
           WHERE user_id = $3
           RETURNING balance
         )
         INSERT INTO user_points (user_id, balance, total_recharged, total_consumed, updated_at)
         SELECT $3, $1, CASE WHEN $2 = 'recharge' THEN $1 ELSE 0 END, 0, CURRENT_TIMESTAMP
         WHERE NOT EXISTS (SELECT 1 FROM upsert)
         RETURNING balance`,
        [amount, type, userId]
      );

      const newBalance = balanceResult.rows[0]?.balance;
      if (newBalance === undefined) {
        throw new Error('Failed to update user points: no rows affected');
      }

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
   */
  static async consumePoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 检查余额并扣减
      const balanceResult = await client.query(
        `UPDATE user_points
         SET balance = balance - $1,
             total_consumed = total_consumed + $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $2 AND balance >= $1
         RETURNING balance`,
        [amount, userId]
      );

      if (balanceResult.rows.length === 0) {
        throw new Error('Insufficient points balance');
      }

      const newBalance = balanceResult.rows[0].balance;

      // 记录流水（负数）
      const recordResult = await client.query(
        `INSERT INTO points_records (user_id, type, amount, balance_after, description, related_id)
         VALUES ($1, 'consume', $2, $3, $4, $5)
         RETURNING *`,
        [userId, -amount, newBalance, description, relatedId]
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
   * 退回点数（生成失败时补偿）
   * 使用事务确保一致性
   */
  static async refundPoints(
    userId: number,
    amount: number,
    description?: string,
    relatedId?: string
  ): Promise<PointsRecord> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 退款时 total_consumed 只能减少到0，不能变成负数
      // balance 增加量受 total_consumed 限制，防止 balance 虚高
      const balanceResult = await client.query(
        `UPDATE user_points
         SET balance = balance + LEAST($1, total_consumed),
             total_consumed = GREATEST(0, total_consumed - LEAST($1, total_consumed)),
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $2
         RETURNING balance`,
        [amount, userId]
      );

      if (balanceResult.rows.length === 0) {
        throw new Error('User points account not found');
      }

      const newBalance = balanceResult.rows[0].balance;

      const recordResult = await client.query(
        `INSERT INTO points_records (user_id, type, amount, balance_after, description, related_id)
         VALUES ($1, 'refund', $2, $3, $4, $5)
         RETURNING *`,
        [userId, amount, newBalance, description, relatedId]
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
