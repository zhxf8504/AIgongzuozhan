/**
 * 任务队列状态面板
 * 显示队列统计、运行中任务、历史记录
 */

import React, { useState, useEffect } from 'react';
import { taskQueue, QueueStats, QueuedTask } from '../services/queue';
import { Layers, Play, CheckCircle, XCircle, Clock, AlertCircle, Pause } from 'lucide-react';

export const TaskQueuePanel: React.FC = () => {
  const [stats, setStats] = useState<QueueStats>({ total: 0, queued: 0, running: 0, completed: 0, failed: 0, cancelled: 0 });
  const [tasks, setTasks] = useState<{ queued: QueuedTask[]; running: QueuedTask[]; completed: QueuedTask[] }>({
    queued: [],
    running: [],
    completed: []
  });
  const [maxConcurrent, setMaxConcurrent] = useState(3);

  // 刷新数据
  const refreshData = () => {
    setStats(taskQueue.getStats());
    setTasks(taskQueue.getAllTasks());
    setMaxConcurrent(taskQueue.getMaxConcurrent());
  };

  useEffect(() => {
    refreshData();

    // ❌ 已禁用自动轮询（原：每2秒自动刷新）
    // 降低API请求频率，避免429错误
    // const interval = setInterval(refreshData, 2000);
    // return () => clearInterval(interval);
  }, []);

  // 修改并发数
  const handleMaxConcurrentChange = (value: number) => {
    taskQueue.setMaxConcurrent(value);
    setMaxConcurrent(value);
  };

  // 清空队列
  const handleClearQueue = () => {
    if (confirm('确定要清空队列吗？正在运行的任务不会受影响。')) {
      taskQueue.clearQueue();
      refreshData();
    }
  };

  // 格式化时间
  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    if (seconds < 60) return `${seconds}秒`;
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}分${remainingSeconds}秒`;
  };

  return (
    <div className="space-y-4">
      {/* 标题栏 */}
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-bold flex items-center gap-2">
          <Layers className="w-6 h-6 text-indigo-500" />
          任务队列管理
        </h2>

        {/* 并发数控制 */}
        <div className="flex items-center gap-3">
          <label className="text-sm text-gray-600">最大并发:</label>
          <select
            value={maxConcurrent}
            onChange={(e) => handleMaxConcurrentChange(Number(e.target.value))}
            className="px-3 py-1 border border-gray-300 rounded-md text-sm"
          >
            <option value={1}>1 个</option>
            <option value={2}>2 个</option>
            <option value={3}>3 个</option>
            <option value={5}>5 个</option>
          </select>
        </div>
      </div>

      {/* 统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
        {/* 总任务数 */}
        <div className="bg-white p-3 rounded-lg shadow-sm border border-gray-200">
          <p className="text-xs text-gray-500">总任务</p>
          <p className="text-2xl font-bold text-gray-900">{stats.total}</p>
        </div>

        {/* 队列中 */}
        <div className="bg-blue-50 p-3 rounded-lg shadow-sm border border-blue-200">
          <p className="text-xs text-blue-600">队列中</p>
          <p className="text-2xl font-bold text-blue-700">{stats.queued}</p>
        </div>

        {/* 运行中 */}
        <div className="bg-purple-50 p-3 rounded-lg shadow-sm border border-purple-200">
          <p className="text-xs text-purple-600">运行中</p>
          <p className="text-2xl font-bold text-purple-700">{stats.running}/{maxConcurrent}</p>
        </div>

        {/* 已完成 */}
        <div className="bg-green-50 p-3 rounded-lg shadow-sm border border-green-200">
          <p className="text-xs text-green-600">已完成</p>
          <p className="text-2xl font-bold text-green-700">{stats.completed}</p>
        </div>

        {/* 已失败 */}
        <div className="bg-red-50 p-3 rounded-lg shadow-sm border border-red-200">
          <p className="text-xs text-red-600">已失败</p>
          <p className="text-2xl font-bold text-red-700">{stats.failed}</p>
        </div>

        {/* 已取消 */}
        <div className="bg-gray-50 p-3 rounded-lg shadow-sm border border-gray-200">
          <p className="text-xs text-gray-600">已取消</p>
          <p className="text-2xl font-bold text-gray-700">{stats.cancelled}</p>
        </div>
      </div>

      {/* 运行中的任务 */}
      {tasks.running.length > 0 && (
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Play className="w-5 h-5 text-purple-500" />
            运行中 ({tasks.running.length})
          </h3>
          <div className="space-y-2">
            {tasks.running.map((task) => (
              <div key={task.id} className="flex items-center justify-between p-3 bg-purple-50 rounded border border-purple-200">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm capitalize">{task.type}</span>
                    {task.metadata?.engine && (
                      <span className="text-xs text-gray-500">/ {task.metadata.engine}</span>
                    )}
                  </div>
                  {task.metadata?.prompt && (
                    <p className="text-xs text-gray-600 mt-1 truncate">{task.metadata.prompt}</p>
                  )}
                </div>
                <div className="text-sm text-gray-600">
                  {task.startedAt && formatDuration(Date.now() - task.startedAt)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 队列中的任务 */}
      {tasks.queued.length > 0 && (
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-500" />
            队列中 ({tasks.queued.length})
          </h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {tasks.queued.slice(0, 10).map((task) => (
              <div key={task.id} className="flex items-center justify-between p-3 bg-blue-50 rounded border border-blue-200">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm capitalize">{task.type}</span>
                    {task.priority === 'high' && (
                      <span className="px-2 py-0.5 bg-red-100 text-red-700 text-xs rounded">高优先级</span>
                    )}
                    {task.metadata?.engine && (
                      <span className="text-xs text-gray-500">/ {task.metadata.engine}</span>
                    )}
                  </div>
                  {task.metadata?.prompt && (
                    <p className="text-xs text-gray-600 mt-1 truncate">{task.metadata.prompt}</p>
                  )}
                </div>
                <button
                  onClick={() => {
                    taskQueue.cancelTask(task.id);
                    refreshData();
                  }}
                  className="text-xs text-gray-500 hover:text-red-600"
                >
                  取消
                </button>
              </div>
            ))}
            {tasks.queued.length > 10 && (
              <p className="text-xs text-gray-500 text-center py-2">还有 {tasks.queued.length - 10} 个任务...</p>
            )}
          </div>
        </div>
      )}

      {/* 最近完成/失败的任务 */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
        <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <AlertCircle className="w-5 h-5 text-gray-500" />
          最近任务
        </h3>
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {tasks.completed.slice(-10).reverse().map((task) => (
            <div key={task.id} className={`flex items-center justify-between p-3 rounded border ${
              task.status === 'completed' ? 'bg-green-50 border-green-200' :
              task.status === 'failed' ? 'bg-red-50 border-red-200' :
              'bg-gray-50 border-gray-200'
            }`}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  {task.status === 'completed' && <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />}
                  {task.status === 'failed' && <XCircle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                  {task.status === 'cancelled' && <Pause className="w-4 h-4 text-gray-500 flex-shrink-0" />}
                  <span className="font-medium text-sm capitalize">{task.type}</span>
                  {task.metadata?.engine && (
                    <span className="text-xs text-gray-500">/ {task.metadata.engine}</span>
                  )}
                </div>
                {task.error && (
                  <p className="text-xs text-red-600 mt-1 truncate">{task.error}</p>
                )}
              </div>
              <div className="text-xs text-gray-500">
                {task.completedAt && task.startedAt && formatDuration(task.completedAt - task.startedAt)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-3">
        <button
          onClick={refreshData}
          className="px-4 py-2 bg-blue-500 text-white rounded-md hover:bg-blue-600 transition-colors"
        >
          刷新状态
        </button>
        <button
          onClick={handleClearQueue}
          className="px-4 py-2 bg-red-100 text-red-700 rounded-md hover:bg-red-200 transition-colors"
          disabled={tasks.queued.length === 0}
        >
          清空队列
        </button>
        <button
          onClick={() => taskQueue.printStatus()}
          className="px-4 py-2 bg-gray-200 text-gray-700 rounded-md hover:bg-gray-300 transition-colors"
        >
          控制台输出
        </button>
      </div>
    </div>
  );
};
