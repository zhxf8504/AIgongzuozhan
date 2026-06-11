/**
 * RunningHub 令牌池
 * 支持多API Key轮询 + 健康评分 + 速率限制自动切换
 *
 * 功能：
 * 1. 健康评分优先的智能调度算法
 * 2. 速率限制检测与自动屏蔽
 * 3. 使用统计与日志
 */

interface TokenStats {
  token: string; // 脱敏后的令牌
  totalRequests: number;
  successRequests: number;
  failedRequests: number;
  rateLimitCount: number;
  lastUsedAt: string | null;
  isBlocked: boolean;
  blockedUntil: number | null;
  responseTimes: number[];
  avgResponseTime: number;
  healthScore: number;
  consecutiveFailures: number;
  lastHealthUpdate: number;
}

export class RunningHubTokenPool {
  private tokens: string[];
  private currentIndex: number = 0;
  private tokenStats: Record<number, TokenStats> = {};

  constructor(tokens: string[]) {
    this.tokens = tokens.filter(t => t && t.trim());
    this.tokens.forEach((token, index) => {
      this.tokenStats[index] = {
        token: this.maskToken(token),
        totalRequests: 0,
        successRequests: 0,
        failedRequests: 0,
        rateLimitCount: 0,
        lastUsedAt: null,
        isBlocked: false,
        blockedUntil: null,
        responseTimes: [],
        avgResponseTime: 0,
        healthScore: 100,
        consecutiveFailures: 0,
        lastHealthUpdate: Date.now(),
      };
    });

    if (this.tokens.length === 0) {
      console.warn('⚠️ [RunningHub令牌池] 为空！请配置至少一个有效令牌。');
    } else {
      console.log(`✅ [RunningHub令牌池] 已初始化: ${this.tokens.length} 个令牌`);
    }
  }

  /**
   * 获取下一个可用令牌（健康评分优先）
   */
  getNextToken(): string {
    if (this.tokens.length === 0) {
      throw new Error('[RunningHub令牌池] 为空');
    }

    if (this.tokens.length === 1) {
      const token = this.tokens[0];
      this.recordUsage(0);
      return token;
    }

    let bestIndex = -1;
    let bestScore = -1;
    const now = Date.now();

    this.tokens.forEach((_token, index) => {
      const stats = this.tokenStats[index];

      if (stats.isBlocked && stats.blockedUntil && now < stats.blockedUntil) {
        return;
      }

      if (stats.isBlocked && stats.blockedUntil && now >= stats.blockedUntil) {
        stats.isBlocked = false;
        stats.blockedUntil = null;
        console.log(`✅ [RunningHub令牌池] 令牌 #${index + 1} 已解除阻止`);
      }

      this.updateHealthScore(index);

      if (stats.healthScore > bestScore) {
        bestScore = stats.healthScore;
        bestIndex = index;
      }
    });

    if (bestIndex === -1) {
      console.warn('⚠️ [RunningHub令牌池] 所有令牌都被阻止，使用轮询fallback');
      bestIndex = this.currentIndex;
      this.currentIndex = (this.currentIndex + 1) % this.tokens.length;
    }

    const token = this.tokens[bestIndex];
    this.recordUsage(bestIndex);

    const stats = this.tokenStats[bestIndex];
    console.log(`🔑 [RunningHub令牌池] 选择 #${bestIndex + 1}/${this.tokens.length} (健康度: ${stats.healthScore.toFixed(1)}, ${this.maskToken(token)})`);

    return token;
  }

  private recordUsage(index: number): void {
    const stats = this.tokenStats[index];
    stats.totalRequests++;
    stats.lastUsedAt = new Date().toISOString();
  }

  recordSuccess(token: string, responseTime?: number): void {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.successRequests++;
    stats.consecutiveFailures = 0;

    if (responseTime !== undefined) {
      stats.responseTimes.push(responseTime);
      if (stats.responseTimes.length > 10) {
        stats.responseTimes.shift();
      }
      stats.avgResponseTime = stats.responseTimes.reduce((sum, t) => sum + t, 0) / stats.responseTimes.length;
    }

    this.updateHealthScore(index);
  }

  recordFailure(token: string): void {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.failedRequests++;
    stats.consecutiveFailures++;

    if (stats.consecutiveFailures >= 3) {
      console.warn(`⚠️ [RunningHub令牌池] 令牌 #${index + 1} 连续失败 ${stats.consecutiveFailures} 次`);
    }

    this.updateHealthScore(index);
  }

  private updateHealthScore(index: number): void {
    const stats = this.tokenStats[index];
    const now = Date.now();

    if (now - stats.lastHealthUpdate < 60000 && stats.totalRequests > 0) {
      return;
    }

    let score = 100;

    if (stats.totalRequests > 0) {
      const successRate = stats.successRequests / stats.totalRequests;
      score -= (1 - successRate) * 40;
    }

    if (stats.avgResponseTime > 0) {
      if (stats.avgResponseTime > 10000) score -= 30;
      else if (stats.avgResponseTime > 5000) score -= 15;
      else if (stats.avgResponseTime > 2000) score -= 5;
    }

    score -= stats.consecutiveFailures * 5;
    score -= stats.rateLimitCount * 10;
    score = Math.max(0, Math.min(100, score));

    stats.healthScore = score;
    stats.lastHealthUpdate = now;
  }

  markRateLimited(token: string, blockDuration: number = 60000): void {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.rateLimitCount++;
    stats.isBlocked = true;
    stats.blockedUntil = Date.now() + blockDuration;

    this.updateHealthScore(index);

    console.warn(`🚫 [RunningHub令牌池] 令牌 #${index + 1} 触发速率限制，临时阻止 ${blockDuration / 1000} 秒 (健康度: ${stats.healthScore.toFixed(1)})`);
  }

  getStats() {
    return {
      totalTokens: this.tokens.length,
      currentIndex: this.currentIndex,
      tokenStats: Object.values(this.tokenStats),
    };
  }

  private maskToken(token: string): string {
    if (!token || token.length < 8) return '***';
    return token.substring(0, 4) + '***' + token.substring(token.length - 4);
  }
}
