import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { UserModel } from '../models/UserModel';
import { PointsModel } from '../models/PointsModel';
import pool from '../database/pool';

export class AdminController {
  /**
   * 获取用户列表
   * GET /api/admin/users
   */
  static async getUsers(req: AuthRequest, res: Response) {
    try {
      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;
      const status = req.query.status as string | undefined;

      // 使用 JOIN 一次性获取用户和点数，避免 N+1 查询
      let query = `
        SELECT
          u.id, u.email, u.phone, u.role, u.status, u.created_at,
          COALESCE(up.balance, 0) as points
        FROM users u
        LEFT JOIN user_points up ON u.id = up.user_id
      `;
      const params: any[] = [];

      if (status) {
        query += ' WHERE u.status = $1';
        params.push(status);
      }

      query += ' ORDER BY u.created_at DESC LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
      params.push(limit, offset);

      const result = await pool.query(query, params);
      const total = await UserModel.count(status);

      const users = result.rows.map(row => ({
        id: row.id,
        email: row.email,
        phone: row.phone,
        role: row.role,
        status: row.status,
        points: parseInt(row.points) || 0,
        createdAt: row.created_at,
      }));

      return res.status(200).json({
        users,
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

  /**
   * 审核用户（通过/拒绝）
   * POST /api/admin/users/:id/approve
   */
  static async approveUser(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      const { status } = req.body; // 'active' or 'disabled'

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

  /**
   * 手动调整用户点数（加点/减点）
   * POST /api/admin/users/:id/adjust-points
   */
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

      // 加点或减点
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

  /**
   * 获取系统统计数据
   * GET /api/admin/stats
   */
  static async getStats(req: AuthRequest, res: Response) {
    try {
      // 总用户数
      const totalUsers = await UserModel.count();
      const activeUsers = await UserModel.count('active');
      const reviewingUsers = await UserModel.count('reviewing');

      // 今日生成统计
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const generationsResult = await pool.query(
        `SELECT type, COUNT(*) as count
         FROM generations
         WHERE created_at >= $1
         GROUP BY type`,
        [todayStart]
      );

      const todayImages = generationsResult.rows.find((r) => r.type === 'image')?.count || 0;
      const todayVideos = generationsResult.rows.find((r) => r.type === 'video')?.count || 0;

      // 预计营收（已充值金额）
      const revenueResult = await pool.query(
        `SELECT SUM(amount) as total
         FROM recharge_orders
         WHERE status = 'paid'`
      );

      const totalRevenue = parseFloat(revenueResult.rows[0]?.total || 0);

      return res.status(200).json({
        users: {
          total: totalUsers,
          active: activeUsers,
          reviewing: reviewingUsers,
        },
        todayGenerations: {
          images: parseInt(todayImages),
          videos: parseInt(todayVideos),
        },
        revenue: {
          total: totalRevenue,
          currency: 'CNY',
        },
      });
    } catch (error) {
      console.error('Get stats error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取API调用日志
   * GET /api/admin/api-logs
   */
  static async getApiLogs(req: AuthRequest, res: Response) {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await pool.query(
        `SELECT * FROM api_logs
         ORDER BY created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      );

      return res.status(200).json({
        logs: result.rows,
        pagination: {
          limit,
          offset,
          count: result.rows.length,
        },
      });
    } catch (error) {
      console.error('Get API logs error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 删除用户
   * DELETE /api/admin/users/:id
   */
  static async deleteUser(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);

      // 检查用户是否存在
      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // 不允许删除管理员账户
      if (user.role === 'admin') {
        return res.status(403).json({ error: 'Cannot delete admin account' });
      }

      // 删除用户（数据库外键设置了 CASCADE，关联数据会自动删除）
      const deleted = await UserModel.delete(userId);

      if (!deleted) {
        return res.status(500).json({ error: 'Failed to delete user' });
      }

      return res.status(200).json({
        message: 'User deleted successfully',
        userId,
      });
    } catch (error) {
      console.error('Delete user error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
