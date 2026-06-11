/**
 * 多服务令牌池管理器
 * 支持：KegeAI, 火山引擎, 海螺(MiniMax)
 *
 * 功能：
 * 1. 轮询算法分配令牌
 * 2. 速率限制检测与自动切换
 * 3. 使用统计与日志
 * 4. 环境变量配置
 */

class TokenPool {
  constructor(serviceName, tokens) {
    this.serviceName = serviceName; // 服务名称
    this.tokens = tokens.filter(t => t && t.trim()); // 过滤空令牌
    this.currentIndex = 0; // 当前令牌索引
    this.tokenStats = {}; // 令牌统计信息

    // 初始化统计信息
    this.tokens.forEach((token, index) => {
      this.tokenStats[index] = {
        token: this.maskToken(token),
        totalRequests: 0,
        successRequests: 0,
        failedRequests: 0,
        rateLimitCount: 0,
        lastUsedAt: null,
        isBlocked: false, // 是否被临时阻止使用
        blockedUntil: null, // 阻止使用的截止时间

        // 性能指标（方案B-P2优先级2：健康评分系统）
        responseTimes: [], // 最近10次响应时间（毫秒）
        avgResponseTime: 0, // 平均响应时间
        healthScore: 100, // 健康评分（0-100）
        consecutiveFailures: 0, // 连续失败次数
        lastHealthUpdate: Date.now() // 上次健康评分更新时间
      };
    });

    if (this.tokens.length === 0) {
      console.warn(`⚠️  [${serviceName}] 令牌池为空！请配置至少一个有效令牌。`);
    } else {
      console.log(`✅ [${serviceName}] 令牌池已初始化: ${this.tokens.length} 个令牌`);
    }
  }

  /**
   * 获取下一个可用令牌（智能调度算法：健康评分优先）
   */
  getNextToken() {
    if (this.tokens.length === 0) {
      throw new Error(`[${this.serviceName}] 令牌池为空`);
    }

    // 如果只有一个令牌，直接返回
    if (this.tokens.length === 1) {
      const token = this.tokens[0];
      this.recordUsage(0);
      return token;
    }

    // 智能调度：选择健康评分最高的可用令牌
    let bestIndex = -1;
    let bestScore = -1;
    const now = Date.now();

    this.tokens.forEach((token, index) => {
      const stats = this.tokenStats[index];

      // 检查令牌是否被临时阻止
      if (stats.isBlocked && stats.blockedUntil && now < stats.blockedUntil) {
        return; // 跳过被阻止的令牌
      }

      // 解除过期的阻止
      if (stats.isBlocked && stats.blockedUntil && now >= stats.blockedUntil) {
        stats.isBlocked = false;
        stats.blockedUntil = null;
        console.log(`✅ [${this.serviceName}] 令牌 #${index + 1} 已解除阻止`);
      }

      // 更新健康评分
      this.updateHealthScore(index);

      // 选择健康评分最高的令牌
      if (stats.healthScore > bestScore) {
        bestScore = stats.healthScore;
        bestIndex = index;
      }
    });

    // 如果没有找到可用令牌（所有都被阻止），使用轮询fallback
    if (bestIndex === -1) {
      console.warn(`⚠️  [${this.serviceName}] 所有令牌都被阻止，使用轮询fallback`);
      bestIndex = this.currentIndex;
      this.currentIndex = (this.currentIndex + 1) % this.tokens.length;
    }

    const token = this.tokens[bestIndex];
    this.recordUsage(bestIndex);

    const stats = this.tokenStats[bestIndex];
    console.log(`🔑 [${this.serviceName}] 智能选择令牌 #${bestIndex + 1}/${this.tokens.length} (健康度: ${stats.healthScore.toFixed(1)}, ${this.maskToken(token)})`);

    return token;
  }

  /**
   * 记录令牌使用
   */
  recordUsage(index) {
    const stats = this.tokenStats[index];
    stats.totalRequests++;
    stats.lastUsedAt = new Date().toISOString();
  }

  /**
   * 记录成功请求
   */
  recordSuccess(token, responseTime) {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.successRequests++;
    stats.consecutiveFailures = 0; // 重置连续失败计数

    // 记录响应时间（保留最近10次）
    if (responseTime !== undefined) {
      stats.responseTimes.push(responseTime);
      if (stats.responseTimes.length > 10) {
        stats.responseTimes.shift();
      }

      // 更新平均响应时间
      stats.avgResponseTime = stats.responseTimes.reduce((sum, t) => sum + t, 0) / stats.responseTimes.length;
    }

    // 更新健康评分
    this.updateHealthScore(index);
  }

