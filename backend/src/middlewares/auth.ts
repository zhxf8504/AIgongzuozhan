import { Request, Response, NextFunction } from 'express';
import { JwtUtil } from '../utils/jwt';

export interface AuthRequest extends Request {
  user?: {
    userId: number;
    email: string;
    role: string;
    agentId?: string;
  };
}

/**
 * 验证JWT Token中间件
 */
export const authenticateToken = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  try {
    const payload = JwtUtil.verify(token);
    req.user = payload;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
};

/**
 * 可选JWT认证：有token则解析，无token直接放行
 */
export const authenticateTokenOptional = (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return next();
  }

  try {
    const payload = JwtUtil.verify(token);
    req.user = payload;
  } catch (error) {
    // ignore invalid token for optional auth
  }

  next();
};

/**
 * 验证管理员权限中间件
 */
export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin permission required' });
  }

  next();
};

/**
 * 验证账号状态中间件（需要先执行authenticateToken）
 */
export const requireActiveAccount = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const { UserModel } = await import('../models/UserModel');
    const user = await UserModel.findById(req.user.userId);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.status === 'disabled') {
      return res.status(403).json({ error: 'Account has been disabled' });
    }

    if (user.status === 'reviewing') {
      return res.status(403).json({ error: 'Account is under review' });
    }

    next();
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
};
