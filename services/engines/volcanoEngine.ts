/**
 * Volcano API 实现
 * 对接火山引擎 (字节跳动)
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { resolveProviderRuntimeConfig, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { fetchPost, fetchGet } from '../apiClient';
import { safeLog, safeError } from '../errorHandler';
import { performanceMonitor } from '../monitoring';
import { enqueueVolcanoTask } from '../queue';

export class VolcanoEngine implements AIEngineInterface {
  /**
   * 生成图片
   * 正确的 API 规格（根据 API配置.md）：
   * - 端点：/api/v3/images/generations
   * - 参数：image (数组), sequential_image_generation, response_format: 'url', size, watermark
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    return enqueueVolcanoTask({
      type: 'image',
      priority: 'normal',
      metadata: {
        engine: 'volcano',
        model,
        prompt: params.prompt
      },
      execute: async () => {
        try {
      const useProxy = true;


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
            safeLog(`[Volcano] 处理 ${params.referenceImages.length} 张参考图...`);

            // 🔧 方案B修复：Volcano API 只接受 URL 格式，自动将 Base64 转换为 URL
            const imageUrls: string[] = [];

            for (let i = 0; i < params.referenceImages.length; i++) {
              const img = params.referenceImages[i];

              // 检测是否是 Base64 格式
              if (img.startsWith('data:')) {
                safeLog(`[Volcano] 图片${i + 1}是Base64格式，开始上传转换为URL...`);

                try {
                  // 🔧 重要：Volcano API 下载图片有超时限制，需要进一步压缩
                  safeLog(`[Volcano] 图片${i + 1} 压缩中（目标：<100KB）...`);
                  const { compressBase64Image } = await import('../../utils/imageCompression');

                  // 压缩到更小尺寸（256x256, 质量0.4）以确保 Volcano 能快速下载（避免超时）
                  const compressedImg = await compressBase64Image(img, {
                    maxWidth: 256,
                    maxHeight: 256,
                    quality: 0.4,
                    mimeType: 'image/jpeg'
                  });

                  const compressedSize = Math.round(compressedImg.length * 0.75 / 1024);
                  safeLog(`[Volcano] 图片${i + 1} 压缩完成: ${compressedSize}KB`);

                  // 导入上传函数
                  const { uploadImage } = await import('../geminiService');

                  // 上传压缩后的图片获取 URL
                  const uploadedUrl = await uploadImage(compressedImg, (progress) => {
                    console.log(`[Volcano] 图片${i + 1}上传进度: ${progress}%`);
                  });

                  if (uploadedUrl) {
                    safeLog(`[Volcano] 图片${i + 1}上传成功: ${uploadedUrl}`);
                    imageUrls.push(uploadedUrl);
                  } else {
                    safeError(`[Volcano] 图片${i + 1}上传失败，跳过此图片`);
                  }
                } catch (uploadError) {
                  safeError(`[Volcano] 图片${i + 1}上传异常:`, uploadError);
                }
              } else {
                // 已经是 URL 格式，直接使用
                safeLog(`[Volcano] 图片${i + 1}已是URL格式，直接使用`);
                imageUrls.push(img);
              }
            }

            if (imageUrls.length === 0) {
              safeError('[Volcano] 没有可用的图片URL，无法生成');
              return null;
            }

            safeLog(`[Volcano] 最终使用 ${imageUrls.length} 张图片URL`);
            requestBody.image = imageUrls.length === 1 ? imageUrls[0] : imageUrls;

            // 有参考图时禁用序列生成（单图或多图均适用）
            requestBody.sequential_image_generation = 'disabled';
          }

          safeLog(`[Volcano] 生成图片 (${model}): ${params.prompt.substring(0, 50)}...`);

      if (useProxy) {
        // 使用后端代理（令牌池）
        console.log('[Volcano] 🔒 使用后端代理模式（令牌池）');

        const response = await fetch('/api/proxy/volcano/image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
          const error = await response.json();
          safeError('[Volcano] 后端代理错误:', error);
          return null;
        }

        const data = await response.json();

        console.log('[Volcano] 🔍 后端返回的完整响应:', JSON.stringify(data, null, 2));

        // 解析响应（兼容后端包装格式）
        // 后端返回: { success: true, data: { data: [{ url: '...' }] } }
        let imageUrl = null;

        // 情况1: 后端包装格式 { success: true, data: { data: [...] } }
        if (data.success && data.data && data.data.data && data.data.data.length > 0 && data.data.data[0].url) {
          imageUrl = data.data.data[0].url;
          console.log('[Volcano] ✅ 找到图片URL (包装格式):', imageUrl);
        }
        // 情况2: Volcano 原始格式 { data: [{ url: '...' }] }
        else if (data.data && Array.isArray(data.data) && data.data.length > 0 && data.data[0].url) {
          imageUrl = data.data[0].url;
          console.log('[Volcano] ✅ 找到图片URL (原始格式):', imageUrl);
        }

        if (imageUrl) {
          safeLog(`[Volcano] 图片生成成功: ${imageUrl}`);
          return imageUrl;
        }

        safeError('[Volcano] 响应中未找到图片URL，完整响应:', JSON.stringify(data));
        return null;
      }

      // 回退到直接调用（仅限本地调试）
      console.log('[Volcano] 🔓 使用直接调用模式（硬编码配置）');

      const config = resolveProviderRuntimeConfig('volcano');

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
    });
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
    // 生成任务ID用于监控
    const monitoringTaskId = `volcano_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    // 开始性能监控
    performanceMonitor.startTask(monitoringTaskId, 'volcano', 'video', model, params.prompt.length);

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
      const PROXY_URL = '/api/proxy/volcano/video'; // 使用相对路径，自动适配环境

      console.log('🔍 [Volcano] 使用代理地址:', PROXY_URL);
      safeLog('[Volcano] 提交异步任务...');

      // 获取 token 用于认证
      const token = localStorage.getItem('dazzling_star_token');
      if (!token) {
        throw new Error('未登录，请先登录');
      }

      // 提交任务（方案B-P1优先级3：自动重试）
      let response;
      let result;
      let taskId: string | undefined;
      let videoUrl: string | undefined;
      const maxSubmitRetries = 3; // 最多重试3次

      for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
        try {
          safeLog(`[Volcano] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);

          // 记录提交尝试
          performanceMonitor.recordSubmitAttempt(monitoringTaskId);

          response = await fetch(PROXY_URL, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(requestBody)
          });

          if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || `HTTP ${response.status}`);
          }

          result = await response.json();

          // 兼容多种返回格式：优先检查 data 对象，并支持驼峰和下划线命名
          if (result.data) {
            // 数据在 data 字段内
            taskId = result.data.taskId || result.data.task_id || result.data.id;
            videoUrl = result.data.videoUrl || result.data.video_url || result.data.resultUrl || result.data.result_url;
          } else {
            // 数据在顶层
            taskId = result.taskId || result.task_id || result.id;
            videoUrl = result.videoUrl || result.video_url || result.resultUrl || result.result_url;
          }

          // 🎯 优化：如果首次请求就返回了视频URL（同步模式），直接返回
          if (result.success && videoUrl) {
            console.log(`[Volcano] 视频同步生成成功: ${videoUrl}`);
            performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
            return videoUrl;
          }

          if (result.success && taskId) {
            console.log(`[Volcano] 任务已提交: ${taskId}`);
            safeLog(`[Volcano] 任务ID: ${taskId}，开始轮询状态...`);

            // 记录提交成功
            performanceMonitor.recordSubmitSuccess(monitoringTaskId);

            break; // 成功，跳出重试循环
          } else {
            throw new Error('未返回 taskId');
          }
        } catch (submitError: any) {
          safeError(`[Volcano] 提交尝试 ${attempt} 失败:`, submitError.message);

          if (attempt < maxSubmitRetries) {
            const delay = attempt * 2000; // 2秒、4秒、6秒
            safeLog(`[Volcano] ${delay / 1000}秒后重试...`);
            await this.sleep(delay);
          } else {
            safeError('[Volcano] 提交失败，已重试3次');
            performanceMonitor.failTask(monitoringTaskId, '提交失败：已重试3次', 'network');
            return null;
          }
        }
      }

      if (!result.success || !taskId) {
        safeError('[Volcano] 未返回taskId:', result);
        performanceMonitor.failTask(monitoringTaskId, '未返回taskId', 'api');
        throw new Error('服务器未返回任务ID');
      }

      // 轮询任务状态（每5秒查询一次，最多查询60次=5分钟）
      return await this.pollTaskStatus(taskId, token, monitoringTaskId);

    } catch (error) {
      safeError('[Volcano] 视频生成异常:', error);
      performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
      return null;
    }
  }

  /**
   * 轮询任务状态(优化:指数退避策略)
   */
  private async pollTaskStatus(taskId: string, token: string, monitoringTaskId: string, maxAttempts: number = 120): Promise<string | null> {
    const TASK_URL = `/api/proxy/task/${taskId}`; // 使用相对路径，自动适配环境

    let interval = 1000; // 初始1秒
    const maxInterval = 8000; // 最大8秒

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        // 指数退避:首次立即,后续动态调整间隔
        if (attempt > 1) {
          await this.sleep(interval);
        }

        console.log(`[Volcano] 查询任务状态 (${attempt}/${maxAttempts})...`);

        // 记录轮询
        performanceMonitor.recordPoll(monitoringTaskId);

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
          performanceMonitor.completeTask(monitoringTaskId, result.resultUrl.length);
          return result.resultUrl;
        }

        if (result.status === 'failed') {
          safeError(`[Volcano] 视频生成失败:`, result.errorMessage);
          performanceMonitor.failTask(monitoringTaskId, result.errorMessage || '任务失败', 'api');
          return null;
        }

        // status === 'processing',动态调整轮询间隔
        if (result.status === 'processing') {
          interval = Math.min(interval * 1.3, maxInterval); // 处理中,间隔增长30%
          console.log(`[Volcano] 任务处理中... (${attempt}/${maxAttempts})`);
        }

      } catch (error) {
        console.error(`[Volcano] 查询任务异常:`, error);
        // 继续重试
      }
    }

    // 超过最大尝试次数
    safeError('[Volcano] 任务超时，未能在10分钟内完成');
    performanceMonitor.timeoutTask(monitoringTaskId);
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
   * 使用具体像素尺寸（WxH），确保宽高比被正确传递给 API
   * 参考：https://ark.cn-beijing.volces.com/api/v3/images/generations
   */
  private mapAspectRatioToSize(aspectRatio: string): string {
    // Volcano Seedream 5.0 要求图片至少 3,686,400 像素
    // 各比例取满足最低像素要求的最小合理尺寸
    const mapping: Record<string, string> = {
      '1:1':    '1920x1920',   // 方形     3,686,400px ✓
      '16:9':   '2560x1440',   // 横屏     3,686,400px ✓
      '9:16':   '1440x2560',   // 竖屏     3,686,400px ✓
      '4:3':    '2304x1728',   // 横屏传统 3,981,312px ✓
      '3:4':    '1728x2304',   // 竖屏传统 3,981,312px ✓
      '2.35:1': '3008x1280'    // 宽屏电影 3,850,240px ✓
    };

    return mapping[aspectRatio] || '1920x1920';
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
