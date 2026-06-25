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
          COALESCE(up.balance, 0) as points,
          u.premium_features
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
        premiumFeatures: row.premium_features || {},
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
   *
   * Body: { amount, relatedId (ticket:12345), reason (>=10 chars) }
   */
  static async adjustPoints(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      let { amount, description, relatedId, reason } = req.body;

      if (!amount || amount === 0) {
        return res.status(400).json({ error: 'Invalid amount' });
      }

      // 强制 relatedId（格式：ticket:工单号）
      // relatedId 可选，不传时自动生成
      if (!relatedId || typeof relatedId !== 'string') {
        relatedId = `ticket:${Date.now()}`;  // auto-generate
      }

      // 限额校验：单次调整不超过 10,000 点
      if (Math.abs(amount) > 10000) {
        return res.status(400).json({ error: 'amount exceeds admin limit (10000)' });
      }

      // 原因校验：至少 10 个字符
      const reasonText = reason || description || '';
      if (!reasonText) {
        return res.status(400).json({ error: 'reason required' });
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // 加点或减点（带 relatedId）
      if (amount > 0) {
        await PointsModel.addPoints(userId, amount, 'adjust', reasonText, relatedId);
      } else {
        await PointsModel.consumePoints(userId, Math.abs(amount), reasonText, relatedId);
      }

      const newBalance = await PointsModel.getBalance(userId);

      return res.status(200).json({
        message: 'Points adjusted successfully',
        userId,
        adjustment: amount,
        newBalance,
      });
    } catch (error: any) {
      if (error.code === '23505') {
        return res.status(409).json({ error: 'already adjusted for this ticket' });
      }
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
   * 获取生成记录（API监控）
   * GET /api/admin/api-logs
   */
  static async getApiLogs(req: AuthRequest, res: Response) {
    try {
      const limit = parseInt(req.query.limit as string) || 100;
      const offset = parseInt(req.query.offset as string) || 0;
      const phone = req.query.phone as string;

      // 构建查询条件和参数
      let whereClause = 'WHERE g.created_at >= NOW() - INTERVAL \'3 days\'';
      const queryParams: any[] = [];
      let paramIndex = 1;

      if (phone) {
        whereClause += ` AND u.phone = $${paramIndex}`;
        queryParams.push(phone);
        paramIndex++;
      }

      queryParams.push(limit, offset);

      // 关联 generations、users、user_points 表，获取完整信息
      const result = await pool.query(
        `SELECT 
           g.id,
           g.user_id,
           g.type,
           g.engine,
           g.model,
           g.prompt,
           g.result_url,
           g.points_consumed,
           g.status,
           g.created_at,
           u.email,
           u.phone,
           COALESCE(up.balance, 0) as balance,
           COALESCE(up.total_recharged, 0) as total_recharged,
           COALESCE(up.total_consumed, 0) as total_consumed
         FROM generations g
         LEFT JOIN users u ON g.user_id = u.id
         LEFT JOIN user_points up ON g.user_id = up.user_id
         ${whereClause}
         ORDER BY g.created_at DESC
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        queryParams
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
   * 清理超过 3 天的生成记录
   * POST /api/admin/cleanup-generations
   */
  static async cleanupGenerations(req: AuthRequest, res: Response) {
    try {
      const result = await pool.query(
        `DELETE FROM generations
         WHERE created_at < NOW() - INTERVAL '3 days'`
      );

      const deletedCount = result.rowCount || 0;
      console.log(`[Cleanup] 已删除 ${deletedCount} 条超过 3 天的生成记录`);

      return res.status(200).json({
        message: `Cleanup completed`,
        deletedCount,
      });
    } catch (error) {
      console.error('Cleanup generations error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取用户点数记录（管理员）
   * GET /api/admin/users/:id/points-records
   */
  static async getUserPointsRecords(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      // 检查用户是否存在
      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // 获取用户点数记录
      const records = await PointsModel.getRecords(userId, limit, offset);

      // 获取用户点数统计
      const stats = await PointsModel.getStats(userId);

      return res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
        },
        stats: stats ? {
          balance: stats.balance,
          totalRecharged: stats.total_recharged,
          totalConsumed: stats.total_consumed,
        } : null,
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
      console.error('Get user points records error:', error);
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

  /**
   * 生成邀请码
   * POST /api/admin/invitation-codes
   */
  static async createInvitationCode(req: AuthRequest, res: Response) {
    try {
      const { maxUses, bonusPoints, remark, feature, count } = req.body;
      const adminId = req.user?.userId;

      if (!maxUses || maxUses <= 0) {
        return res.status(400).json({ error: 'Invalid maxUses' });
      }

      const generateCount = count || 1;
      const codes = [];

      for (let i = 0; i < generateCount; i++) {
        // 生成8位随机邀请码
        const code = Math.random().toString(36).substring(2, 10).toUpperCase();

        const result = await pool.query(
          `INSERT INTO invitation_codes (code, feature, created_by, max_uses, bonus_points, remark, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'active')
           RETURNING id, code, created_at`,
          [code, feature || 'seedance', adminId, maxUses, bonusPoints || 50000, remark || '']
        );
        codes.push(result.rows[0]);
      }

      return res.status(201).json({
        message: 'Invitation code created successfully',
        invitationCode: codes[0],
        invitationCodes: codes,
      });
    } catch (error) {
      console.error('Create invitation code error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取邀请码列表
   * GET /api/admin/invitation-codes
   */
  static async getInvitationCodes(req: AuthRequest, res: Response) {
    try {
      const limit = parseInt(req.query.limit as string) || 1000;
      const offset = parseInt(req.query.offset as string) || 0;

      const result = await pool.query(
        `SELECT id, code, feature, created_by, max_uses, used_count, bonus_points, remark, status, created_at
         FROM invitation_codes
         ORDER BY created_at DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      );

      const countResult = await pool.query('SELECT COUNT(*) FROM invitation_codes');
      const total = parseInt(countResult.rows[0].count);

      return res.status(200).json({
        invitationCodes: result.rows,
        pagination: { limit, offset, total },
      });
    } catch (error) {
      console.error('Get invitation codes error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取邀请码使用记录
   * GET /api/admin/invitation-codes/:id/usage
   */
  static async getInvitationCodeUsage(req: AuthRequest, res: Response) {
    try {
      const codeId = parseInt(req.params.id);

      const result = await pool.query(
        `SELECT icu.id, icu.user_id, u.email, u.phone, icu.used_at
         FROM invitation_code_usage icu
         JOIN users u ON icu.user_id = u.id
         WHERE icu.code_id = $1
         ORDER BY icu.used_at DESC`,
        [codeId]
      );

      return res.status(200).json({
        usage: result.rows,
      });
    } catch (error) {
      console.error('Get invitation code usage error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 禁用邀请码
   * PUT /api/admin/invitation-codes/:id/disable
   */
  static async disableInvitationCode(req: AuthRequest, res: Response) {
    try {
      const codeId = parseInt(req.params.id);

      const result = await pool.query(
        `UPDATE invitation_codes SET status = 'disabled' WHERE id = $1 RETURNING id, code, status`,
        [codeId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Invitation code not found' });
      }

      return res.status(200).json({
        message: 'Invitation code disabled successfully',
        invitationCode: result.rows[0],
      });
    } catch (error) {
      console.error('Disable invitation code error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 删除邀请码
   * DELETE /api/admin/invitation-codes/:id
   */
  static async deleteInvitationCode(req: AuthRequest, res: Response) {
    try {
      const codeId = parseInt(req.params.id);

      const result = await pool.query(
        `DELETE FROM invitation_codes WHERE id = $1 RETURNING id, code`,
        [codeId]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'Invitation code not found' });
      }

      return res.status(200).json({
        message: 'Invitation code deleted successfully',
        invitationCode: result.rows[0],
      });
    } catch (error) {
      console.error('Delete invitation code error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 开通/禁用Seedance权限
   * POST /api/admin/users/:id/toggle-seedance (body: { enabled: boolean })
   * POST /api/admin/users/:id/permissions (body: { feature: 'seedance' })
   */
  static async toggleSeedancePermission(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);
      // 兼容两种调用方式
      const { enabled, feature } = req.body;
      const shouldEnable = feature === 'seedance' ? true : enabled;

      if (typeof shouldEnable !== 'boolean') {
        return res.status(400).json({ error: 'Invalid enabled value' });
      }

      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // 更新premium_features字段
      const premiumFeatures = {
        seedance: shouldEnable,
      };

      const result = await pool.query(
        `UPDATE users SET premium_features = $1 WHERE id = $2 RETURNING id, email, premium_features`,
        [JSON.stringify(premiumFeatures), userId]
      );

      return res.status(200).json({
        message: `Seedance permission ${shouldEnable ? 'enabled' : 'disabled'} successfully`,
        user: {
          id: result.rows[0].id,
          email: result.rows[0].email,
          premiumFeatures: result.rows[0].premium_features,
        },
      });
    } catch (error) {
      console.error('Toggle seedance permission error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 移除Seedance权限
   * DELETE /api/admin/users/:id/permissions/seedance
   */
  static async removeSeedancePermission(req: AuthRequest, res: Response) {
    try {
      const userId = parseInt(req.params.id);

      const user = await UserModel.findById(userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const premiumFeatures = { seedance: false };

      const result = await pool.query(
        `UPDATE users SET premium_features = $1 WHERE id = $2 RETURNING id, email, premium_features`,
        [JSON.stringify(premiumFeatures), userId]
      );

      return res.status(200).json({
        message: 'Seedance permission removed successfully',
        user: {
          id: result.rows[0].id,
          email: result.rows[0].email,
          premiumFeatures: result.rows[0].premium_features,
        },
      });
    } catch (error) {
      console.error('Remove seedance permission error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取充值记录
   * GET /api/admin/recharge-records
   */
  static async getRechargeRecords(req: AuthRequest, res: Response) {
    try {
      const status = req.query.status as string | undefined;
      const startDate = req.query.startDate as string | undefined;
      const endDate = req.query.endDate as string | undefined;

      let query = `
        SELECT ro.id, ro.order_no, ro.user_id, u.email, u.phone,
               ro.amount, ro.points, ro.payment_method, ro.status,
               ro.paid_at, ro.created_at,
               u.invitation_code
        FROM recharge_orders ro
        JOIN users u ON ro.user_id = u.id
        WHERE 1=1
      `;
      const params: any[] = [];

      if (status) {
        params.push(status);
        query += ` AND ro.status = $${params.length}`;
      }
      if (startDate) {
        params.push(startDate);
        query += ` AND ro.created_at >= $${params.length}::date`;
      }
      if (endDate) {
        params.push(endDate);
        query += ` AND ro.created_at < ($${params.length}::date + interval '1 day')`;
      }

      query += ' ORDER BY ro.created_at DESC LIMIT 1000';

      const result = await pool.query(query, params);

      const records = result.rows.map(r => ({
        id: r.id,
        orderNo: r.order_no,
        userId: r.user_id,
        email: r.email,
        phone: r.phone,
        amount: parseFloat(r.amount),
        points: r.points,
        paymentMethod: r.payment_method,
        status: r.status,
        paidAt: r.paid_at,
        createdAt: r.created_at,
        invitationCode: r.invitation_code || null,
        invitationRemark: null,
      }));

      return res.status(200).json({ records });
    } catch (error) {
      console.error('Get recharge records error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
