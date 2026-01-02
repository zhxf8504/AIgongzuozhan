import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { UserModel } from '../models/UserModel';
import { PointsModel } from '../models/PointsModel';
import { JwtUtil } from '../utils/jwt';
import { config } from '../config';
import { AuthRequest } from '../middlewares/auth';

export class AuthController {
  /**
   * 用户注册
   * POST /api/auth/register
   */
  static async register(req: Request, res: Response) {
    try {
      const { email, phone, password } = req.body;

      // 验证输入
      if (!email || !phone || !password) {
        return res.status(400).json({ error: 'Email, phone and password are required' });
      }

      // 检查邮箱是否已存在
      const existingUserByEmail = await UserModel.findByEmail(email);
      if (existingUserByEmail) {
        return res.status(409).json({ error: 'Email already registered' });
      }

      // 检查手机号是否已存在
      const existingUserByPhone = await UserModel.findByPhone(phone);
      if (existingUserByPhone) {
        return res.status(409).json({ error: 'Phone number already registered' });
      }

      // 密码哈希
      const saltRounds = 10;
      const passwordHash = await bcrypt.hash(password, saltRounds);

      // 创建用户（默认状态为reviewing，需要管理员审核）
      const user = await UserModel.create(email, phone, passwordHash);

      // 初始化点数账户并赠送新用户点数
      await PointsModel.initUserPoints(user.id, config.newUserBonusPoints);
      await PointsModel.addPoints(
        user.id,
        config.newUserBonusPoints,
        'bonus',
        '新用户注册赠送'
      );

      return res.status(201).json({
        message: 'Registration successful. Your account is under review.',
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          status: user.status,
          bonusPoints: config.newUserBonusPoints,
        },
      });
    } catch (error) {
      console.error('Register error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 用户登录
   * POST /api/auth/login
   */
  static async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      // 验证输入
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      // 查找用户
      const user = await UserModel.findByEmail(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      // 验证密码
      const isPasswordValid = await bcrypt.compare(password, user.password_hash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      // 检查账号状态
      if (user.status === 'reviewing') {
        return res.status(403).json({ error: 'Your account is under review. Please wait for admin approval.' });
      }
      if (user.status === 'disabled') {
        return res.status(403).json({ error: 'Account has been disabled' });
      }

      // 获取点数余额
      const pointsBalance = await PointsModel.getBalance(user.id);

      // 生成JWT Token
      const token = JwtUtil.sign({
        userId: user.id,
        email: user.email,
        role: user.role,
      });

      return res.status(200).json({
        message: 'Login successful',
        token,
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
          points: pointsBalance,
        },
      });
    } catch (error) {
      console.error('Login error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取当前用户信息
   * GET /api/auth/me
   */
  static async getMe(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const user = await UserModel.findById(req.user.userId);
      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      const pointsBalance = await PointsModel.getBalance(user.id);

      return res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          role: user.role,
          status: user.status,
          points: pointsBalance,
          createdAt: user.created_at,
        },
      });
    } catch (error) {
      console.error('Get me error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
