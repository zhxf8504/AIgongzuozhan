/**
 * 任务队列导出文件
 * 统一导出队列管理器、相关类型以及引擎专用入队函数
 */

export { TaskQueueManager, taskQueue } from './TaskQueueManager';
export type {
  QueuedTask,
  TaskStatus,
  TaskPriority,
  QueueStats,
  NodeQueueStats
} from './TaskQueueManager';

import { taskQueue } from './TaskQueueManager';
import type { QueuedTask } from './TaskQueueManager';

/**
 * 通用入队辅助函数
 * 将任务加入队列并返回 Promise，resolve 为任务结果
 */
function enqueueTask<T>(task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    taskQueue.addTask<T>({
      ...task,
      onComplete: (result: T) => resolve(result),
      onError: (error: Error) => reject(error)
    });
  });
}

/** KegeAI 引擎专用入队函数 */
export function enqueueKegeaiTask<T = string | null>(
  task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>
): Promise<T> {
  return enqueueTask<T>(task);
}

/** MiniMax 引擎专用入队函数 */
export function enqueueMiniMaxTask<T = string | null>(
  task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>
): Promise<T> {
  return enqueueTask<T>(task);
}

/** Pollo 引擎专用入队函数 */
export function enqueuePolloTask<T = string | null>(
  task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>
): Promise<T> {
  return enqueueTask<T>(task);
}

/** Volcano 引擎专用入队函数 */
export function enqueueVolcanoTask<T = string | null>(
  task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>
): Promise<T> {
  return enqueueTask<T>(task);
}
