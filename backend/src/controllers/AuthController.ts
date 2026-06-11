import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { UserModel } from '../models/UserModel';
import { PointsModel } from '../models/PointsModel';
import { JwtUtil } from '../utils/jwt';
import { config } from '../config';
import { AuthRequest } from '../middlewares/auth';
import pool from '../database/pool';
import { smsService } from '../services/smsService';

/**
 * 从请求的 Origin/Referer 中提取子域名前缀
 * 例如 https://zhangsan.juxian12345.cn → "zhangsan"
 */
function extractAgentFromRequest(req: Request): string | null {
  const origin = req.headers.origin || req.headers.referer || req.headers['x-subdomain'] || '';
  const str = Array.isArray(origin) ? origin[0] : origin;
  const match = str.match(/^https?:\/\/([^.]+)\.juxian12345\.cn/);
  if (match && match[1] !== 'www' && match[1] !== 'api' && match[1] !== 'admin') {
    return match[1];
  }
  return null;
}

/**
 * 绑定用户到分销商（如果该agent存在于agents表中）
 */
async function bindUserToAgent(userId: number, agentId: string): Promise<void> {
  try {
    // 验证 agent 是否存在
    const agentResult = await pool.query(
      'SELECT agent_id FROM agents WHERE agent_id = $1 AND status = $2',
      [agentId, 'approved']
    );
    if (agentResult.rows.length > 0) {
      await pool.query('UPDATE users SET agent_id = $1 WHERE id = $2 AND agent_id IS NULL', [agentId, userId]);
    }
  } catch (e) {
    console.error('⚠️ 绑定用户到分销商失败:', e);
  }
}

interface VerifyCodeEntry {
  code: string;
  expiresAt: number;
}

// 内存缓存：手机号 -> 验证码（重启后清空，适用于注册场景）
const verifyCodeCache = new Map<string, VerifyCodeEntry>();
// 发送频率限制：手机号 -> 最后发送时间
const lastSendTime = new Map<string, number>();

const VERIFY_CODE_EXPIRES_MS = parseInt(process.env.SMS_CODE_EXPIRE || '300', 10) * 1000; // 默认5分钟
const SEND_INTERVAL_MS = 60 * 1000; // 60秒
const CODE_LENGTH = parseInt(process.env.SMS_CODE_LENGTH || '6', 10); // 验证码位数

function generateCode(): string {
  const min = Math.pow(10, CODE_LENGTH - 1);
  const max = Math.pow(10, CODE_LENGTH) - 1;
  return Math.floor(min + Math.random() * (max - min + 1)).toString();
}

