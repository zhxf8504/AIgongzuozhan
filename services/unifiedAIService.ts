/**
 * 微影物语AI短剧工作站 - 统一API服务适配器
 * v3.6.1 更新：添加300ms防抖，减少请求频率，避免429错误
 * 整合了:
 * 1. OpenAPI 规范 (gemini-3-pro-image-preview)
 * 2. 自动 Base64 提取与转换
 * 3. 运行环境自适应 (开发模式支持)
 * 4. 多种响应格式兼容
 * 5. 防抖机制（图片生成300ms，视频生成300ms）
 */

import { safeLog, safeError } from './errorHandler';
import { aiRouter } from './aiEngineRouter';

export interface ImageGenerationOptions {
  aspectRatio?: '9:16' | '16:9' | '1:1';
  model?: string;
}

export interface VideoGenerationOptions {
  aspectRatio?: '9:16' | '16:9' | '1:1';
  imageUrl?: string;
  model?: string;
}

// v3.6.1 防抖Map（按taskId存储定时器）
const imageDebounceMap = new Map<string, NodeJS.Timeout>();
const videoDebounceMap = new Map<string, NodeJS.Timeout>();

export class UnifiedAIService {
  /**
   * v3.6.1 生成图片 - 添加300ms防抖
   * @param prompt 提示词
   * @param options 生成选项
   * @param taskId 任务ID（用于防抖去重）
   */
  static async generateImage(
    prompt: string,
    options: ImageGenerationOptions = {},
    taskId?: string
  ): Promise<string | null> {
    const model = options.model || 'gemini-3-pro-image-preview';
    // v3.6.1 改进：如果没传taskId，使用时间戳+随机数保证唯一性
    const dedupeKey = taskId || `default_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // 返回一个Promise，延迟300ms后执行
    return new Promise((resolve, reject) => {
      // 清除该taskId之前的定时器（如果用户快速连点，取消前面的请求）
      const existingTimer = imageDebounceMap.get(dedupeKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        safeLog(`[UnifiedAI v3.6.1] 取消前一个图片生成请求: ${dedupeKey}`);
      }

      // 设置300ms防抖
      const timer = setTimeout(async () => {
        try {
          safeLog(`[UnifiedAI v3.6.1] 生成图片 (${model}): ${prompt.substring(0, 50)}...`);

          const result = await aiRouter.generateImage(model as any, {
            prompt,
            aspectRatio: options.aspectRatio || '16:9',
            numberOfImages: 1
          });

          if (result) {
            safeLog('[UnifiedAI v3.6.1] 图片生成成功');
            resolve(result);
          } else {
            safeError('[UnifiedAI v3.6.1] 响应成功但未找到图片数据');
            resolve(null);
          }

          // 清理Map
          imageDebounceMap.delete(dedupeKey);
        } catch (error) {
          safeError('[UnifiedAI v3.6.1] 请求失败:', error);
          imageDebounceMap.delete(dedupeKey);
          reject(error);
        }
      }, 300);

      // 保存定时器
      imageDebounceMap.set(dedupeKey, timer);
    });
  }


  /**
   * v3.6.1 视频生成调用 - 添加300ms防抖
   * @param prompt 提示词
   * @param options 生成选项
   * @param taskId 任务ID（用于防抖去重）
   */
  static async generateVideo(
    prompt: string,
    options: VideoGenerationOptions = {},
    taskId?: string
  ): Promise<string | null> {
    const model = options.model || 'veo-3.1-fast-generate-preview';
    // v3.6.1 改进：如果没传taskId，使用时间戳+随机数保证唯一性
    const dedupeKey = taskId || `default_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // 返回一个Promise，延迟300ms后执行
    return new Promise((resolve, reject) => {
      // 清除该taskId之前的定时器（如果用户快速连点，取消前面的请求）
      const existingTimer = videoDebounceMap.get(dedupeKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        safeLog(`[UnifiedAI v3.6.1] 取消前一个视频生成请求: ${dedupeKey}`);
      }

      // 设置300ms防抖
      const timer = setTimeout(async () => {
        try {
          safeLog(`[UnifiedAI v3.6.1] 生成视频 (${model}): ${prompt.substring(0, 50)}...`);

          const result = await aiRouter.generateVideo(model as any, {
            prompt,
            imageUrl: options.imageUrl,
            aspectRatio: options.aspectRatio || '16:9',
            resolution: '1080p',
            duration: 6
          });

          if (result) {
            safeLog('[UnifiedAI v3.6.1] 视频生成成功');
            resolve(result);
          } else {
            safeError('[UnifiedAI v3.6.1] 响应成功但未找到视频数据');
            resolve(null);
          }

          // 清理Map
          videoDebounceMap.delete(dedupeKey);
        } catch (error) {
          safeError('[UnifiedAI v3.6.1] 请求失败:', error);
          videoDebounceMap.delete(dedupeKey);
          reject(error);
        }
      }, 300);

      // 保存定时器
      videoDebounceMap.set(dedupeKey, timer);
    });
  }

}
