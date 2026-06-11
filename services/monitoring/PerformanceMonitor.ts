/**
 * 性能监控管理器
 * 负责收集、存储和分析性能指标
 */

import { PerformanceMetric, PerformanceStats, MonitoringState, Alert, AlertRule } from './types';

class PerformanceMonitor {
  private state: MonitoringState;
  private readonly STORAGE_KEY = 'dazzling_star_performance_metrics';
  private readonly ALERT_RULES_KEY = 'dazzling_star_alert_rules';
  private readonly STORAGE_ENABLED = false; // 🔧 禁用 localStorage 存储，改为纯内存模式
  private alertRules: AlertRule[];
  private alerts: Alert[];

  constructor() {
    this.state = {
      activeTasks: new Map(),
      history: [],
      maxHistorySize: 100, // 🔧 从1000降到100，减少存储压力
      enabled: true
    };

    // 从 localStorage 加载历史数据
    this.loadHistory();
    this.loadAlertRules();
    this.alerts = [];

    // 自动清理超过7天的旧数据（仅在启用存储时）
    if (this.STORAGE_ENABLED) {
      this.cleanupOldData();
    }
  }

  /**
   * 启用监控
   */
  enable(): void {
    this.state.enabled = true;
    console.log('📊 [PerformanceMonitor] 性能监控已启用');
  }

  /**
   * 禁用监控
   */
  disable(): void {
    this.state.enabled = false;
    console.log('📊 [PerformanceMonitor] 性能监控已禁用');
  }

  /**
   * 开始监控一个任务
   */
  startTask(taskId: string, engine: string, type: 'image' | 'video' | 'text', model: string, promptLength?: number): void {
    if (!this.state.enabled) return;

    const metric: PerformanceMetric = {
      taskId,
      engine,
      type,
      model,
      startTime: Date.now(),
      submitAttempts: 0,
      pollCount: 0,
      status: 'success', // 默认值，后续会更新
      timestamp: Date.now(),
      promptLength
    };

    this.state.activeTasks.set(taskId, metric);
    console.log(`📊 [PerformanceMonitor] 开始监控任务: ${taskId} (${engine}/${type})`);
  }

