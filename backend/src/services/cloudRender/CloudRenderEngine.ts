/**
 * 云端渲染引擎抽象基类
 */

export interface SubmitTaskParams {
  inputImageUrl: string;
  workflowParams: Record<string, any>;
  callbackUrl?: string;
}

export interface SubmitTaskResult {
  externalTaskId: string;
  status: 'pending' | 'queued' | 'running';
}

export interface QueryTaskResult {
  externalTaskId: string;
  status: 'pending' | 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';
  progress: number; // 0-100
  outputImageUrl?: string;
  errorMessage?: string;
}

/**
 * 云端渲染引擎基类
 */
export abstract class CloudRenderEngine {
  /**
   * 提交渲染任务
   */
  abstract submitTask(params: SubmitTaskParams): Promise<SubmitTaskResult>;

  /**
   * 查询任务状态
   */
  abstract queryTask(externalTaskId: string): Promise<QueryTaskResult>;

  /**
   * 取消任务（可选）
   */
  async cancelTask?(externalTaskId: string): Promise<void>;
}
