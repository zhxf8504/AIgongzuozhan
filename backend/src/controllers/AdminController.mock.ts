/**
 * 管理员控制器 (Mock版本)
 */
import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { UserModel } from '../models/UserModel.mock';
import { PointsModel } from '../models/PointsModel.mock';

export class AdminController {
  static async getUsers(req: AuthRequest, res: Response) {
    try {
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;
      const status = req.query.status as string | undefined;

      const users = await UserModel.list(limit, offset, status);
      const total = await UserModel.count(status);

      const usersWithPoints = await Promise.all(
        users.map(async (user) => {
          const balance = await PointsModel.getBalance(user.id);
          return {
            id: user.id,
            email: user.email,
            phone: user.phone,
            role: user.role,
            status: user.status,
            points: balance,
            createdAt: user.created_at,
          };
        })
      );

      return res.status(200).json({
        users: usersWithPoints,
        pagination: {
          limit,
          offset,
          total,
        },
      });
    } catch (error) {
      console.error('Get users error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async approveUser(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      const { status } = req.body;

      if (!['active', 'disabled'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const updatedUser = await UserModel.updateStatus(userId, status);

      return res.status(200).json({
        message: `User ${status === 'active' ? 'approved' : 'rejected'}`,
        user: {
          id: updatedUser.id,
          email: updatedUser.email,
          status: updatedUser.status,
        },
      });
    } catch (error) {
      console.error('Approve user error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async adjustPoints(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      const { amount, description } = req.body;

      if (!amount || amount === 0) {
        return res.status(400).json({ error: 'Invalid amount' });
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      if (amount > 0) {
        await PointsModel.addPoints(userId, amount, 'adjust', description || '管理员调整');
      } else {
        await PointsModel.consumePoints(userId, Math.abs(amount), description || '管理员调整');
      }

      const newBalance = await PointsModel.getBalance(userId);

      return res.status(200).json({
        message: 'Points adjusted successfully',
        userId,
        adjustment: amount,
        newBalance,
      });
    } catch (error: any) {
      if (error.message === 'Insufficient points balance') {
        return res.status(400).json({ error: 'Insufficient points to deduct' });
      }
      console.error('Adjust points error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async getStats(req: AuthRequest, res: Response) {
    try {
      const totalUsers = await UserModel.count();
      const activeUsers = await UserModel.count('active');
      const reviewingUsers = await UserModel.count('reviewing');

      return res.status(200).json({
        users: {
          total: totalUsers,
          active: activeUsers,
          reviewing: reviewingUsers,
        },
        todayGenerations: {
          images: 0, // Mock数据
          videos: 0,
        },
        revenue: {
          total: 0,
          currency: 'CNY',
        },
      });
    } catch (error) {
      console.error('Get stats error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async getApiLogs(req: AuthRequest, res: Response) {
    try {
      return res.status(200).json({
        logs: [], // Mock空数据
        pagination: {
          limit: 100,
          offset: 0,
          count: 0,
        },
      });
    } catch (error) {
      console.error('Get API logs error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
