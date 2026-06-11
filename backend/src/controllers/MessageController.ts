import { Request, Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { MessageModel } from '../models/MessageModel';

export class MessageController {
  /**
   * 获取用户的消息列表
   * GET /api/messages?unreadOnly=true
   */
  static async getMessages(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const unreadOnly = req.query.unreadOnly === 'true';
      const messages = await MessageModel.getUserMessages(req.user.userId, unreadOnly);
      const unreadCount = await MessageModel.getUnreadCount(req.user.userId);

      return res.status(200).json({ messages, unreadCount });
    } catch (error) {
      console.error('Get messages error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 标记消息为已读
   * POST /api/messages/:id/read
   */
  static async markAsRead(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const messageId = parseInt(req.params.id);
      await MessageModel.markAsRead(messageId, req.user.userId);

      return res.status(200).json({ message: 'Message marked as read' });
    } catch (error) {
      console.error('Mark as read error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 标记所有消息为已读
   * POST /api/messages/read-all
   */
  static async markAllAsRead(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      await MessageModel.markAllAsRead(req.user.userId);

      return res.status(200).json({ message: 'All messages marked as read' });
    } catch (error) {
      console.error('Mark all as read error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 删除消息
   * DELETE /api/messages/:id
   */
  static async deleteMessage(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const messageId = parseInt(req.params.id);
      await MessageModel.deleteMessage(messageId, req.user.userId);

      return res.status(200).json({ message: 'Message deleted' });
    } catch (error) {
      console.error('Delete message error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 管理员发送消息（给特定用户或全体用户）
   * POST /api/admin/messages/send
   */
  static async sendMessage(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // 检查管理员权限
      if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
      }

      const { title, content, targetUserId, type } = req.body;

      if (!title || !content) {
        return res.status(400).json({ error: 'Title and content are required' });
      }

      const validTypes = ['announcement', 'notification', 'system'];
      const msgType = type || 'notification';
      if (!validTypes.includes(msgType)) {
        return res.status(400).json({ error: 'Invalid message type' });
      }

      const message = await MessageModel.sendMessage(
        req.user.userId,
        title,
        content,
        targetUserId || null,
        msgType
      );

      return res.status(200).json({
        message: 'Message sent successfully',
        data: message
      });
    } catch (error) {
      console.error('Send message error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 管理员获取所有消息
   * GET /api/admin/messages?limit=50&offset=0
   */
  static async getAllMessages(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Admin access required' });
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const messages = await MessageModel.getAllMessages(limit, offset);

      return res.status(200).json({ messages });
    } catch (error) {
      console.error('Get all messages error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
