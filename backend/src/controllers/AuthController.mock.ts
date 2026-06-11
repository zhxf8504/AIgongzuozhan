/**
 * 认证控制器 (Mock版本)
 * 使用Mock数据模型
 */
import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { UserModel } from '../models/UserModel.mock';
import { PointsModel } from '../models/PointsModel.mock';
import { JwtUtil } from '../utils/jwt';
import { config } from '../config';
import { AuthRequest } from '../middlewares/auth';
interface VerifyCodeEntry {
  code: string;
  expiresAt: number;
}

const verifyCodeCache = new Map<string, VerifyCodeEntry>();
const lastSendTime = new Map<string, number>();

const VERIFY_CODE_EXPIRES_MS = 5 * 60 * 1000;
const SEND_INTERVAL_MS = 60 * 1000;

function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export class AuthController {
  static async sendVerifyCode(req: Request, res: Response) {
    try {
      const { phone } = req.body;

      if (!phone) {
        return res.status(400).json({ error: 'Phone number is required' });
      }

      const now = Date.now();
      const lastSent = lastSendTime.get(phone);
      if (lastSent && now - lastSent < SEND_INTERVAL_MS) {
        const remaining = Math.ceil((SEND_INTERVAL_MS - (now - lastSent)) / 1000);
        return res.status(429).json({ error: `请等待 ${remaining} 秒后再试` });
      }

      const code = generateCode();

      verifyCodeCache.set(phone, {
        code,
        expiresAt: now + VERIFY_CODE_EXPIRES_MS,
      });

      lastSendTime.set(phone, now);

      // Mock模式：直接返回验证码
      return res.status(200).json({ message: '验证码已发送', mockCode: code });
    } catch (error) {
      console.error('Send verify code error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async register(req: Request, res: Response) {
    try {
      const { email, phone, password, verifyCode } = req.body;

      if (!email || !phone || !password) {
        return res.status(400).json({ error: 'Email, phone and password are required' });
      }

      if (!verifyCode) {
        return res.status(400).json({ error: '验证码不能为空' });
      }

      // 校验验证码
      const cached = verifyCodeCache.get(phone);
      if (!cached) {
        return res.status(400).json({ error: '请先获取验证码' });
      }
      if (Date.now() > cached.expiresAt) {
        verifyCodeCache.delete(phone);
        return res.status(400).json({ error: '验证码已过期，请重新获取' });
      }
      if (cached.code !== verifyCode) {
        return res.status(400).json({ error: '验证码错误' });
      }
      verifyCodeCache.delete(phone);

      const existingUserByEmail = await UserModel.findByEmail(email);
      if (existingUserByEmail) {
        return res.status(409).json({ error: 'Email already registered' });
      }

      const existingUserByPhone = await UserModel.findByPhone(phone);
      if (existingUserByPhone) {
        return res.status(409).json({ error: 'Phone number already registered' });
      }

      const saltRounds = 10;
      const passwordHash = await bcrypt.hash(password, saltRounds);

      const bonusPoints = config.registerBonusPoints;

      const user = await UserModel.create(email, phone, passwordHash);

      await PointsModel.initUserPoints(user.id, 0);
      await PointsModel.addPoints(
        user.id,
        bonusPoints,
        'bonus',
        '新用户注册赠送'
      );

      return res.status(201).json({
        message: 'Registration successful. Your account is activated.',
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          status: 'active',
          bonusPoints,
        },
      });
    } catch (error) {
      console.error('Register error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  static async login(req: Request, res: Response) {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const user = await UserModel.findByEmail(email);
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      const isPasswordValid = await bcrypt.compare(password, user.password_hash);
      if (!isPasswordValid) {
        return res.status(401).json({ error: 'Invalid email or password' });
      }

      if (user.status === 'disabled') {
        return res.status(403).json({ error: 'Account has been disabled' });
      }

      const pointsBalance = await PointsModel.getBalance(user.id);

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
