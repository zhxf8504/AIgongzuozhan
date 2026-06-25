/**
 * MiniMax API 实现
 * 对接海螺AI平台
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { resolveProviderRuntimeConfig, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { fetchPost, fetchGet } from '../apiClient';
import { safeLog, safeError } from '../errorHandler';

export class MiniMaxEngine implements AIEngineInterface {
  /**
   * 生成图片
   * 注意：MiniMax 主要提供视频生成服务
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    console.warn('[MiniMax] 该引擎主要用于视频生成，不支持图片生成');
    return null;
  }

  /**
   * 生成视频
   * 支持三种模式：
   * 1. 文生视频（无图片）
   * 2. 图生视频（首帧）
   * 3. 首尾帧生成视频（首帧 + 尾帧）
   *
   * API 流程：
   * 1. 提交任务 → task_id
   * 2. 轮询任务状态 → file_id
   * 3. 获取文件下载链接 → video_url
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    try {
      const config = resolveProviderRuntimeConfig('minimax');

      // 调试日志：检查接收到的参数
      console.log('🔍 [MiniMax] 接收到的参数:');
      console.log('  - params.imageUrl:', params.imageUrl ? '有值' : 'undefined');
      console.log('  - params.lastFrameImageUrl:', params.lastFrameImageUrl ? '有值' : 'undefined');
      console.log('  - params.imageUrls:', params.imageUrls ? `数组(${params.imageUrls.length})` : 'undefined');
      console.log('  - model:', model);

      safeLog(`[MiniMax] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

      // 第一步：创建视频生成任务
      const requestBody: any = {
        model: model,
        prompt: params.prompt,
        duration: params.duration || 6,
        resolution: this.mapResolution(params.resolution || '1080P'),
        prompt_optimizer: true // 自动优化提示词
      };

      // 判断生成模式
      if (params.imageUrl && params.lastFrameImageUrl) {
        // 模式3：首尾帧生成视频
        requestBody.first_frame_image = params.imageUrl;
        requestBody.last_frame_image = params.lastFrameImageUrl;
        safeLog('[MiniMax] 使用首尾帧模式');
      } else if (params.imageUrl) {
        // 模式2：图生视频（首帧）
        requestBody.first_frame_image = params.imageUrl;
        safeLog('[MiniMax] 使用首帧模式');
      } else {
        // 模式1：文生视频
        safeLog('[MiniMax] 使用文生视频模式');
      }

      // 修正：端点应该是 /video_generation (有下划线)
      const createResponse = await fetchPost(
        `${config.baseURL}/video_generation`,
        config,
        'minimax',
        requestBody
      );

      const createData = await createResponse.json();
      const taskId = createData.task_id;

      if (!taskId) {
        safeError('[MiniMax] 未返回 task_id:', JSON.stringify(createData));
        return null;
      }

      safeLog(`[MiniMax] 视频任务已提交: ${taskId}`);

      // 第二步：轮询任务状态
      let maxRetries = 120; // 最多等待10分钟
      let retryCount = 0;

      while (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 5000)); // 每5秒查询一次

        const statusResponse = await fetchGet(
          `${config.baseURL}/query/video_generation?task_id=${taskId}`,
          config,
          'minimax'
        );

        if (statusResponse.ok) {
          const statusData = await statusResponse.json();

          safeLog(`[MiniMax] 任务状态: ${statusData.status}`);

          if (statusData.status === 'Success' && statusData.file_id) {
            // 第三步：获取文件下载链接
            const downloadResponse = await fetchGet(
              `${config.baseURL}/files/retrieve?file_id=${statusData.file_id}`,
              config,
              'minimax'
            );

            if (downloadResponse.ok) {
              const downloadData = await downloadResponse.json();
              const videoUrl = downloadData.file?.download_url;

              if (videoUrl) {
                safeLog(`[MiniMax] 视频生成成功: ${videoUrl}`);
                return videoUrl;
              }
            }
          }

          if (statusData.status === 'Fail' || statusData.status === 'Failed') {
            safeError('[MiniMax] 视频生成失败:', statusData.error_message || '未知错误');
            return null;
          }

          // 状态为 Processing/Queued，继续等待
        }

        retryCount++;
      }

      safeError('[MiniMax] 视频生成超时');
      return null;
    } catch (error) {
      safeError('[MiniMax] 视频生成异常:', error);
      return null;
    }
  }

  /**
   * 健康检查
   */
  async healthCheck(): Promise<boolean> {
    try {
      const config = resolveProviderRuntimeConfig('minimax');

      // 使用简单的聊天接口检查健康状态
      const response = await fetchPost(
        `${config.baseURL}/text/chatcompletion`,
        config,
        'minimax',
        {
          model: 'abab6.5-chat',
          messages: [{ role: 'user', content: 'ping' }]
        }
      );

      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * 映射分辨率参数
   * MiniMax 支持: 540P, 720P, 1080P
   */
  private mapResolution(resolution: string): string {
    const mapping: Record<string, string> = {
      '540p': '540P',
      '540P': '540P',
      '720p': '720P',
      '720P': '720P',
      '1080p': '1080P',
      '1080P': '1080P'
    };

    return mapping[resolution] || '1080P';
  }
}
