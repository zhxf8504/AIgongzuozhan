/**
 * RunningHub云端渲染引擎实现
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 基于 RunningHub + ComfyUI 工作流的云端渲染服务
 * 使用 wan 2.2 超强细节重绘工作流模板
 *
 * API 文档参考：runningbubAPI.md
 * ComfyUI 工作流：wan 2.2 超强细节重绘，高清修复，修正含糊内容及结构_api.json
 */

import { CloudRenderEngine } from '../CloudRenderEngine';
import type {
  RenderTaskInput,
  RenderTaskParams,
  RenderJobStatus,
  RenderOutput,
  RenderTaskStatus,
} from '../../../types/cloudRender';
import {
  RunningHubService,
  type CreateTaskRequest,
  TaskStatusCode,
} from './runningHubService';

/**
 * RunningHub配置
 */
export interface RunningHubConfig {
  apiKey: string;                   // API密钥（32位唯一标识）
  baseUrl?: string;                 // API基础URL（默认 https://www.runninghub.cn）
  workflowId: string;               // ComfyUI工作流ID（如 2012756942103519233）
  timeout?: number;                 // 请求超时（毫秒，默认30000）
}

/**
 * RunningHub引擎实现
 */
export class RunningHubEngine extends CloudRenderEngine {
  private readonly config: RunningHubConfig;
  private readonly service: RunningHubService;

  constructor(config: RunningHubConfig) {
    super('RunningHub');
    this.config = {
      baseUrl: 'https://www.runninghub.cn',
      timeout: 30000,
      ...config,
    };

    if (!config.apiKey) {
      throw new Error('[RunningHub] Missing API key');
    }
    if (!config.workflowId) {
      throw new Error('[RunningHub] Missing workflow ID');
    }

    // 初始化 RunningHub 服务
    this.service = new RunningHubService({
      apiKey: this.config.apiKey,
      baseUrl: this.config.baseUrl,
      workflowId: this.config.workflowId,
    });

    this.log('Initialized', {
      baseUrl: this.config.baseUrl,
      workflowId: this.config.workflowId,
    });
  }

  /**
   * 提交渲染任务到 RunningHub
   *
   * 实现流程：
   * 1. 如果输入是 COS URL/Key，需要先下载并上传到 RunningHub
   * 2. 构建 nodeInfoList（修改 Node 17 的 image 参数 + Node 7 的 denoise 参数）
   * 3. 调用 RunningHub API 创建任务
   */
  async submitTask(
    input: RenderTaskInput,
    params: RenderTaskParams
  ): Promise<{ jobId: string }> {
    this.validateInput(input);

    try {
      // Step 1: 上传图片到 RunningHub（如果需要）
      let runningHubImagePath: string;

      if (input.url) {
        // 从 URL 上传
        this.log('Uploading image from URL to RunningHub', { url: input.url });
        runningHubImagePath = await this.service.uploadImage(input.url);
      } else if (input.key) {
        // 从 COS Key 下载并上传（需要先下载）
        // TODO: 集成 COS 下载逻辑
        throw new Error('COS Key upload not implemented yet. Please provide URL instead.');
      } else {
        throw new Error('No valid input provided (url or key required)');
      }

      // Step 2: 构建 nodeInfoList
      const denoiseValue = this.getDenoiseValue(params.intensity || 'medium');

      const nodeInfoList = [
        // Node 17: LoadImage - 替换输入图片
        {
          nodeId: '17',
          fieldName: 'image',
          fieldValue: runningHubImagePath,  // 格式如 "api/user123/xxx.png"
        },
        // Node 7: KSampler - 调整 denoise 强度
        {
          nodeId: '7',
          fieldName: 'denoise',
          fieldValue: denoiseValue,
        },
      ];

      // 如果用户提供了其他 ComfyUI 参数，也加入
      if (params.steps) {
        nodeInfoList.push({
          nodeId: '7',
          fieldName: 'steps',
          fieldValue: params.steps,
        });
      }

      this.log('Submitting task', { nodeInfoList, intensity: params.intensity, denoise: denoiseValue });

      // Step 3: 创建任务
      const response = await this.service.createTask({
        workflowId: this.config.workflowId,
        nodeInfoList,
      });

      const jobId = response.data.taskId;
      this.logSuccess('Task submitted', { jobId });

      return { jobId };
    } catch (error) {
      this.handleError(error, 'Failed to submit task');
    }
  }