  /**
   * 记录提交尝试
   */
  recordSubmitAttempt(taskId: string): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.submitAttempts++;
    }
  }

  /**
   * 记录提交成功
   */
  recordSubmitSuccess(taskId: string): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.submitTime = Date.now();
    }
  }

  /**
   * 记录轮询查询
   */
  recordPoll(taskId: string): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.pollCount++;
    }
  }

  /**
   * 任务完成（成功）
   */
  completeTask(taskId: string, resultSize?: number): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.endTime = Date.now();
      metric.status = 'success';
      metric.waitTime = Math.floor((metric.endTime - metric.startTime) / 1000);
      metric.resultSize = resultSize;

      this.finishTask(taskId);
      console.log(`✅ [PerformanceMonitor] 任务完成: ${taskId} (等待${metric.waitTime}秒, 轮询${metric.pollCount}次)`);
    }
  }

  /**
   * 任务失败
   */
  failTask(taskId: string, errorMessage: string, errorType: 'network' | 'api' | 'timeout' | 'validation' | 'content_policy' | 'unknown' = 'unknown'): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.endTime = Date.now();
      metric.status = 'failed';
      metric.waitTime = Math.floor((metric.endTime - metric.startTime) / 1000);
      metric.errorMessage = errorMessage;
      metric.errorType = errorType;

      this.finishTask(taskId);
      console.error(`❌ [PerformanceMonitor] 任务失败: ${taskId} - ${errorMessage}`);

      // 检查告警
      this.checkAlerts();
    }
  }

  /**
   * 任务超时
   */
  timeoutTask(taskId: string): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.endTime = Date.now();
      metric.status = 'timeout';
      metric.waitTime = Math.floor((metric.endTime - metric.startTime) / 1000);

      this.finishTask(taskId);
      console.warn(`⏱️ [PerformanceMonitor] 任务超时: ${taskId}`);

      // 检查告警
      this.checkAlerts();
    }
  }

  /**
   * 任务取消
   */
  cancelTask(taskId: string): void {
    if (!this.state.enabled) return;

    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      metric.endTime = Date.now();
      metric.status = 'cancelled';
      metric.waitTime = Math.floor((metric.endTime - metric.startTime) / 1000);

      this.finishTask(taskId);
      console.log(`🚫 [PerformanceMonitor] 任务取消: ${taskId}`);
    }
  }

  /**
   * 完成任务并存储到历史
   */
  private finishTask(taskId: string): void {
    const metric = this.state.activeTasks.get(taskId);
    if (metric) {
      // 添加到历史记录
      this.state.history.push(metric);

      // 限制历史记录数量
      if (this.state.history.length > this.state.maxHistorySize) {
        this.state.history = this.state.history.slice(-this.state.maxHistorySize);
      }

      // 从活跃任务中移除
      this.state.activeTasks.delete(taskId);

      // 保存到 localStorage
      this.saveHistory();
    }
  }

  /**
   * 获取统计数据
   */
  getStats(timeRangeMinutes?: number): PerformanceStats {
    let metrics = this.state.history;

    // 如果指定了时间范围，过滤数据
    if (timeRangeMinutes) {
      const cutoffTime = Date.now() - timeRangeMinutes * 60 * 1000;
      metrics = metrics.filter(m => m.timestamp >= cutoffTime);
    }

    if (metrics.length === 0) {
      return this.getEmptyStats();
    }

    // 总体统计
    const totalTasks = metrics.length;
    const successCount = metrics.filter(m => m.status === 'success').length;
    const failedCount = metrics.filter(m => m.status === 'failed').length;
    const timeoutCount = metrics.filter(m => m.status === 'timeout').length;
    const successRate = totalTasks > 0 ? (successCount / totalTasks) * 100 : 0;

    // 时间统计（只统计已完成的任务）
    const completedMetrics = metrics.filter(m => m.waitTime !== undefined);
    const waitTimes = completedMetrics.map(m => m.waitTime!).sort((a, b) => a - b);
    const avgWaitTime = waitTimes.length > 0 ? waitTimes.reduce((sum, t) => sum + t, 0) / waitTimes.length : 0;
    const minWaitTime = waitTimes.length > 0 ? waitTimes[0] : 0;
    const maxWaitTime = waitTimes.length > 0 ? waitTimes[waitTimes.length - 1] : 0;
    const medianWaitTime = waitTimes.length > 0 ? waitTimes[Math.floor(waitTimes.length / 2)] : 0;

    // 效率统计
    const avgPollCount = metrics.reduce((sum, m) => sum + m.pollCount, 0) / totalTasks;
    const avgSubmitAttempts = metrics.reduce((sum, m) => sum + m.submitAttempts, 0) / totalTasks;

    // 按引擎分类
    const byEngine: Record<string, { count: number; successRate: number; avgWaitTime: number }> = {};
    const engines = [...new Set(metrics.map(m => m.engine))];
    engines.forEach(engine => {
      const engineMetrics = metrics.filter(m => m.engine === engine);
      const engineSuccess = engineMetrics.filter(m => m.status === 'success').length;
      const engineWaitTimes = engineMetrics.filter(m => m.waitTime !== undefined).map(m => m.waitTime!);
      const engineAvgWaitTime = engineWaitTimes.length > 0
        ? engineWaitTimes.reduce((sum, t) => sum + t, 0) / engineWaitTimes.length
        : 0;

      byEngine[engine] = {
        count: engineMetrics.length,
        successRate: engineMetrics.length > 0 ? (engineSuccess / engineMetrics.length) * 100 : 0,
        avgWaitTime: engineAvgWaitTime
      };
    });

    // 按类型分类
    const byType: Record<string, { count: number; successRate: number; avgWaitTime: number }> = {};
    const types = [...new Set(metrics.map(m => m.type))];
    types.forEach(type => {
      const typeMetrics = metrics.filter(m => m.type === type);
      const typeSuccess = typeMetrics.filter(m => m.status === 'success').length;
      const typeWaitTimes = typeMetrics.filter(m => m.waitTime !== undefined).map(m => m.waitTime!);
      const typeAvgWaitTime = typeWaitTimes.length > 0
        ? typeWaitTimes.reduce((sum, t) => sum + t, 0) / typeWaitTimes.length
        : 0;

      byType[type] = {
        count: typeMetrics.length,
        successRate: typeMetrics.length > 0 ? (typeSuccess / typeMetrics.length) * 100 : 0,
        avgWaitTime: typeAvgWaitTime
      };
    });

    return {
      totalTasks,
      successCount,
      failedCount,
      timeoutCount,
      successRate,
      avgWaitTime,
      minWaitTime,
      maxWaitTime,
      medianWaitTime,
      avgPollCount,
      avgSubmitAttempts,
      byEngine,
      byType,
      timeRange: {
        start: metrics[0].timestamp,
        end: metrics[metrics.length - 1].timestamp
      }
    };
  }

  /**
   * 获取空的统计数据
   */
  private getEmptyStats(): PerformanceStats {
    return {
      totalTasks: 0,
      successCount: 0,
      failedCount: 0,
      timeoutCount: 0,
      successRate: 0,
      avgWaitTime: 0,
      minWaitTime: 0,
      maxWaitTime: 0,
      medianWaitTime: 0,
      avgPollCount: 0,
      avgSubmitAttempts: 0,
      byEngine: {},
      byType: {},
      timeRange: { start: 0, end: 0 }
    };
  }

  /**
   * 获取最近的任务记录
   */
  getRecentMetrics(count: number = 20): PerformanceMetric[] {
    return this.state.history.slice(-count).reverse();
  }

  /**
   * 获取活跃任务
   */
  getActiveTasks(): PerformanceMetric[] {
    return Array.from(this.state.activeTasks.values());
  }

  /**
   * 清除历史数据
   */
  clearHistory(): void {
    this.state.history = [];
    this.saveHistory();
    console.log('🗑️ [PerformanceMonitor] 历史数据已清除');
  }

  /**
   * 检查告警规则
   */
  private checkAlerts(): void {
    const stats = this.getStats(60); // 检查最近60分钟的数据

    this.alertRules.filter(rule => rule.enabled).forEach(rule => {
      let triggered = false;
      let message = '';

      switch (rule.type) {
        case 'success_rate':
          if (stats.successRate < rule.threshold) {
            triggered = true;
            message = `成功率过低: ${stats.successRate.toFixed(1)}% < ${rule.threshold}%`;
          }
          break;

        case 'wait_time':
          if (stats.avgWaitTime > rule.threshold) {
            triggered = true;
            message = `平均等待时间过长: ${stats.avgWaitTime.toFixed(1)}秒 > ${rule.threshold}秒`;
          }
          break;

        case 'error_rate':
          const errorRate = stats.totalTasks > 0
            ? ((stats.failedCount + stats.timeoutCount) / stats.totalTasks) * 100
            : 0;
          if (errorRate > rule.threshold) {
            triggered = true;
            message = `错误率过高: ${errorRate.toFixed(1)}% > ${rule.threshold}%`;
          }
          break;
      }

      if (triggered) {
        this.createAlert(rule.id, 'warning', message, stats);
      }
    });
  }

  /**
   * 创建告警
   */
  private createAlert(ruleId: string, severity: 'info' | 'warning' | 'error' | 'critical', message: string, data?: any): void {
    const alert: Alert = {
      id: `alert_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      ruleId,
      severity,
      message,
      timestamp: Date.now(),
      data
    };

    this.alerts.push(alert);

    // 只保留最近100条告警
    if (this.alerts.length > 100) {
      this.alerts = this.alerts.slice(-100);
    }

    console.warn(`⚠️ [PerformanceMonitor] 告警: ${message}`);
  }

  /**
   * 获取告警列表
   */
  getAlerts(): Alert[] {
    return this.alerts;
  }

  /**
   * 清除告警
   */
  clearAlerts(): void {
    this.alerts = [];
  }

  /**
   * 添加告警规则
   */
  addAlertRule(rule: AlertRule): void {
    this.alertRules.push(rule);
    this.saveAlertRules();
  }

  /**
   * 获取告警规则
   */
  getAlertRules(): AlertRule[] {
    return this.alertRules;
  }

  /**
   * 保存历史数据到 localStorage
   */
  private saveHistory(): void {
    // 🔧 如果禁用存储，直接返回
    if (!this.STORAGE_ENABLED) {
      return;
    }

    try {
      const dataToSave = JSON.stringify(this.state.history);

      // 检查数据大小（超过2MB发出警告）
      const sizeInMB = new Blob([dataToSave]).size / 1024 / 1024;
      if (sizeInMB > 2) {
        console.warn(`[PerformanceMonitor] 历史数据过大: ${sizeInMB.toFixed(2)}MB，执行自动清理...`);
        // 只保留最近50条
        this.state.history = this.state.history.slice(-50);
        return this.saveHistory(); // 递归保存精简后的数据
      }

      localStorage.setItem(this.STORAGE_KEY, dataToSave);
    } catch (error) {
      // 捕获 QuotaExceededError
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        console.warn('[PerformanceMonitor] LocalStorage空间不足，切换到纯内存模式');
        // 不再尝试保存，改为纯内存模式
        console.log('[PerformanceMonitor] 性能数据将仅保存在内存中，刷新页面后丢失');
      } else {
        console.error('[PerformanceMonitor] 保存历史数据失败:', error);
      }
    }
  }

  /**
   * 从 localStorage 加载历史数据
   */
  private loadHistory(): void {
    // 🔧 如果禁用存储，跳过加载
    if (!this.STORAGE_ENABLED) {
      console.log('📊 [PerformanceMonitor] 纯内存模式（不使用 LocalStorage）');
      return;
    }

    try {
      const stored = localStorage.getItem(this.STORAGE_KEY);
      if (stored) {
        this.state.history = JSON.parse(stored);
        console.log(`📊 [PerformanceMonitor] 加载了 ${this.state.history.length} 条历史记录`);
      }
    } catch (error) {
      console.error('[PerformanceMonitor] 加载历史数据失败:', error);
    }
  }

  /**
   * 保存告警规则
   */
  private saveAlertRules(): void {
    // 🔧 如果禁用存储，直接返回
    if (!this.STORAGE_ENABLED) {
      return;
    }

    try {
      localStorage.setItem(this.ALERT_RULES_KEY, JSON.stringify(this.alertRules));
    } catch (error) {
      // 捕获 QuotaExceededError
      if (error instanceof DOMException && error.name === 'QuotaExceededError') {
        console.warn('[PerformanceMonitor] LocalStorage空间不足，无法保存告警规则（切换到内存模式）');
      } else {
        console.error('[PerformanceMonitor] 保存告警规则失败:', error);
      }
    }
  }

  /**
   * 加载告警规则
   */
  private loadAlertRules(): void {
    // 🔧 如果禁用存储，使用默认规则
    if (!this.STORAGE_ENABLED) {
      this.alertRules = [
        { id: 'rule_1', name: '成功率过低', type: 'success_rate', threshold: 90, enabled: true },
        { id: 'rule_2', name: '等待时间过长', type: 'wait_time', threshold: 300, enabled: true },
        { id: 'rule_3', name: '错误率过高', type: 'error_rate', threshold: 10, enabled: true }
      ];
      return;
    }

    try {
      const stored = localStorage.getItem(this.ALERT_RULES_KEY);
      if (stored) {
        this.alertRules = JSON.parse(stored);
      } else {
        // 默认告警规则
        this.alertRules = [
          { id: 'rule_1', name: '成功率过低', type: 'success_rate', threshold: 90, enabled: true },
          { id: 'rule_2', name: '等待时间过长', type: 'wait_time', threshold: 300, enabled: true },
          { id: 'rule_3', name: '错误率过高', type: 'error_rate', threshold: 10, enabled: true }
        ];
        this.saveAlertRules();
      }
    } catch (error) {
      console.error('[PerformanceMonitor] 加载告警规则失败:', error);
      this.alertRules = [];
    }
  }

  /**
   * 清理超过7天的旧数据
   */
  private cleanupOldData(): void {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const originalLength = this.state.history.length;

    // 过滤掉超过7天的数据
    this.state.history = this.state.history.filter(metric => metric.timestamp >= sevenDaysAgo);

    const cleanedCount = originalLength - this.state.history.length;
    if (cleanedCount > 0) {
      console.log(`🗑️ [PerformanceMonitor] 清理了 ${cleanedCount} 条超过7天的旧数据`);
      this.saveHistory();
    }
  }

  /**
   * 打印统计报告
   */
  printStats(timeRangeMinutes?: number): void {
    const stats = this.getStats(timeRangeMinutes);

    console.log('\n📊 ========== 性能监控报告 ==========');
    console.log(`总任务数: ${stats.totalTasks}`);
    console.log(`成功: ${stats.successCount} | 失败: ${stats.failedCount} | 超时: ${stats.timeoutCount}`);
    console.log(`成功率: ${stats.successRate.toFixed(1)}%`);
    console.log(`\n平均等待时间: ${stats.avgWaitTime.toFixed(1)}秒`);
    console.log(`最短等待时间: ${stats.minWaitTime.toFixed(1)}秒`);
    console.log(`最长等待时间: ${stats.maxWaitTime.toFixed(1)}秒`);
    console.log(`中位数等待时间: ${stats.medianWaitTime.toFixed(1)}秒`);
    console.log(`\n平均轮询次数: ${stats.avgPollCount.toFixed(1)}`);
    console.log(`平均提交尝试: ${stats.avgSubmitAttempts.toFixed(1)}`);

    console.log('\n按引擎分类:');
    Object.entries(stats.byEngine).forEach(([engine, data]) => {
      console.log(`  ${engine}: ${data.count}次 | 成功率${data.successRate.toFixed(1)}% | 平均${data.avgWaitTime.toFixed(1)}秒`);
    });

    console.log('\n按类型分类:');
    Object.entries(stats.byType).forEach(([type, data]) => {
      console.log(`  ${type}: ${data.count}次 | 成功率${data.successRate.toFixed(1)}% | 平均${data.avgWaitTime.toFixed(1)}秒`);
    });

    console.log('=====================================\n');
  }
}

// 创建全局单例
export const performanceMonitor = new PerformanceMonitor();

// 在开发环境下暴露到 window 对象方便调试
if (import.meta.env.DEV) {
  (window as any).performanceMonitor = performanceMonitor;
}
