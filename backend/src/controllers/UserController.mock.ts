/**
 * 用户控制器 (Mock版本)
 */
import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { mockDb } from '../database/mockDb';
import * as bcrypt from 'bcrypt';

export class UserController {
  /**
   * 获取个人信息
   * GET /api/user/profile
   */
  static async getProfile(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const user = await mockDb.getUserById(req.user.userId);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      return res.status(200).json({
        id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
        status: user.status,
        createdAt: user.created_at,
      });
    } catch (error) {
      console.error('Get profile error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 修改密码
   * POST /api/user/change-password
   */
  static async changePassword(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { oldPassword, newPassword } = req.body;

      if (!oldPassword || !newPassword) {
        return res.status(400).json({ error: 'Old password and new password required' });
      }

      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }

      const user = await mockDb.getUserById(req.user.userId);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // 验证旧密码
      const isValidPassword = await bcrypt.compare(oldPassword, user.password_hash);

      if (!isValidPassword) {
        return res.status(401).json({ error: 'Old password is incorrect' });
      }

      // 生成新密码哈希
      const newPasswordHash = await bcrypt.hash(newPassword, 10);

      // 更新密码
      await mockDb.updateUserPassword(req.user.userId, newPasswordHash);

      return res.status(200).json({
        message: 'Password changed successfully',
      });
    } catch (error) {
      console.error('Change password error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
