/**
 * Pollo API 实现
 * 对接 Pollo AI 聚合平台
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { POLLO_CONFIG, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { safeLog, safeError } from '../errorHandler';
import { performanceMonitor } from '../monitoring';
import { enqueuePolloTask } from '../queue';

export class PolloEngine implements AIEngineInterface {
  private apiKey: string;
  private baseURL: string;

  constructor() {
    this.apiKey = POLLO_CONFIG.apiKey || '';
    this.baseURL = POLLO_CONFIG.baseURL;
  }

  /**
   * 生成图片
   * 注意：Pollo主要提供视频生成服务
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    console.warn('Pollo引擎主要用于视频生成');
    return null;
  }

  /**
   * 生成视频
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    return enqueuePolloTask({
      type: 'video',
      priority: 'normal',
      metadata: {
        engine: 'pollo',
        model,
        prompt: params.prompt
      },
      execute: async () => {
        // 生成任务ID用于监控
        const monitoringTaskId = `pollo_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        // 开始性能监控
        performanceMonitor.startTask(monitoringTaskId, 'pollo', 'video', model, params.prompt.length);

        try {
          // Pollo API endpoint for veo3-1
          const endpoint = this.getEndpointByModel(model);

          // 第一步：创建视频生成任务（方案B-P1优先级3：自动重试）
          let createResponse;
          let createData;
          let taskId: string | undefined;
          const maxSubmitRetries = 3; // 最多重试3次

          for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
            try {
              safeLog(`[Pollo] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);
              performanceMonitor.recordSubmitAttempt(monitoringTaskId);

              createResponse = await fetch(`${this.baseURL}${endpoint}`, {
                method: 'POST',
                headers: {
                  'x-api-key': this.apiKey,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  input: {
                    images: [params.imageUrl],
                    prompt: params.prompt,
                    resolution: this.mapResolution(params.resolution || '720p'),
                    generateAudio: true
                  },
                  webhookUrl: undefined // 不使用webhook，采用轮询方式
                })
              });

              if (!createResponse.ok) {
                const error = await createResponse.text();
                throw new Error(`HTTP ${createResponse.status}: ${error}`);
              }

              createData = await createResponse.json();

              // Pollo API 返回格式：{code: 'SUCCESS', message: 'success', data: {taskId: '...', status: 'waiting'}}
              // 或者直接返回 {id: '...', taskId: '...', task_id: '...', generationId: '...'}
              if (createData.data) {
                // 数据在 data 字段内（注意：Pollo返回的是驼峰命名 taskId，不是下划线 task_id）
                taskId = createData.data.taskId || createData.data.id || createData.data.task_id || createData.data.generationId;
              } else {
                // 数据在顶层
                taskId = createData.taskId || createData.id || createData.task_id || createData.generationId;
              }

              if (taskId) {
                safeLog(`[Pollo] 视频任务已提交: ${taskId}`);
                performanceMonitor.recordSubmitSuccess(monitoringTaskId);
                break; // 成功，跳出重试循环
              } else {
                throw new Error('未返回 taskId');
              }
            } catch (submitError: any) {
              safeError(`[Pollo] 提交尝试 ${attempt} 失败:`, submitError.message);

              if (attempt < maxSubmitRetries) {
                const delay = attempt * 2000; // 2秒、4秒、6秒
                safeLog(`[Pollo] ${delay / 1000}秒后重试...`);
                await new Promise(resolve => setTimeout(resolve, delay));
              } else {
                safeError('[Pollo] 提交失败，已重试3次');
                performanceMonitor.failTask(monitoringTaskId, '提交失败，已重试3次', 'network');
                return null;
              }
            }
          }

          if (!taskId) {
            safeError('Pollo未返回taskId:', createData);
            performanceMonitor.failTask(monitoringTaskId, '未返回taskId', 'api');
            return null;
          }

          // 第二步：轮询任务状态（优化：指数退避策略）
          let maxRetries = 120; // 最多等待10分钟
          let retryCount = 0;
          let interval = 1000; // 初始1秒
          const maxInterval = 8000; // 最大8秒

          while (retryCount < maxRetries) {
            // 指数退避：首次立即，后续动态调整间隔
            if (retryCount > 0) {
              await new Promise(resolve => setTimeout(resolve, interval));
            }

            performanceMonitor.recordPoll(monitoringTaskId);

            const statusResponse = await fetch(`${this.baseURL}/generation/${taskId}`, {
              method: 'GET',
              headers: {
                'x-api-key': this.apiKey
              }
            });

            if (statusResponse.ok) {
              const statusData = await statusResponse.json();

              if (statusData.status === 'completed' && statusData.video_url) {
                safeLog(`[Pollo] 视频生成成功: ${statusData.video_url}`);
                performanceMonitor.completeTask(monitoringTaskId, statusData.video_url.length);
                return statusData.video_url;
              }

              if (statusData.status === 'succeeded' && statusData.output && statusData.output.video_url) {
                safeLog(`[Pollo] 视频生成成功: ${statusData.output.video_url}`);
                performanceMonitor.completeTask(monitoringTaskId, statusData.output.video_url.length);
                return statusData.output.video_url;
              }

              if (statusData.status === 'failed' || statusData.status === 'error') {
                safeError('Pollo视频生成失败:', statusData.error || statusData.message);
                performanceMonitor.failTask(monitoringTaskId, statusData.error || statusData.message || '视频生成失败', 'api');
                return null;
              }

              // 状态为 processing/pending/queued，动态调整轮询间隔
              if (statusData.status === 'processing' || statusData.status === 'pending') {
                interval = Math.min(interval * 1.3, maxInterval); // 处理中，间隔增长30%
              } else if (statusData.status === 'queued') {
                interval = Math.min(interval * 1.5, maxInterval); // 排队中，间隔增长50%
              }
            }

            retryCount++;
          }

          safeError('Pollo视频生成超时');
          performanceMonitor.timeoutTask(monitoringTaskId);
          return null;
        } catch (error) {
          safeError('Pollo视频生成异常:', error);
          performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
          return null;
        }
      }
    });
  }

  /**
   * 健康检查
   */
  async healthCheck(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseURL}/models`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${this.apiKey}`
        }
      });
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * 根据模型选择API端点
   */
  private getEndpointByModel(model: string): string {
    if (model.includes('veo') || model === 'pollo-veo-3.1') {
      return '/generation/google/veo3-1';
    }
    if (model.includes('sora')) {
      return '/generation/sora';
    }
    return '/generation';
  }

  /**
   * 映射分辨率
   */
  private mapResolution(resolution: string): string {
    const mapping: Record<string, string> = {
      '720p': '720p',
      '1080p': '1080p',
      '1080P': '1080p',
      '720P': '720p'
    };
    return mapping[resolution] || '720p';
  }
}
