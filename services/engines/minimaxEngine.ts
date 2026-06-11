/**
 * MiniMax API 实现
 * 对接海螺AI平台
 *
 * 架构：前端 → 后端代理 → MiniMax API
 * - 前端调用 /api/proxy/minimax/video
 * - 后端使用令牌池管理 API Keys
 * - 后端处理任务提交、轮询、下载
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { safeLog, safeError } from '../errorHandler';
import { performanceMonitor } from '../monitoring';
import { enqueueMiniMaxTask } from '../queue';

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
   * - 通过后端代理调用 MiniMax API（使用令牌池）
   * - 后端自动处理任务提交、轮询、文件下载
   * - 前端只需调用 /api/proxy/minimax/video
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    return enqueueMiniMaxTask({
      type: 'video',
      priority: 'normal',
      metadata: {
        engine: 'minimax',
        model,
        prompt: params.prompt
      },
      execute: async () => {
        // 生成任务ID用于监控
        const monitoringTaskId = `minimax_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        // 开始性能监控
        performanceMonitor.startTask(monitoringTaskId, 'minimax', 'video', model, params.prompt.length);

        try {
          // 调试日志：检查接收到的参数
          console.log('🔍 [MiniMax] 接收到的参数:');
          console.log('  - params.imageUrl:', params.imageUrl ? '有值' : 'undefined');
          console.log('  - params.lastFrameImageUrl:', params.lastFrameImageUrl ? '有值' : 'undefined');
          console.log('  - model:', model);

          safeLog(`[MiniMax] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

          // 构建请求体
          // 1080P 分辨率只支持 6s，768P/720P 支持 6s 或 10s
          const resolvedResolution = this.mapResolution(params.resolution || '1080P');
          const resolvedDuration = resolvedResolution === '1080P' ? 6 : (params.duration || 6);

          const requestBody: any = {
            model: model,
            prompt: params.prompt,
            duration: resolvedDuration,
            resolution: resolvedResolution,
            prompt_optimizer: true // 自动优化提示词
          };

          // 判断生成模式（严格验证 URL 非空，空字符串 "" 不应通过）
          const firstFrame = params.imageUrl?.trim();
          const lastFrame = params.lastFrameImageUrl?.trim();

          if (firstFrame && lastFrame) {
            // 模式3：首尾帧生成视频
            requestBody.first_frame_image = firstFrame;
            requestBody.last_frame_image = lastFrame;
            safeLog('[MiniMax] 使用首尾帧模式');
          } else if (firstFrame) {
            // 模式2：图生视频（首帧）
            requestBody.first_frame_image = firstFrame;
            safeLog('[MiniMax] 使用首帧模式');
          } else {
            // 模式1：文生视频
            safeLog('[MiniMax] 使用文生视频模式');
          }

          // 🔒 使用后端代理（令牌池）
          const PROXY_URL = import.meta.env.DEV
            ? 'http://localhost:3003/api/proxy/minimax/video'  // 开发环境
            : '/api/proxy/minimax/video'; // 生产环境：相对路径

          console.log('🔍 [MiniMax] 使用后端代理:', PROXY_URL);
          safeLog('[MiniMax] 提交视频生成任务...');

          // 提交任务（后端会自动处理轮询和下载）
          performanceMonitor.recordSubmitAttempt(monitoringTaskId);

          const response = await fetch(PROXY_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
          });

          if (!response.ok) {
            const errorData = await response.json();
            console.error('❌ [MiniMax] 后端代理错误:', errorData);
            safeError('[MiniMax] 后端代理错误:', errorData.message || '未知错误');
            performanceMonitor.failTask(monitoringTaskId, errorData.message || '后端代理错误', 'api');
            return null;
          }

          const result = await response.json();
          console.log('📦 [MiniMax] 后端响应:', result);

          if (result.success && result.data && result.data.video_url) {
            const videoUrl = result.data.video_url;
            safeLog(`[MiniMax] 视频生成成功: ${videoUrl}`);
            performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
            return videoUrl;
          } else {
            safeError('[MiniMax] 未返回视频URL:', result);
            performanceMonitor.failTask(monitoringTaskId, '未返回视频URL', 'api');
            return null;
          }
        } catch (error) {
          safeError('[MiniMax] 视频生成异常:', error);
          performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
          return null;
        }
      }
    });
  }

  /**
   * 健康检查
   * 现在使用后端代理，前端无需直接检查 MiniMax API
   */
  async healthCheck(): Promise<boolean> {
    try {
      // 检查后端代理是否可用
      const PROXY_URL = import.meta.env.DEV
        ? 'http://localhost:3003/api/upload/health'
        : '/api/upload/health';

      const response = await fetch(PROXY_URL);
      const data = await response.json();

      return response.ok && data.status === 'ok';
    } catch {
      return false;
    }
  }

  /**
   * 映射分辨率参数
   * MiniMax-Hailuo-02（首尾帧模式）仅支持 768P 和 1080P
   * 540P 和 720P 不支持，会自动升级到 768P
   */
  private mapResolution(resolution: string): string {
    const mapping: Record<string, string> = {
      '540p': '768P',
      '540P': '768P',
      '720p': '768P',
      '720P': '768P',
      '768p': '768P',
      '768P': '768P',
      '1080p': '1080P',
      '1080P': '1080P'
    };

    return mapping[resolution] || '1080P';
  }
}
