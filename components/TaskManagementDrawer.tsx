/**
 * 任务管理抽屉面板组件
 * 版本：v3.4.1
 * 更新日期：2026-01-18
 *
 * 功能：显示当前用户所有云端渲染任务的实时状态
 * 特性：
 * - 抽屉式面板，从顶部导航栏下拉
 * - 自动刷新（每3秒轮询）和手动刷新
 * - 7种状态标签（排队/已提交/运行中/上传中/完成/失败/已取消）
 * - 实时进度条显示
 * - 响应式设计
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  List,
  RotateCw,
  Clock,
  Send,
  Loader2,
  Upload,
  CheckCircle,
  XCircle,
  Ban,
  Sparkles,
  Cloud
} from 'lucide-react';

// 任务状态类型
type TaskStatus = 'queued' | 'submitted' | 'running' | 'uploading' | 'succeeded' | 'failed' | 'cancelled';

// 任务列表项接口
interface RenderTaskListItem {
  id: string;
  type: string; // 'detail-refine' 等
  engine: string; // 'runninghub' 等
  status: TaskStatus;
  progress?: number; // 0-100
  createdAt: string; // ISO 8601
  updatedAt: string;
  errorMessage?: string;
}

interface TaskManagementDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TaskManagementDrawer: React.FC<TaskManagementDrawerProps> = ({ isOpen, onClose }) => {
  const [tasks, setTasks] = useState<RenderTaskListItem[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // 格式化时间（如：1分30秒前）
  const formatElapsedTime = useCallback((createdAt: string): string => {
    const elapsed = Date.now() - new Date(createdAt).getTime();
    const seconds = Math.floor(elapsed / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);

    if (hours > 0) return `${hours}小时${minutes % 60}分`;
    if (minutes > 0) return `${minutes}分${seconds % 60}秒`;
    return `${seconds}秒`;
  }, []);

  // 格式化创建时间（如：2026-01-18 12:00:00）
  const formatCreatedTime = useCallback((createdAt: string): string => {
    const date = new Date(createdAt);
    return date.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
  }, []);

  // 获取任务列表
  const fetchTasks = useCallback(async () => {
    try {
      setIsRefreshing(true);
      const response = await fetch(
        '/api/render-tasks?status=queued,submitted,running,uploading,succeeded,failed,cancelled&limit=50',
        {
          headers: {
            'Authorization': `Bearer ${localStorage.getItem('token')}` // 假设token存在localStorage
          }
        }
      );

      if (!response.ok) {
        throw new Error('获取任务列表失败');
      }

      const data = await response.json();
      setTasks(data.tasks || []);
    } catch (error) {
      console.error('获取任务列表失败:', error);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // 自动刷新（已禁用，避免429错误）
  // ⚠️ 原：每3秒自动刷新，现改为仅在打开时加载一次
  // 用户可通过手动刷新按钮更新数据
  useEffect(() => {
    if (!isOpen) return;

    fetchTasks(); // 立即加载一次

    // ❌ 已禁用自动轮询（原：每3秒刷新一次）
    // const intervalId = setInterval(fetchTasks, 3000);
    // return () => clearInterval(intervalId);
  }, [isOpen, fetchTasks]);

  // 手动刷新
  const handleManualRefresh = useCallback(() => {
    fetchTasks();
  }, [fetchTasks]);

  // 渲染状态标签
  const renderStatusBadge = useCallback((status: TaskStatus) => {
    const statusConfig: Record<TaskStatus, { icon: React.ForwardRefExoticComponent<any>; text: string; bgColor: string; textColor: string; spin?: boolean }> = {
      queued: { icon: Clock, text: '排队中', bgColor: 'bg-yellow-500/20', textColor: 'text-yellow-400' },
      submitted: { icon: Send, text: '已提交', bgColor: 'bg-blue-500/20', textColor: 'text-blue-400' },
      running: { icon: Loader2, text: '运行中', bgColor: 'bg-blue-500/20', textColor: 'text-blue-400', spin: true },
      uploading: { icon: Upload, text: '上传中', bgColor: 'bg-purple-500/20', textColor: 'text-purple-400' },
      succeeded: { icon: CheckCircle, text: '完成', bgColor: 'bg-green-500/20', textColor: 'text-green-400' },
      failed: { icon: XCircle, text: '失败', bgColor: 'bg-red-500/20', textColor: 'text-red-400' },
      cancelled: { icon: Ban, text: '已取消', bgColor: 'bg-gray-500/20', textColor: 'text-gray-500' }
    };

    const config = statusConfig[status];
    const Icon = config.icon;

    return (
      <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs ${config.bgColor} ${config.textColor}`}>
        <Icon className={`w-3 h-3 mr-1.5 ${config.spin ? 'animate-spin' : ''}`} />
        {config.text}
      </span>
    );
  }, []);

  // 渲染进度条（仅running状态）
  const renderProgressBar = useCallback((task: RenderTaskListItem) => {
    if (task.status !== 'running' || task.progress === undefined) {
      return null;
    }

    return (
      <div className="w-full">
        <div className="w-full h-1 bg-gray-700 rounded-full overflow-hidden">
          <div
            className="h-full bg-blue-500 transition-all duration-300"
            style={{ width: `${task.progress}%` }}
          />
        </div>
        <div className="text-xs text-gray-500 mt-1">{task.progress}%</div>
      </div>
    );
  }, []);

  return (
    <>
      {/* 遮罩层 */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-[54] transition-opacity duration-300"
          onClick={onClose}
        />
      )}

      {/* 抽屉面板 */}
      <div
        className={`fixed left-0 right-0 w-full h-[400px] bg-gray-900/98 backdrop-blur-sm border-b border-gray-800 shadow-2xl z-[55] transition-transform duration-300 ${
          isOpen ? 'translate-y-[64px]' : '-translate-y-full'
        }`}
      >
        {/* 标题栏 */}
        <div className="h-12 px-8 flex items-center justify-between border-b border-gray-700">
          <div className="flex items-center gap-2">
            <List className="w-5 h-5 text-blue-400" />
            <h2 className="text-lg font-bold text-white">任务管理</h2>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="p-1.5 rounded hover:bg-gray-700/50 transition-colors"
              title="刷新"
            >
              <RotateCw className={`w-4 h-4 text-gray-400 ${isRefreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded hover:bg-red-500/20 transition-colors"
              title="关闭"
            >
              <X className="w-4 h-4 text-gray-400 hover:text-red-400" />
            </button>
          </div>
        </div>

        {/* 任务列表区域 */}
        <div className="h-[calc(100%-48px)] overflow-y-auto px-8 py-6">
          {tasks.length === 0 ? (
            /* 空状态 */
            <div className="h-full flex flex-col items-center justify-center">
              <Cloud className="w-10 h-10 text-gray-600 mb-3" />
              <p className="text-sm text-gray-500">暂无任务</p>
            </div>
          ) : (
            /* 任务列表表格 */
            <table className="w-full">
              <thead>
                <tr className="bg-gray-800/50 border-b border-gray-700">
                  <th className="px-3 py-2 text-left text-xs font-bold text-gray-400 uppercase">任务ID</th>
                  <th className="px-3 py-2 text-left text-xs font-bold text-gray-400 uppercase">类型</th>
                  <th className="px-3 py-2 text-center text-xs font-bold text-gray-400 uppercase">引擎</th>
                  <th className="px-3 py-2 text-center text-xs font-bold text-gray-400 uppercase">状态</th>
                  <th className="px-3 py-2 text-center text-xs font-bold text-gray-400 uppercase">进度</th>
                  <th className="px-3 py-2 text-right text-xs font-bold text-gray-400 uppercase">创建时间</th>
                  <th className="px-3 py-2 text-right text-xs font-bold text-gray-400 uppercase">耗时</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr
                    key={task.id}
                    className="bg-gray-800/30 border-b border-gray-800 hover:bg-gray-700/50 transition-colors"
                  >
                    {/* 任务ID */}
                    <td className="px-3 py-4 text-xs font-mono text-gray-500">
                      {task.id.substring(0, 8)}...
                    </td>

                    {/* 任务类型 */}
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-1.5 text-sm text-white">
                        <Sparkles className="w-3 h-3 text-blue-400" />
                        {task.type === 'detail-refine' ? '细节重绘' : task.type}
                      </div>
                    </td>

                    {/* 引擎 */}
                    <td className="px-3 py-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs ${
                        task.engine === 'runninghub' ? 'bg-blue-500/20 text-blue-400' : 'bg-orange-500/20 text-orange-400'
                      }`}>
                        {task.engine === 'runninghub' ? 'RunningHub' : task.engine}
                      </span>
                    </td>

                    {/* 状态 */}
                    <td className="px-3 py-4 text-center">
                      {renderStatusBadge(task.status)}
                    </td>

                    {/* 进度 */}
                    <td className="px-3 py-4">
                      <div className="w-full max-w-[200px] mx-auto">
                        {renderProgressBar(task)}
                      </div>
                    </td>

                    {/* 创建时间 */}
                    <td className="px-3 py-4 text-right text-xs text-gray-400">
                      {formatCreatedTime(task.createdAt)}
                    </td>

                    {/* 耗时 */}
                    <td className="px-3 py-4 text-right text-xs text-gray-400">
                      {formatElapsedTime(task.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
};