  /**
   * 查询任务状态
   *
   * RunningHub API 返回 code：
   * - 0: 成功完成（返回 data 数组，包含输出文件 URL）
   * - 804: 运行中（返回 netWssUrl）
   * - 805: 失败（返回 failedReason）
   * - 813: 排队中
   */
  async getStatus(jobId: string): Promise<RenderJobStatus> {
    this.validateJobId(jobId);

    try {
      const response = await this.service.queryTaskOutputs({ taskId: jobId });

      // 根据 code 映射状态
      let status: RenderTaskStatus;
      let progress: number;
      let outputs: RenderOutput[] | undefined;
      let errorCode: string | undefined;
      let errorMessage: string | undefined;

      switch (response.code) {
        case TaskStatusCode.SUCCESS:
          // 任务成功完成
          status = 'succeeded';
          progress = 100;
          outputs = response.data?.map((file, index) => ({
            provider: 'cos' as const,  // 将从 RunningHub 下载后上传到 COS
            key: '',  // 由 uploading 阶段填充
            url: file.url,
            size: 0,  // 由 uploading 阶段填充
          }));
          this.log('Task succeeded', { jobId, fileCount: outputs?.length });
          break;

        case TaskStatusCode.RUNNING:
          // 任务运行中
          status = 'running';
          progress = 50;  // 无法获取精确进度，使用估算值
          this.log('Task is running', { jobId, wssUrl: response.netWssUrl });
          break;

        case TaskStatusCode.FAILED:
          // 任务失败
          status = 'failed';
          progress = 0;
          errorCode = 'RUNNINGHUB_TASK_FAILED';
          errorMessage = response.failedReason || 'Task failed without reason';
          this.log('Task failed', { jobId, reason: errorMessage });
          break;

        case TaskStatusCode.QUEUED:
          // 任务排队中
          status = 'queued';
          progress = 0;
          this.log('Task is queued', { jobId });
          break;

        default:
          // 未知状态码，默认为运行中
          this.log(`Unknown status code: ${response.code}, treating as running`, { jobId });
          status = 'running';
          progress = 30;
      }

      return {
        status,
        progress,
        outputs,
        errorCode,
        errorMessage,
      };
    } catch (error) {
      this.handleError(error, 'Failed to query task status');
    }
  }

  /**
   * 根据修复强度获取去噪值
   *
   * 对应 ComfyUI workflow Node 7 的 denoise 参数：
   * - light: 0.3 (轻微修复，保留更多原图细节)
   * - medium: 0.5 (中度修复，平衡效果，默认值)
   * - heavy: 0.7 (重度修复，大幅改善质量)
   */
  private getDenoiseValue(intensity: 'light' | 'medium' | 'heavy'): number {
    const denoiseMap: Record<typeof intensity, number> = {
      light: 0.3,
      medium: 0.5,
      heavy: 0.7,
    };
    return denoiseMap[intensity];
  }

  /**
   * 取消任务（RunningHub暂不支持，预留接口）
   */
  async cancel(jobId: string): Promise<void> {
    this.log('Cancel not supported by RunningHub', { jobId });
    throw new Error('[RunningHub] Cancel operation not supported');
  }
}

/**
 * 创建 RunningHub 引擎实例的工厂函数
 */
export function createRunningHubEngine(config: RunningHubConfig): RunningHubEngine {
  return new RunningHubEngine(config);
}