export class AuthController {
  /**
   * 发送短信验证码
   * POST /api/auth/send-verify-code
   */
  static async sendVerifyCode(req: Request, res: Response) {
    try {
      const { phone } = req.body;

      if (!phone) {
        return res.status(400).json({ error: 'Phone number is required' });
      }

      // 频率限制
      const now = Date.now();
      const lastSent = lastSendTime.get(phone);
      if (lastSent && now - lastSent < SEND_INTERVAL_MS) {
        const remaining = Math.ceil((SEND_INTERVAL_MS - (now - lastSent)) / 1000);
        return res.status(429).json({ error: `请等待 ${remaining} 秒后再试` });
      }

      // 生成验证码
      const code = generateCode();

      // 发送短信
      const success = await smsService.sendVerifyCode(phone, code);
      if (!success) {
        return res.status(500).json({ error: '短信发送失败，请重试' });
      }

      // 存储验证码
      verifyCodeCache.set(phone, {
        code,
        expiresAt: now + VERIFY_CODE_EXPIRES_MS,
      });

      // 记录发送时间
      lastSendTime.set(phone, now);

      return res.status(200).json({ message: '验证码已发送' });
    } catch (error) {
      console.error('Send verify code error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 用户注册
   * POST /api/auth/register
   */
  static async register(req: Request, res: Response) {
    try {
      const { email, phone, password, invitationCode, verifyCode } = req.body;

      // 验证输入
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
      // 验证码正确，删除已使用的验证码
      verifyCodeCache.delete(phone);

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

      let bonusPoints = 0;

      // 如果提供了邀请码，验证并使用
      if (invitationCode) {
        const codeResult = await pool.query(
          `SELECT id, status, used_count, max_uses, bonus_points FROM invitation_codes WHERE code = $1`,
          [invitationCode.toUpperCase()]
        );

        if (codeResult.rows.length === 0) {
          return res.status(400).json({ error: 'Invalid invitation code' });
        }

        const code = codeResult.rows[0];

        // 检查邀请码状态
        if (code.status !== 'active') {
          return res.status(400).json({ error: 'Invitation code is disabled' });
        }

        // 检查使用次数
        if (code.used_count >= code.max_uses) {
          return res.status(400).json({ error: 'Invitation code has reached maximum uses' });
        }

        // 使用邀请码注册：只赠送邀请码配置的点数，不再赠送默认注册奖励
        bonusPoints = code.bonus_points;

        // 更新邀请码使用次数
        await pool.query(
          `UPDATE invitation_codes SET used_count = used_count + 1 WHERE id = $1`,
          [code.id]
        );
      } else {
        // 无邀请码注册：赠送默认注册奖励 5000 点
        bonusPoints = config.registerBonusPoints;
      }

      // 创建用户（验证码注册，直接激活）
      const user = await UserModel.create(email, phone, passwordHash);

      // 验证码注册：用户状态始终为 active
      await pool.query(
        `UPDATE users SET status = 'active' WHERE id = $1`,
        [user.id]
      );

      // 注册默认开启地表最强权限
      await pool.query(
        `UPDATE users SET premium_features = $1 WHERE id = $2`,
        [JSON.stringify({ seedance: true }), user.id]
      );

      // 子域名检测：绑定用户到分销商
      const detectedAgent = extractAgentFromRequest(req);
      if (detectedAgent) {
        await bindUserToAgent(user.id, detectedAgent);
      }

      // 初始化点数账户（初始余额为0）
      await PointsModel.initUserPoints(user.id, 0);
      // 赠送注册奖励点数
      await PointsModel.addPoints(
        user.id,
        bonusPoints,
        'bonus',
        invitationCode ? '邀请码注册赠送' : '新用户注册赠送'
      );

      // 如果使用了邀请码，记录使用记录
      if (invitationCode) {
        const codeResult = await pool.query(
          `SELECT id FROM invitation_codes WHERE code = $1`,
          [invitationCode.toUpperCase()]
        );
        if (codeResult.rows.length > 0) {
          await pool.query(
            `INSERT INTO invitation_code_usage (code_id, user_id) VALUES ($1, $2)`,
            [codeResult.rows[0].id, user.id]
          );
        }
      }

      // 生成JWT Token（注册成功后自动登录）
      const detectedAgentForToken = detectedAgent || undefined;
      const token = JwtUtil.sign({
        userId: user.id,
        email: user.email,
        role: user.role || 'user',
        agentId: detectedAgentForToken,
      });

      return res.status(201).json({
        message: 'Registration successful. Your account is activated.',
        token,
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          role: user.role || 'user',
          status: 'active',
          points: bonusPoints,
          premiumFeatures: { seedance: true },
          bonusPoints,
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

      // JWT 携带用户已有的 agent_id（注册时已绑定，登录不再补绑）
      const userAgentId = user.agent_id || undefined;

      // 生成JWT Token（含 agentId）
      const token = JwtUtil.sign({
        userId: user.id,
        email: user.email,
        role: user.role,
        agentId: userAgentId,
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
          premiumFeatures: user.premium_features || {},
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
          premiumFeatures: user.premium_features || {},
          createdAt: user.created_at,
        },
      });
    } catch (error) {
      console.error('Get me error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
