/**
 * 充值模型（数据库版）
 */
import pool from '../database/pool';

export interface RechargeOrder {
  id: number;
  userId: number;
  orderId: string;
  amount: number;
  points: number;
  paymentMethod: 'wechat' | 'alipay';
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  tradeNo?: string;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

export class RechargeModel {
  static async createOrder(
    userId: number,
    amount: number,
    points: number,
    paymentMethod: 'wechat' | 'alipay'
  ): Promise<RechargeOrder> {
    const orderId = `RCH${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}${Date.now().toString().slice(-6)}`;
    const result = await pool.query(
      `INSERT INTO recharge_orders (order_no, user_id, amount, points, payment_method, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       RETURNING *`,
      [orderId, userId, amount, points, paymentMethod]
    );
    return this.mapRow(result.rows[0]);
  }

  static async getOrderByOrderId(orderId: string): Promise<RechargeOrder | null> {
    const result = await pool.query(
      'SELECT * FROM recharge_orders WHERE order_no = $1',
      [orderId]
    );
    if (!result.rows[0]) return null;
    return this.mapRow(result.rows[0]);
  }

  static async updateOrderStatus(
    orderId: string,
    status: 'pending' | 'paid' | 'cancelled' | 'failed',
    tradeNo?: string
  ): Promise<RechargeOrder | null> {
    const result = await pool.query(
      `UPDATE recharge_orders
       SET status = $1::varchar,
           trade_no = COALESCE($2, trade_no),
           paid_at = CASE WHEN $1::varchar = 'paid' THEN CURRENT_TIMESTAMP ELSE paid_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE order_no = $3
       RETURNING *`,
      [status, tradeNo || null, orderId]
    );
    if (!result.rows[0]) return null;
    return this.mapRow(result.rows[0]);
  }

  /**
   * 原子性幂等更新：仅当订单状态为 pending 时才更新为 paid
   * 返回 true 表示成功更新（可安全发放积分），false 表示订单已被处理过
   */
  static async updateOrderStatusIfPending(
    orderId: string,
    status: 'paid' | 'failed',
    tradeNo?: string
  ): Promise<boolean> {
    const result = await pool.query(
      `UPDATE recharge_orders
       SET status = $1::varchar,
           trade_no = COALESCE($2, trade_no),
           paid_at = CASE WHEN $1::varchar = 'paid' THEN CURRENT_TIMESTAMP ELSE paid_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE order_no = $3 AND status = 'pending'
       RETURNING *`,
      [status, tradeNo || null, orderId]
    );
    return result.rows.length > 0;
  }

  static async getUserRechargeHistory(
    userId: number,
    limit: number = 20,
    offset: number = 0
  ): Promise<RechargeOrder[]> {
    const result = await pool.query(
      `SELECT * FROM recharge_orders
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return result.rows.map(this.mapRow);
  }

  private static mapRow(row: any): RechargeOrder {
    return {
      id: row.id,
      userId: row.user_id,
      orderId: row.order_no,
      amount: parseFloat(row.amount),
      points: row.points,
      paymentMethod: row.payment_method,
      status: row.status,
      tradeNo: row.trade_no,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      paidAt: row.paid_at,
    };
  }
}
