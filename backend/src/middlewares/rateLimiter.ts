/**
 * API请求限流中间件
 * 防止用户过于频繁地调用AI接口
 *
 * 限流策略：
 * - AI接口：每个用户每分钟最多10个请求
 * - 普通接口：每个用户每分钟最多60个请求
 */

import { Request, Response, NextFunction } from 'express';

interface RateLimitConfig {
  windowMs: number;      // 时间窗口（毫秒）
  maxRequests: number;   // 最大请求数
  message?: string;      // 超限提示信息
}

interface UserRequestRecord {
  count: number;
  resetTime: number;
}

class RateLimiter {
  private records: Map<string, UserRequestRecord> = new Map();
  private config: RateLimitConfig;

  constructor(config: RateLimitConfig) {
    this.config = config;

    // 定期清理过期记录（每分钟）
    setInterval(() => {
      this.cleanup();
    }, 60 * 1000);
  }

  /**
   * 中间件函数
   */
  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      // 获取用户标识（优先使用用户ID，否则使用IP）
      const userId = (req as any).user?.id || req.ip || 'anonymous';
      const now = Date.now();

      // 获取或创建用户记录
      let record = this.records.get(userId);

      if (!record || now > record.resetTime) {
        // 创建新记录或重置过期记录
        record = {
          count: 0,
          resetTime: now + this.config.windowMs
        };
        this.records.set(userId, record);
      }

      // 检查是否超限
      if (record.count >= this.config.maxRequests) {
        const retryAfter = Math.ceil((record.resetTime - now) / 1000);

        console.warn(`[RateLimiter] ⚠️  用户 ${userId} 请求超限 (${record.count}/${this.config.maxRequests})`);

        return res.status(429).json({
          error: this.config.message || '请求过于频繁，请稍后再试',
          retryAfter,
          limit: this.config.maxRequests,
          windowMs: this.config.windowMs
        });
      }

      // 增加计数
      record.count++;

      // 添加响应头
      res.setHeader('X-RateLimit-Limit', this.config.maxRequests.toString());
      res.setHeader('X-RateLimit-Remaining', (this.config.maxRequests - record.count).toString());
      res.setHeader('X-RateLimit-Reset', new Date(record.resetTime).toISOString());

      console.log(`[RateLimiter] ✅ 用户 ${userId} 请求通过 (${record.count}/${this.config.maxRequests})`);

      next();
    };
  }

  /**
   * 清理过期记录
   */
  private cleanup() {
    const now = Date.now();
    let cleaned = 0;

    for (const [userId, record] of this.records.entries()) {
      if (now > record.resetTime) {
        this.records.delete(userId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(`[RateLimiter] 🧹 清理了 ${cleaned} 条过期记录`);
    }
  }

  /**
   * 获取统计信息
   */
  getStats() {
    return {
      totalUsers: this.records.size,
      config: this.config
    };
  }
}

// AI接口限流器：每分钟10个请求
export const aiRequestLimiter = new RateLimiter({
  windowMs: 60 * 1000,        // 1分钟
  maxRequests: 10,            // 最多10个请求
  message: 'AI请求过于频繁，请稍后再试。每分钟最多10个请求。'
});

// 普通接口限流器：每分钟60个请求
export const generalRequestLimiter = new RateLimiter({
  windowMs: 60 * 1000,        // 1分钟
  maxRequests: 60,            // 最多60个请求
  message: '请求过于频繁，请稍后再试。'
});

// 严格限流器：每分钟3个请求（用于特别消耗资源的操作）
export const strictRequestLimiter = new RateLimiter({
  windowMs: 60 * 1000,        // 1分钟
  maxRequests: 3,             // 最多3个请求
  message: '该操作消耗资源较大，请稍后再试。每分钟最多3个请求。'
});

// 导出中间件
export const aiRateLimit = aiRequestLimiter.middleware();
export const generalRateLimit = generalRequestLimiter.middleware();
export const strictRateLimit = strictRequestLimiter.middleware();
