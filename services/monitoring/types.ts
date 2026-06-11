/**
 * 性能监控数据结构
 * 用于收集和分析系统性能指标
 */

/**
 * 性能指标记录
 */
export interface PerformanceMetric {
  // 基本信息
  taskId: string;                     // 任务ID
  engine: string;                     // 引擎名称（volcano, kegeai, minimax, pollo）
  type: 'image' | 'video' | 'text';   // 任务类型
  model: string;                      // 使用的模型

  // 时间指标
  startTime: number;                  // 开始时间戳（毫秒）
  submitTime?: number;                // 提交成功时间戳（毫秒）
  endTime?: number;                   // 结束时间戳（毫秒）

  // 性能指标
  waitTime?: number;                  // 总等待时间（秒）
  submitAttempts: number;             // 提交尝试次数
  pollCount: number;                  // 轮询查询次数

  // 结果
  status: 'success' | 'failed' | 'timeout' | 'cancelled';
  errorMessage?: string;              // 错误信息
  errorType?: 'network' | 'api' | 'timeout' | 'validation' | 'content_policy' | 'unknown';

  // 额外信息
  promptLength?: number;              // 提示词长度
  resultSize?: number;                // 结果大小（字节）
  timestamp: number;                  // 记录时间戳
}

/**
 * 性能统计摘要
 */
export interface PerformanceStats {
  // 总体统计
  totalTasks: number;                 // 总任务数
  successCount: number;               // 成功任务数
  failedCount: number;                // 失败任务数
  timeoutCount: number;               // 超时任务数
  successRate: number;                // 成功率（百分比）

  // 时间统计
  avgWaitTime: number;                // 平均等待时间（秒）
  minWaitTime: number;                // 最短等待时间（秒）
  maxWaitTime: number;                // 最长等待时间（秒）
  medianWaitTime: number;             // 中位数等待时间（秒）

  // 效率统计
  avgPollCount: number;               // 平均轮询次数
  avgSubmitAttempts: number;          // 平均提交尝试次数

  // 按引擎分类
  byEngine: Record<string, {
    count: number;
    successRate: number;
    avgWaitTime: number;
  }>;

  // 按类型分类
  byType: Record<string, {
    count: number;
    successRate: number;
    avgWaitTime: number;
  }>;

  // 时间范围
  timeRange: {
    start: number;
    end: number;
  };
}

/**
 * 实时监控状态
 */
export interface MonitoringState {
  // 当前活跃任务
  activeTasks: Map<string, PerformanceMetric>;

  // 历史记录（最多保留1000条）
  history: PerformanceMetric[];

  // 最大历史记录数
  maxHistorySize: number;

  // 是否启用监控
  enabled: boolean;
}

/**
 * 告警规则
 */
export interface AlertRule {
  id: string;
  name: string;
  type: 'success_rate' | 'wait_time' | 'error_rate';
  threshold: number;
  enabled: boolean;
}

/**
 * 告警事件
 */
export interface Alert {
  id: string;
  ruleId: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  message: string;
  timestamp: number;
  data?: any;
}
