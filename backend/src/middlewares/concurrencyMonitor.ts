/**
 * 并发请求监控中间件
 * 记录和分析API请求的并发情况
 *
 * 功能：
 * - 记录每个用户的并发请求数
 * - 记录请求的响应时间
 * - 检测异常的并发模式
 * - 生成监控报告
 */

import { Request, Response, NextFunction } from 'express';
import { AuthRequest } from './auth';

interface RequestLog {
  requestId: string;
  userId: string;
  path: string;
  method: string;
  startTime: number;
  endTime?: number;
  duration?: number;
  statusCode?: number;
  error?: string;
}

interface UserConcurrencyStats {
  userId: string;
  currentConcurrent: number;
  maxConcurrent: number;
  totalRequests: number;
  failedRequests: number;
  avgResponseTime: number;
  lastRequestTime: number;
}

class ConcurrencyMonitor {
  // 当前进行中的请求
  private activeRequests: Map<string, RequestLog> = new Map();

  // 用户并发统计
  private userStats: Map<string, UserConcurrencyStats> = new Map();

  // 历史请求日志（保留最近1000条）
  private requestHistory: RequestLog[] = [];
  private readonly MAX_HISTORY = 1000;

  // 异常检测阈值
  private readonly CONCURRENT_THRESHOLD = 5;  // 单用户并发超过5个视为异常
  private readonly RESPONSE_TIME_THRESHOLD = 30000;  // 响应时间超过30秒视为异常

