/**
 * 任务队列模块导出
 */

import type { QueuedTask } from './TaskQueueManager';

import { taskQueue } from './TaskQueueManager';
export * from './TaskQueueManager';
export { taskQueue };

export const KEGEAI_NODE_ID = 'kegeai';
export const VOLCANO_NODE_ID = 'volcano';
export const MINIMAX_NODE_ID = 'minimax';
export const POLLO_NODE_ID = 'pollo';

const DEFAULT_MAX_CONCURRENT = 2;

taskQueue.setNodeMaxConcurrent(KEGEAI_NODE_ID, DEFAULT_MAX_CONCURRENT);
taskQueue.setNodeMaxConcurrent(VOLCANO_NODE_ID, DEFAULT_MAX_CONCURRENT);
taskQueue.setNodeMaxConcurrent(MINIMAX_NODE_ID, DEFAULT_MAX_CONCURRENT);
taskQueue.setNodeMaxConcurrent(POLLO_NODE_ID, DEFAULT_MAX_CONCURRENT);

type QueuedTaskPayload<T> = Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>;

type EngineNodeId = typeof KEGEAI_NODE_ID | typeof VOLCANO_NODE_ID | typeof MINIMAX_NODE_ID | typeof POLLO_NODE_ID;

function enqueueEngineTask<T>(nodeId: EngineNodeId, task: QueuedTaskPayload<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    taskQueue.addTask<T>({
      ...task,
      metadata: {
        ...task.metadata,
        nodeId
      },
      onComplete: resolve,
      onError: reject
    });
  });
}

export function enqueueKegeaiTask<T>(task: QueuedTaskPayload<T>): Promise<T> {
  return enqueueEngineTask(KEGEAI_NODE_ID, task);
}

export function enqueueVolcanoTask<T>(task: QueuedTaskPayload<T>): Promise<T> {
  return enqueueEngineTask(VOLCANO_NODE_ID, task);
}

export function enqueueMiniMaxTask<T>(task: QueuedTaskPayload<T>): Promise<T> {
  return enqueueEngineTask(MINIMAX_NODE_ID, task);
}

export function enqueuePolloTask<T>(task: QueuedTaskPayload<T>): Promise<T> {
  return enqueueEngineTask(POLLO_NODE_ID, task);
}


