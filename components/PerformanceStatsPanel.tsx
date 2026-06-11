/**
 * 性能统计仪表板组件
 * 显示系统性能指标和历史记录
 */

import React, { useState, useEffect, useCallback } from 'react';
import { performanceMonitor, PerformanceStats, PerformanceMetric } from '../services/monitoring';
import { Activity, TrendingUp, Clock, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

export const PerformanceStatsPanel: React.FC = () => {
  const [stats, setStats] = useState<PerformanceStats | null>(null);
  const [recentTasks, setRecentTasks] = useState<PerformanceMetric[]>([]);
  const [timeRange, setTimeRange] = useState<number>(60); // 默认显示最近60分钟

  // 刷新统计数据
  const refreshStats = useCallback(() => {
    const newStats = performanceMonitor.getStats(timeRange);
    const newRecentTasks = performanceMonitor.getRecentMetrics(10);

    setStats(newStats);
    setRecentTasks(newRecentTasks);
  }, [timeRange]);

  useEffect(() => {
    refreshStats();

    // ❌ 已禁用自动轮询（原：每5秒自动刷新）
    // 降低API请求频率，避免429错误
    // const interval = setInterval(refreshStats, 5000);
    // return () => clearInterval(interval);
  }, [refreshStats]);

  if (!stats) {
    return (
      <div className="p-4 bg-gray-50 rounded-lg">
        <p className="text-gray-500">加载统计数据中...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 标题栏 */}
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Activity className="w-6 h-6 text-blue-500" />
          性能监控仪表板
        </h2>

        {/* 时间范围选择器 */}
        <select
          value={timeRange}
          onChange={(e) => setTimeRange(Number(e.target.value))}
          className="px-3 py-1 border border-gray-300 rounded-md text-sm"
        >
          <option value={15}>最近15分钟</option>
          <option value={60}>最近1小时</option>
          <option value={240}>最近4小时</option>
          <option value={1440}>最近24小时</option>
          <option value={0}>全部数据</option>
        </select>
      </div>

      {/* 总体统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* 总任务数 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">总任务数</p>
              <p className="text-2xl font-bold text-gray-900">{stats.totalTasks}</p>
            </div>
            <Activity className="w-8 h-8 text-blue-500 opacity-50" />
          </div>
        </div>

        {/* 成功率 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">成功率</p>
              <p className={`text-2xl font-bold ${stats.successRate >= 90 ? 'text-green-600' : stats.successRate >= 70 ? 'text-yellow-600' : 'text-red-600'}`}>
                {stats.successRate.toFixed(1)}%
              </p>
            </div>
            {stats.successRate >= 90 ? (
              <CheckCircle className="w-8 h-8 text-green-500 opacity-50" />
            ) : (
              <AlertTriangle className="w-8 h-8 text-yellow-500 opacity-50" />
            )}
          </div>
        </div>

        {/* 平均等待时间 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">平均等待</p>
              <p className="text-2xl font-bold text-gray-900">{stats.avgWaitTime.toFixed(1)}s</p>
            </div>
            <Clock className="w-8 h-8 text-purple-500 opacity-50" />
          </div>
        </div>

        {/* 平均轮询次数 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-500">平均轮询</p>
              <p className="text-2xl font-bold text-gray-900">{stats.avgPollCount.toFixed(1)}次</p>
            </div>
            <TrendingUp className="w-8 h-8 text-indigo-500 opacity-50" />
          </div>
        </div>
      </div>

      {/* 详细统计 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 按引擎分类 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">按引擎统计</h3>
          <div className="space-y-2">
            {Object.entries(stats.byEngine).map(([engine, data]) => {
              const engineData = data as { count: number; successRate: number; avgWaitTime: number };
              return (
                <div key={engine} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900 capitalize">{engine}</p>
                    <p className="text-xs text-gray-500">{engineData.count}次 | {engineData.avgWaitTime.toFixed(1)}s</p>
                  </div>
                  <div className={`px-2 py-1 rounded text-xs font-medium ${
                    engineData.successRate >= 90 ? 'bg-green-100 text-green-700' :
                    engineData.successRate >= 70 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {engineData.successRate.toFixed(1)}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 按类型分类 */}
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3">按类型统计</h3>
          <div className="space-y-2">
            {Object.entries(stats.byType).map(([type, data]) => {
              const typeData = data as { count: number; successRate: number; avgWaitTime: number };
              return (
                <div key={type} className="flex items-center justify-between py-2 border-b border-gray-100 last:border-0">
                  <div className="flex-1">
                    <p className="font-medium text-gray-900 capitalize">{type}</p>
                    <p className="text-xs text-gray-500">{typeData.count}次 | {typeData.avgWaitTime.toFixed(1)}s</p>
                  </div>
                  <div className={`px-2 py-1 rounded text-xs font-medium ${
                    typeData.successRate >= 90 ? 'bg-green-100 text-green-700' :
                    typeData.successRate >= 70 ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {typeData.successRate.toFixed(1)}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 最近任务列表 */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
        <h3 className="font-semibold text-gray-900 mb-3">最近任务</h3>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {recentTasks.map((task) => (
            <div key={task.taskId} className="flex items-center justify-between py-2 px-3 hover:bg-gray-50 rounded border border-gray-100">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  {task.status === 'success' && <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />}
                  {task.status === 'failed' && <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                  {task.status === 'timeout' && <Clock className="w-4 h-4 text-yellow-500 flex-shrink-0" />}
                  <span className="font-medium text-sm text-gray-900 capitalize">{task.engine}</span>
                  <span className="text-xs text-gray-500">/ {task.type}</span>
                </div>
                <p className="text-xs text-gray-500 mt-1 truncate">
                  {task.promptLength ? `提示词: ${task.promptLength}字` : ''}
                  {task.errorMessage && ` | 错误: ${task.errorMessage}`}
                </p>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                {task.waitTime !== undefined && (
                  <span className="text-sm text-gray-600">{task.waitTime}s</span>
                )}
                <span className="text-xs text-gray-400">{task.pollCount}次</span>
                <span className="text-xs text-gray-400">{task.submitAttempts}试</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-3">
        <button
          onClick={refreshStats}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors"
        >
          刷新数据
        </button>
        <button
          onClick={() => {
            performanceMonitor.printStats(timeRange);
          }}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors"
        >
          导出控制台
        </button>
        <button
          onClick={() => {
            if (confirm('确定要清除所有历史数据吗？')) {
              performanceMonitor.clearHistory();
              refreshStats();
            }
          }}
          className="px-4 py-2 bg-red-100 text-red-700 rounded-md hover:bg-red-200 transition-colors"
        >
          清除历史
        </button>
      </div>
    </div>
  );
};
