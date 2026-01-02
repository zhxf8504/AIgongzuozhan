/**
 * Volcano API 实现
 * 对接火山引擎 (字节跳动)
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { resolveProviderRuntimeConfig, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { fetchPost, fetchGet } from '../apiClient';
import { safeLog, safeError } from '../errorHandler';

export class VolcanoEngine implements AIEngineInterface {
  /**
   * 生成图片
   * 正确的 API 规格（根据 API配置.md）：
   * - 端点：/api/v3/images/generations
   * - 参数：image (数组), sequential_image_generation, response_format: 'url', size, watermark
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    try {
      const config = resolveProviderRuntimeConfig('volcano');

      // 构建请求体
      const requestBody: any = {
        model: model,
        prompt: params.prompt,
        size: this.mapAspectRatioToSize(params.aspectRatio || '1:1'),
        response_format: 'url', // 返回URL而不是base64
        stream: false,
        watermark: false // 去除水印
      };

      // 处理参考图（支持多图融合或图生图）
      if (params.referenceImages && params.referenceImages.length > 0) {
        requestBody.image = params.referenceImages;

        // 多图生成单图时禁用序列生成
        if (params.referenceImages.length > 1) {
          requestBody.sequential_image_generation = 'disabled';
        }
      }

      safeLog(`[Volcano] 生成图片 (${model}): ${params.prompt.substring(0, 50)}...`);

      // 调用 API
      const response = await fetchPost(
        `${config.baseURL}/images/generations`,
        config,
        'volcano',
        requestBody
      );

      const data = await response.json();

      // 解析响应
      // 火山引擎返回格式: { data: [{ url: 'https://...' }] }
      if (data.data && data.data.length > 0 && data.data[0].url) {
        safeLog(`[Volcano] 图片生成成功: ${data.data[0].url}`);
        return data.data[0].url;
      }

      safeError('[Volcano] 响应中未找到图片URL:', JSON.stringify(data));
      return null;
    } catch (error) {
      safeError('[Volcano] 图片生成失败:', error);
      return null;
    }
  }

  /**
   * 生成视频 - 异步模式
   * 支持三种模式：
   * 1. 文生视频（无图片）
   * 2. 图生视频（首帧）
   * 3. 首尾帧生成视频（首帧 + 尾帧）
   *
   * 火山AI API格式（通过后端代理 - 异步任务）：
   * - 端点：/api/proxy/volcano/video
   * - 返回：taskId
   * - 轮询：GET /api/proxy/task/:taskId
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    try {
      // 调试日志：检查接收到的参数
      console.log('🔍 [Volcano] 接收到的参数:');
      console.log('  - params.imageUrl:', params.imageUrl ? '有值' : 'undefined');
      console.log('  - params.lastFrameImageUrl:', params.lastFrameImageUrl ? '有值' : 'undefined');
      console.log('  - model:', model);

      safeLog(`[Volcano] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

      // 构建 content 数组（火山AI格式）
      const content: any[] = [
        {
          type: 'text',
          text: params.prompt
        }
      ];

      // 判断生成模式并添加图片
      if (params.imageUrl && params.lastFrameImageUrl) {
        // 模式3：首尾帧生成视频
        content.push(
          {
            type: 'image_url',
            image_url: { url: params.imageUrl },
            role: 'first_frame'
          },
          {
            type: 'image_url',
            image_url: { url: params.lastFrameImageUrl },
            role: 'last_frame'
          }
        );
        safeLog('[Volcano] 使用首尾帧模式');
      } else if (params.imageUrl) {
        // 模式2：图生视频（首帧）
        content.push({
          type: 'image_url',
          image_url: { url: params.imageUrl }
        });
        safeLog('[Volcano] 使用首帧模式');
      } else {
        // 模式1：文生视频（只有文本，不添加图片）
        safeLog('[Volcano] 使用文生视频模式');
      }

      // 构建请求体
      const requestBody = {
        model: model,
        content: content,
        generate_audio: true
      };

      console.log('🔍 [Volcano] 请求体:', JSON.stringify(requestBody, null, 2));

      // 通过后端代理调用火山引擎 API（异步模式）
      const PROXY_URL = import.meta.env.DEV
        ? 'http://localhost:3001/api/proxy/volcano/video'  // 开发环境
        : '/api/proxy/volcano/video'; // 生产环境：相对路径

      console.log('🔍 [Volcano] 使用代理地址:', PROXY_URL);
      safeLog('[Volcano] 提交异步任务...');

      // 获取 token 用于认证
      const token = localStorage.getItem('dazzling_star_token');
      if (!token) {
        throw new Error('未登录，请先登录');
      }

      // 提交任务
      const response = await fetch(PROXY_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorData = await response.json();
        safeError('[Volcano] 提交任务失败:', errorData);
        throw new Error(errorData.error || '提交任务失败');
      }

      const result = await response.json();

      if (!result.success || !result.taskId) {
        safeError('[Volcano] 未返回taskId:', result);
        throw new Error('服务器未返回任务ID');
      }

      const taskId = result.taskId;
      console.log(`[Volcano] 任务已提交: ${taskId}`);
      safeLog(`[Volcano] 任务ID: ${taskId}，开始轮询状态...`);

      // 轮询任务状态（每5秒查询一次，最多查询60次=5分钟）
      return await this.pollTaskStatus(taskId, token);

    } catch (error) {
      safeError('[Volcano] 视频生成异常:', error);
      return null;
    }
  }

  /**
   * 轮询任务状态
   */
  private async pollTaskStatus(taskId: string, token: string, maxAttempts: number = 60): Promise<string | null> {
    const TASK_URL = import.meta.env.DEV
      ? `http://localhost:3001/api/proxy/task/${taskId}`
      : `/api/proxy/task/${taskId}`;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        // 等待5秒再查询
        await this.sleep(5000);

        console.log(`[Volcano] 查询任务状态 (${attempt}/${maxAttempts})...`);

        const response = await fetch(TASK_URL, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });

        if (!response.ok) {
          console.error(`[Volcano] 查询任务失败: HTTP ${response.status}`);
          continue; // 继续重试
        }

        const result = await response.json();

        if (result.status === 'completed' && result.resultUrl) {
          safeLog(`[Volcano] 视频生成成功: ${result.resultUrl}`);
          return result.resultUrl;
        }

        if (result.status === 'failed') {
          safeError(`[Volcano] 视频生成失败:`, result.errorMessage);
          return null;
        }

        // status === 'processing'，继续轮询
        console.log(`[Volcano] 任务处理中... (${attempt}/${maxAttempts})`);

      } catch (error) {
        console.error(`[Volcano] 查询任务异常:`, error);
        // 继续重试
      }
    }

    // 超过最大尝试次数
    safeError('[Volcano] 任务超时，未能在5分钟内完成');
    return null;
  }

  /**
   * 延迟函数
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 健康检查
   */
  async healthCheck(): Promise<boolean> {
    try {
      const config = resolveProviderRuntimeConfig('volcano');
      const response = await fetchGet(`${config.baseURL}/models`, config, 'volcano');
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * 映射宽高比到火山引擎的 size 参数
   * 支持: 1K, 2K, 4K
   */
  private mapAspectRatioToSize(aspectRatio: string): string {
    // 根据宽高比推荐合适的尺寸
    // 火山引擎默认使用 2K
    const mapping: Record<string, string> = {
      '1:1': '2K',
      '16:9': '2K',
      '9:16': '2K',
      '4:3': '2K',
      '3:4': '2K',
      '2.35:1': '2K'
    };

    return mapping[aspectRatio] || '2K';
  }

  /**
   * 从宽高比获取宽度（用于视频生成）
   * 注意：这是旧API格式，可能需要根据实际文档调整
   */
  private getWidthFromAspectRatio(aspectRatio: string): number {
    const mapping: Record<string, number> = {
      '1:1': 1024,
      '16:9': 1280,
      '9:16': 720,
      '4:3': 1024,
      '3:4': 768,
      '2.35:1': 1280
    };
    return mapping[aspectRatio] || 1024;
  }

  /**
   * 从宽高比获取高度（用于视频生成）
   * 注意：这是旧API格式，可能需要根据实际文档调整
   */
  private getHeightFromAspectRatio(aspectRatio: string): number {
    const mapping: Record<string, number> = {
      '1:1': 1024,
      '16:9': 720,
      '9:16': 1280,
      '4:3': 768,
      '3:4': 1024,
      '2.35:1': 545
    };
    return mapping[aspectRatio] || 1024;
  }
}