  /**
   * 记录失败请求
   */
  recordFailure(token) {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.failedRequests++;
    stats.consecutiveFailures++; // 增加连续失败计数

    // 连续失败3次，降低健康评分
    if (stats.consecutiveFailures >= 3) {
      console.warn(`⚠️  [${this.serviceName}] 令牌 #${index + 1} 连续失败 ${stats.consecutiveFailures} 次`);
    }

    // 更新健康评分
    this.updateHealthScore(index);
  }

  /**
   * 更新健康评分（方案B-P2优先级2：健康评分算法）
   * 健康评分计算规则：
   * 1. 基础分：100分
   * 2. 成功率影响：成功率越高，扣分越少（0-40分）
   * 3. 响应时间影响：响应时间越快，扣分越少（0-30分）
   * 4. 连续失败惩罚：连续失败次数 * 5分
   * 5. 速率限制惩罚：每次限速 -10分
   */
  updateHealthScore(index) {
    const stats = this.tokenStats[index];
    const now = Date.now();

    // 每60秒最多更新一次（避免频繁计算）
    if (now - stats.lastHealthUpdate < 60000 && stats.totalRequests > 0) {
      return;
    }

    let score = 100;

    // 1. 成功率影响（0-40分扣除）
    if (stats.totalRequests > 0) {
      const successRate = stats.successRequests / stats.totalRequests;
      const successPenalty = (1 - successRate) * 40;
      score -= successPenalty;
    }

    // 2. 响应时间影响（0-30分扣除）
    if (stats.avgResponseTime > 0) {
      // 响应时间标准：
      // - < 2秒：优秀（0分扣除）
      // - 2-5秒：良好（5分扣除）
      // - 5-10秒：一般（15分扣除）
      // - >10秒：较慢（30分扣除）
      let responsePenalty = 0;
      if (stats.avgResponseTime > 10000) {
        responsePenalty = 30;
      } else if (stats.avgResponseTime > 5000) {
        responsePenalty = 15;
      } else if (stats.avgResponseTime > 2000) {
        responsePenalty = 5;
      }
      score -= responsePenalty;
    }

    // 3. 连续失败惩罚
    score -= stats.consecutiveFailures * 5;

    // 4. 速率限制惩罚
    score -= stats.rateLimitCount * 10;

    // 5. 限制评分范围 [0, 100]
    score = Math.max(0, Math.min(100, score));

    stats.healthScore = score;
    stats.lastHealthUpdate = now;
  }

  /**
   * 标记令牌触发速率限制（临时阻止使用）
   * @param {string} token - 被限速的令牌
   * @param {number} blockDuration - 阻止时长（毫秒），默认60秒
   */
  markRateLimited(token, blockDuration = 60000) {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.rateLimitCount++;
    stats.isBlocked = true;
    stats.blockedUntil = Date.now() + blockDuration;

    // 更新健康评分（速率限制会严重降低健康度）
    this.updateHealthScore(index);

    console.warn(`🚫 [${this.serviceName}] 令牌 #${index + 1} 触发速率限制，临时阻止 ${blockDuration / 1000} 秒 (健康度: ${stats.healthScore.toFixed(1)})`);
  }

  /**
   * 手动解除令牌阻止
   */
  unblockToken(token) {
    const index = this.tokens.indexOf(token);
    if (index === -1) return;

    const stats = this.tokenStats[index];
    stats.isBlocked = false;
    stats.blockedUntil = null;

    console.log(`✅ [${this.serviceName}] 令牌 #${index + 1} 已手动解除阻止`);
  }

  /**
   * 获取统计信息
   */
  getStats() {
    return {
      serviceName: this.serviceName,
      totalTokens: this.tokens.length,
      currentIndex: this.currentIndex,
      tokenStats: Object.values(this.tokenStats)
    };
  }

  /**
   * 打印统计信息
   */
  printStats() {
    console.log(`\n📊 [${this.serviceName}] 令牌池统计:`);
    console.log(`   总令牌数: ${this.tokens.length}`);
    console.log(`   当前索引: ${this.currentIndex}`);
    console.log('');

    Object.entries(this.tokenStats).forEach(([index, stats]) => {
      const successRate = stats.totalRequests > 0
        ? ((stats.successRequests / stats.totalRequests) * 100).toFixed(1)
        : 0;

      console.log(`   令牌 #${parseInt(index) + 1}: ${stats.token}`);
      console.log(`      总请求: ${stats.totalRequests}`);
      console.log(`      成功: ${stats.successRequests} (${successRate}%)`);
      console.log(`      失败: ${stats.failedRequests} (连续失败: ${stats.consecutiveFailures})`);
      console.log(`      限速次数: ${stats.rateLimitCount}`);
      console.log(`      平均响应时间: ${stats.avgResponseTime > 0 ? (stats.avgResponseTime / 1000).toFixed(2) + 's' : 'N/A'}`);
      console.log(`      健康评分: ${stats.healthScore.toFixed(1)}/100 ${this.getHealthEmoji(stats.healthScore)}`);
      console.log(`      最后使用: ${stats.lastUsedAt || '未使用'}`);
      console.log(`      状态: ${stats.isBlocked ? '🚫 已阻止' : '✅ 可用'}`);
      console.log('');
    });
  }

