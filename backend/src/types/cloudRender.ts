/**
 * 云端渲染类型定义
 */

export interface RenderTask {
  id: string;
  userId: number;
  nodeId: string;
  engine: 'runninghub' | 'volcano' | 'custom';
  inputProvider: 'cos' | 'oss' | 'url' | 'base64';
  inputKey: string;
  outputProvider: 'cos' | 'oss' | 'url' | null;
  outputKey: string | null;
  status: 'pending' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number;
  errorMessage: string | null;
  params: Record<string, any>;
  externalTaskId: string | null;
  idempotencyKey: string;
  createdAt: Date;
  updatedAt: Date;
  completedAt: Date | null;
}

export interface CreateTaskRequest {
  inputKey: string;
  engine: 'runninghub' | 'volcano' | 'custom';
  params: Record<string, any>;
  idempotencyKey: string;
}

export interface TaskStatusResponse {
  taskId: string;
  status: 'pending' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number;
  outputUrl?: string;
  errorMessage?: string;
}
