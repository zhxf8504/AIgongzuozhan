/**
 * Pollo API 实现
 * 对接 Pollo AI 聚合平台
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { POLLO_CONFIG, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';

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
    try {
      // Pollo API endpoint for veo3-1
      const endpoint = this.getEndpointByModel(model);

      // 第一步：创建视频生成任务
      const createResponse = await fetch(`${this.baseURL}${endpoint}`, {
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
        console.error('Pollo视频生成任务创建失败:', error);
        return null;
      }

      const createData = await createResponse.json();

      // Pollo API 返回格式：{code: 'SUCCESS', message: 'success', data: {taskId: '...', status: 'waiting'}}
      // 或者直接返回 {id: '...', taskId: '...', task_id: '...', generationId: '...'}
      let taskId: string | undefined;

      if (createData.data) {
        // 数据在 data 字段内（注意：Pollo返回的是驼峰命名 taskId，不是下划线 task_id）
        taskId = createData.data.taskId || createData.data.id || createData.data.task_id || createData.data.generationId;
      } else {
        // 数据在顶层
        taskId = createData.taskId || createData.id || createData.task_id || createData.generationId;
      }

      if (!taskId) {
        console.error('Pollo未返回taskId:', createData);
        return null;
      }

      console.log(`[Pollo] 视频任务已提交: ${taskId}`);

      // 第二步：轮询任务状态
      let maxRetries = 120; // 最多等待10分钟
      let retryCount = 0;

      while (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 5000));

        const statusResponse = await fetch(`${this.baseURL}/generation/${taskId}`, {
          method: 'GET',
          headers: {
            'x-api-key': this.apiKey
          }
        });

        if (statusResponse.ok) {
          const statusData = await statusResponse.json();

          if (statusData.status === 'completed' && statusData.video_url) {
            return statusData.video_url;
          }

          if (statusData.status === 'succeeded' && statusData.output && statusData.output.video_url) {
            return statusData.output.video_url;
          }

          if (statusData.status === 'failed' || statusData.status === 'error') {
            console.error('Pollo视频生成失败:', statusData.error || statusData.message);
            return null;
          }

          // 状态为 processing/pending/queued，继续等待
        }

        retryCount++;
      }

      console.error('Pollo视频生成超时');
      return null;
    } catch (error) {
      console.error('Pollo视频生成异常:', error);
      return null;
    }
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