  /**
   * 根据健康评分返回表情符号
   */
  getHealthEmoji(score) {
    if (score >= 90) return '💚'; // 优秀
    if (score >= 75) return '💛'; // 良好
    if (score >= 50) return '🧡'; // 一般
    if (score >= 30) return '❤️'; // 较差
    return '💔'; // 很差
  }

  /**
   * 遮盖令牌（安全显示）
   */
  maskToken(token) {
    if (!token || token.length < 8) return '***';
    return token.substring(0, 4) + '***' + token.substring(token.length - 4);
  }
}

/**
 * 多服务令牌池管理器
 */
class MultiServiceTokenPool {
  constructor(config) {
    this.pools = {};

    // 初始化各服务的令牌池
    if (config.kegeai && config.kegeai.length > 0) {
      this.pools.kegeai = new TokenPool('KegeAI', config.kegeai);
    }

    if (config.volcano && config.volcano.length > 0) {
      this.pools.volcano = new TokenPool('Volcano', config.volcano);
    }

    if (config.minimax && config.minimax.length > 0) {
      this.pools.minimax = new TokenPool('MiniMax', config.minimax);
    }

    if (config.runninghub && config.runninghub.length > 0) {
      this.pools.runninghub = new TokenPool('RunningHub', config.runninghub);
    }

    console.log(`\n🎯 多服务令牌池管理器已启动`);
    console.log(`   KegeAI: ${config.kegeai?.length || 0} 个令牌`);
    console.log(`   Volcano: ${config.volcano?.length || 0} 个令牌`);
    console.log(`   MiniMax: ${config.minimax?.length || 0} 个令牌`);
    console.log(`   RunningHub: ${config.runninghub?.length || 0} 个令牌\n`);
  }

  /**
   * 获取指定服务的下一个令牌
   */
  getToken(serviceName) {
    const normalizedName = serviceName.toLowerCase();

    if (!this.pools[normalizedName]) {
      throw new Error(`服务 "${serviceName}" 未配置令牌池`);
    }

    return this.pools[normalizedName].getNextToken();
  }

  /**
   * 记录成功请求
   */
  recordSuccess(serviceName, token, responseTime) {
    const normalizedName = serviceName.toLowerCase();
    if (this.pools[normalizedName]) {
      this.pools[normalizedName].recordSuccess(token, responseTime);
    }
  }

  /**
   * 记录失败请求
   */
  recordFailure(serviceName, token) {
    const normalizedName = serviceName.toLowerCase();
    if (this.pools[normalizedName]) {
      this.pools[normalizedName].recordFailure(token);
    }
  }

  /**
   * 标记令牌速率限制
   */
  markRateLimited(serviceName, token, blockDuration = 60000) {
    const normalizedName = serviceName.toLowerCase();
    if (this.pools[normalizedName]) {
      this.pools[normalizedName].markRateLimited(token, blockDuration);
    }
  }

  /**
   * 获取所有服务的统计信息
   */
  getAllStats() {
    const stats = {};
    Object.keys(this.pools).forEach(service => {
      stats[service] = this.pools[service].getStats();
    });
    return stats;
  }

  /**
   * 打印所有服务的统计信息
   */
  printAllStats() {
    Object.values(this.pools).forEach(pool => {
      pool.printStats();
    });
  }
}

// ========== 配置示例 ==========
// 实际使用时，应该从环境变量或配置文件读取
const DEFAULT_CONFIG = {
  kegeai: [
    // 在这里添加 KegeAI 的多个 API 密钥
    // 'sk-xxx',
    // 'sk-yyy',
    // 'sk-zzz',
  ],
  volcano: [
    // 在这里添加火山引擎的多个 API 密钥
    '50201278-fa96-48bf-91ef-b6b01a541ccc', // 现有令牌
    // 'your-second-volcano-token',
    // 'your-third-volcano-token',
  ],
  minimax: [
    // 在这里添加海螺(MiniMax)的多个 API 密钥
    // 'minimax-token-1',
    // 'minimax-token-2',
  ],
  runninghub: [
    // 在这里添加RunningHub的多个 API 密钥
    // 'runninghub-token-1',
    // 'runninghub-token-2',
  ]
};

// ========== 导出 ==========
module.exports = {
  TokenPool,
  MultiServiceTokenPool,
  DEFAULT_CONFIG
};
