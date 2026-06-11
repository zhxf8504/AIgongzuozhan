import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { PointsModel } from '../models/PointsModel';

export class PointsController {
  /**
   * 获取用户点数余额和统计
   * GET /api/points/balance
   */
  static async getBalance(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const stats = await PointsModel.getStats(req.user.userId);

      if (!stats) {
        return res.status(404).json({ error: 'Points account not found' });
      }

      return res.status(200).json({
        balance: stats.balance,
        totalRecharged: stats.total_recharged,
        totalConsumed: stats.total_consumed,
        updatedAt: stats.updated_at,
      });
    } catch (error) {
      console.error('Get balance error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取点数流水记录
   * GET /api/points/records
   */
  static async getRecords(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const records = await PointsModel.getRecords(req.user.userId, limit, offset);

      return res.status(200).json({
        records: records.map((r) => ({
          id: r.id,
          type: r.type,
          amount: r.amount,
          balanceAfter: r.balance_after,
          description: r.description,
          relatedId: r.related_id,
          createdAt: r.created_at,
        })),
        pagination: {
          limit,
          offset,
          count: records.length,
        },
      });
    } catch (error) {
      console.error('Get records error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 消耗点数（生成图片/视频时调用）
   * POST /api/points/consume
   */
  static async consume(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      // 添加调试日志
      console.log('🔍 Consume points - userId:', req.user.userId, 'type:', typeof req.user.userId);

      // 验证 userId 有效性
      if (!req.user.userId || req.user.userId <= 0) {
        console.log('❌ Invalid userId detected:', req.user.userId);
        return res.status(401).json({
          error: 'Invalid user session. Please log out and log in again.',
          code: 'INVALID_USER_ID'
        });
      }

      const { amount, description, relatedId } = req.body;

      if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Invalid amount' });
      }

      // 记录API日志中的消耗点数（用于成本追溯）
      (req as any)._apiLog = { creditsCharged: amount, requestBody: req.body };

      // 检查余额并消耗点数
      const record = await PointsModel.consumePoints(
        req.user.userId,
        amount,
        description,
        relatedId
      );

      return res.status(200).json({
        message: 'Points consumed successfully',
        consumed: amount,
        balanceAfter: record.balance_after,
        recordId: record.id,
      });
    } catch (error: any) {
      if (error.message === 'Insufficient points balance') {
        return res.status(402).json({ error: 'Insufficient points balance' });
      }
      console.error('Consume points error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 退回点数（生成失败时补偿）
   * POST /api/points/refund
   */
  static async refund(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      if (!req.user.userId || req.user.userId <= 0) {
        return res.status(401).json({
          error: 'Invalid user session. Please log out and log in again.',
          code: 'INVALID_USER_ID'
        });
      }

      const { amount, description, relatedId } = req.body;

      if (!amount || amount <= 0) {
        return res.status(400).json({ error: 'Invalid amount' });
      }

      const record = await PointsModel.refundPoints(
        req.user.userId,
        amount,
        description,
        relatedId
      );

      return res.status(200).json({
        message: 'Points refunded successfully',
        refunded: amount,
        balanceAfter: record.balance_after,
        recordId: record.id,
      });
    } catch (error: any) {
      console.error('Refund points error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
