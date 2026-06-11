import pool from '../database/pool';
import { AuthRequest } from '../middlewares/auth';

export interface Message {
  id: number;
  sender_id: number | null;
  sender_email?: string;
  target_user_id: number | null;
  title: string;
  content: string;
  type: 'announcement' | 'notification' | 'system';
  is_read: boolean;
  created_at: string;
  read_at: string | null;
  expires_at: string | null;
}

export class MessageModel {
  /**
   * 获取用户的消息列表（含系统广播消息）
   */
  static async getUserMessages(userId: number, unreadOnly: boolean = false): Promise<Message[]> {
    let query = `
      SELECT m.*, u.email as sender_email
      FROM messages m
      LEFT JOIN users u ON m.sender_id = u.id
      WHERE m.target_user_id = $1 OR m.target_user_id IS NULL
    `;
    const params: any[] = [userId];

    if (unreadOnly) {
      query += ' AND m.is_read = FALSE';
    }

    query += ' ORDER BY m.created_at DESC LIMIT 100';

    const result = await pool.query(query, params);
    return result.rows;
  }

  /**
   * 获取未读消息数量
   */
  static async getUnreadCount(userId: number): Promise<number> {
    const result = await pool.query(
      `SELECT COUNT(*) as count FROM messages
       WHERE (target_user_id = $1 OR target_user_id IS NULL) AND is_read = FALSE`,
      [userId]
    );
    return parseInt(result.rows[0]?.count || '0');
  }

  /**
   * 标记消息为已读
   */
  static async markAsRead(messageId: number, userId: number): Promise<void> {
    await pool.query(
      `UPDATE messages SET is_read = TRUE, read_at = NOW()
       WHERE id = $1 AND (target_user_id = $2 OR target_user_id IS NULL)`,
      [messageId, userId]
    );
  }

  /**
   * 标记所有消息为已读
   */
  static async markAllAsRead(userId: number): Promise<void> {
    await pool.query(
      `UPDATE messages SET is_read = TRUE, read_at = NOW()
       WHERE (target_user_id = $1 OR target_user_id IS NULL) AND is_read = FALSE`,
      [userId]
    );
  }

  /**
   * 删除消息
   */
  static async deleteMessage(messageId: number, userId: number): Promise<void> {
    await pool.query(
      `DELETE FROM messages WHERE id = $1 AND (target_user_id = $2 OR target_user_id IS NULL)`,
      [messageId, userId]
    );
  }

  /**
   * 管理员发送消息（给特定用户或全体用户）
   */
  static async sendMessage(
    senderId: number,
    title: string,
    content: string,
    targetUserId: number | null,
    type: 'announcement' | 'notification' | 'system' = 'notification'
  ): Promise<Message> {
    const result = await pool.query(
      `INSERT INTO messages (sender_id, target_user_id, title, content, type)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [senderId, targetUserId, title, content, type]
    );
    return result.rows[0];
  }

  /**
   * 管理员获取所有消息（用于管理控制台）
   */
  static async getAllMessages(limit: number = 50, offset: number = 0): Promise<Message[]> {
    const result = await pool.query(
      `SELECT m.*, u.email as sender_email, tu.email as target_email
       FROM messages m
       LEFT JOIN users u ON m.sender_id = u.id
       LEFT JOIN users tu ON m.target_user_id = tu.id
       ORDER BY m.created_at DESC
       LIMIT $1 OFFSET $2`,
      [limit, offset]
    );
    return result.rows;
  }
}