  /**
   * 中间件函数
   */
  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      const requestId = `${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const userId = String((req as AuthRequest).user?.userId || req.ip || 'anonymous');
      const startTime = Date.now();

      // 创建请求日志
      const requestLog: RequestLog = {
        requestId,
        userId,
        path: req.path,
        method: req.method,
        startTime
      };

      // 记录活跃请求
      this.activeRequests.set(requestId, requestLog);

      // 更新用户统计
      this.updateUserStats(userId, 'start');

      // 检查并发异常
      this.checkConcurrencyAnomaly(userId);

      // 记录请求开始
      console.log(`[Monitor] 📥 请求开始: ${requestId} | 用户: ${userId} | 路径: ${req.path} | 当前并发: ${this.getUserConcurrent(userId)}`);

      // 监听响应结束
      res.on('finish', () => {
        const endTime = Date.now();
        const duration = endTime - startTime;

        // 更新请求日志
        requestLog.endTime = endTime;
        requestLog.duration = duration;
        requestLog.statusCode = res.statusCode;

        // 移除活跃请求
        this.activeRequests.delete(requestId);

        // 更新用户统计
        this.updateUserStats(userId, 'end', duration, res.statusCode);

        // 添加到历史记录
        this.addToHistory(requestLog);

        // 检查响应时间异常
        if (duration > this.RESPONSE_TIME_THRESHOLD) {
          console.warn(`[Monitor] ⚠️  响应时间异常: ${requestId} | 耗时: ${duration}ms | 用户: ${userId}`);
        }

        // 记录请求结束
        const statusEmoji = res.statusCode >= 200 && res.statusCode < 300 ? '✅' : '❌';
        console.log(`[Monitor] ${statusEmoji} 请求结束: ${requestId} | 状态: ${res.statusCode} | 耗时: ${duration}ms | 用户: ${userId}`);
      });

      // 监听响应错误
      res.on('error', (error) => {
        requestLog.error = error.message;
        this.activeRequests.delete(requestId);
        this.updateUserStats(userId, 'error');

        console.error(`[Monitor] ❌ 请求错误: ${requestId} | 错误: ${error.message} | 用户: ${userId}`);
      });

      next();
    };
  }

  /**
   * 更新用户统计
   */
  private updateUserStats(
    userId: string,
    action: 'start' | 'end' | 'error',
    duration?: number,
    statusCode?: number
  ) {
    let stats = this.userStats.get(userId);

    if (!stats) {
      stats = {
        userId,
        currentConcurrent: 0,
        maxConcurrent: 0,
        totalRequests: 0,
        failedRequests: 0,
        avgResponseTime: 0,
        lastRequestTime: Date.now()
      };
      this.userStats.set(userId, stats);
    }

    switch (action) {
      case 'start':
        stats.currentConcurrent++;
        stats.totalRequests++;
        stats.maxConcurrent = Math.max(stats.maxConcurrent, stats.currentConcurrent);
        stats.lastRequestTime = Date.now();
        break;

      case 'end':
        stats.currentConcurrent = Math.max(0, stats.currentConcurrent - 1);
        if (duration) {
          // 更新平均响应时间（移动平均）
          stats.avgResponseTime = (stats.avgResponseTime * 0.9) + (duration * 0.1);
        }
        if (statusCode && (statusCode >= 400)) {
          stats.failedRequests++;
        }
        break;

      case 'error':
        stats.currentConcurrent = Math.max(0, stats.currentConcurrent - 1);
        stats.failedRequests++;
        break;
    }
  }

  /**
   * 获取用户当前并发数
   */
  private getUserConcurrent(userId: string): number {
    return this.userStats.get(userId)?.currentConcurrent || 0;
  }

  /**
   * 检查并发异常
   */
  private checkConcurrencyAnomaly(userId: string) {
    const concurrent = this.getUserConcurrent(userId);

    if (concurrent > this.CONCURRENT_THRESHOLD) {
      console.warn(`[Monitor] ⚠️  并发异常: 用户 ${userId} 当前并发 ${concurrent} 个请求（阈值: ${this.CONCURRENT_THRESHOLD}）`);
    }
  }

  /**
   * 添加到历史记录
   */
  private addToHistory(log: RequestLog) {
    this.requestHistory.push(log);

    // 保持历史记录在限制内
    if (this.requestHistory.length > this.MAX_HISTORY) {
      this.requestHistory.shift();
    }
  }

  /**
   * 获取监控统计
   */
  getStats() {
    const totalActive = this.activeRequests.size;
    const userStatsArray = Array.from(this.userStats.values());

    return {
      activeRequests: totalActive,
      totalUsers: this.userStats.size,
      userStats: userStatsArray.map(stats => ({
        userId: stats.userId,
        currentConcurrent: stats.currentConcurrent,
        maxConcurrent: stats.maxConcurrent,
        totalRequests: stats.totalRequests,
        failedRequests: stats.failedRequests,
        failureRate: stats.totalRequests > 0
          ? ((stats.failedRequests / stats.totalRequests) * 100).toFixed(2) + '%'
          : '0%',
        avgResponseTime: Math.round(stats.avgResponseTime) + 'ms'
      })),
      recentRequests: this.requestHistory.slice(-10).map(log => ({
        requestId: log.requestId,
        userId: log.userId,
        path: log.path,
        duration: log.duration ? log.duration + 'ms' : 'pending',
        statusCode: log.statusCode || 'pending'
      }))
    };
  }

  /**
   * 获取用户详细统计
   */
  getUserStats(userId: string) {
    const stats = this.userStats.get(userId);
    if (!stats) {
      return null;
    }

    const userRequests = this.requestHistory.filter(log => log.userId === userId);

    return {
      ...stats,
      recentRequests: userRequests.slice(-20).map(log => ({
        requestId: log.requestId,
        path: log.path,
        duration: log.duration,
        statusCode: log.statusCode,
        timestamp: new Date(log.startTime).toISOString()
      }))
    };
  }

  /**
   * 清理空闲用户统计
   */
  cleanup() {
    const now = Date.now();
    const IDLE_TIMEOUT = 10 * 60 * 1000; // 10分钟

    let cleaned = 0;
    for (const [userId, stats] of this.userStats.entries()) {
      if (stats.currentConcurrent === 0 && (now - stats.lastRequestTime > IDLE_TIMEOUT)) {
        this.userStats.delete(userId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      console.log(`[Monitor] 🧹 清理了 ${cleaned} 个空闲用户统计`);
    }
  }

  /**
   * 生成监控报告
   */
  generateReport() {
    const stats = this.getStats();

    console.log('\n========== 并发监控报告 ==========');
    console.log(`活跃请求数: ${stats.activeRequests}`);
    console.log(`活跃用户数: ${stats.totalUsers}`);
    console.log('\n用户统计:');

    stats.userStats.forEach(userStat => {
      console.log(`  用户 ${userStat.userId}:`);
      console.log(`    - 当前并发: ${userStat.currentConcurrent}`);
      console.log(`    - 最大并发: ${userStat.maxConcurrent}`);
      console.log(`    - 总请求数: ${userStat.totalRequests}`);
      console.log(`    - 失败率: ${userStat.failureRate}`);
      console.log(`    - 平均响应时间: ${userStat.avgResponseTime}`);
    });

    console.log('==================================\n');
  }
}

// 导出单例
export const concurrencyMonitor = new ConcurrencyMonitor();

// 定期清理（每10分钟）
setInterval(() => {
  concurrencyMonitor.cleanup();
}, 10 * 60 * 1000);

// 定期生成报告（每5分钟）
setInterval(() => {
  concurrencyMonitor.generateReport();
}, 5 * 60 * 1000);

// 导出中间件
export const monitorConcurrency = concurrencyMonitor.middleware();
