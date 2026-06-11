/**
 * KegeAI API 实现
 * 对接 api.kegeai.top
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { resolveProviderRuntimeConfig, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { fetchPost, fetchGet } from '../apiClient';
import { safeLog, safeError } from '../errorHandler';
import { compressBase64Image } from '../../utils/imageCompression';
import { performanceMonitor } from '../monitoring';
import { enqueueKegeaiTask } from '../queue';

export class KegeAIEngine implements AIEngineInterface {
  /**
   * 生成图片
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    return enqueueKegeaiTask({
      type: 'image',
      priority: 'normal',
      metadata: {
        engine: 'kegeai',
        model,
        prompt: params.prompt
      },
      execute: async () => {
        // 生成任务ID用于监控
        const monitoringTaskId = `kegeai_image_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        // 开始性能监控
        performanceMonitor.startTask(monitoringTaskId, 'kegeai', 'image', model, params.prompt.length);

        try {
          // Gemini原生API格式
          if (model.includes('gemini')) {
            return await this.generateImageWithGeminiAPI(params, model, monitoringTaskId);
          }

          // gpt-image-2 走 /edits 端点（后端代理处理 multipart/form-data）
          // 注意：BLEND 节点也走此分支，使用 KegeAI 官方 /v1/images/edits 标准接口
          if (model === 'gpt-image-2') {
            return await this.generateImageWithGPTEdits(params, model, monitoringTaskId);
          }

          const useProxy = true;

          // 压缩参考图（如果有）以减小请求体大小
          let processedReferenceImages: string[] = [];
          if (params.referenceImages && params.referenceImages.length > 0) {
            safeLog(`[KegeAI] 开始压缩 ${params.referenceImages.length} 张参考图...`);
            const { compressBase64Images } = await import('../../utils/imageCompression');
            processedReferenceImages = await compressBase64Images(params.referenceImages, {
              maxWidth: 1024,
              maxHeight: 1024,
              quality: 0.7,
              mimeType: 'image/jpeg'
            });
            safeLog(`[KegeAI] 图片压缩完成`);
          }

          if (useProxy) {
            // 使用后端代理（令牌池）
            console.log('[KegeAI] 🔒 使用后端代理模式（令牌池）');

            const response = await fetch('/api/proxy/kegeai/image', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                model: model,
                prompt: params.prompt,
                numberOfImages: params.numberOfImages || 1,
                aspectRatio: params.aspectRatio || '1:1',
                imageSize: this.mapAspectRatioToSize(params.aspectRatio || '1:1'),
                referenceImages: processedReferenceImages
              })
            });

            if (!response.ok) {
              const errorText = await response.text();
              safeError('[KegeAI] 后端代理错误:', errorText);
              // 识别内容安全审核拦截
              const isImageSafety = errorText.includes('IMAGE_SAFETY') || errorText.includes('image_generation_failed');
              const failMsg = isImageSafety
                ? '图片内容安全审核未通过，请修改提示词后重试（避免使用真实人脸、敏感内容等）'
                : '后端代理错误';
              performanceMonitor.failTask(monitoringTaskId, failMsg, isImageSafety ? 'content_policy' : 'network');
              if (isImageSafety) throw new Error(failMsg);
              return null;
            }

            const data = await response.json();

            // 🔧 Stable Fusion 2.0: 优先处理统一响应格式 { success, image, raw }
            if (data?.success && data?.image) {
              const result = data.image;
              performanceMonitor.completeTask(monitoringTaskId, result.length);
              return result;
            }

            // 兼容旧格式
            if (data.data && data.data[0] && data.data[0].b64_json) {
              const result = `data:image/png;base64,${data.data[0].b64_json}`;
              performanceMonitor.completeTask(monitoringTaskId, result.length);
              return result;
            }

            performanceMonitor.failTask(monitoringTaskId, '响应中未找到图片数据', 'api');
            return null;
          }

          // 回退到直接调用（仅限本地调试）
          console.log('[KegeAI] 🔓 使用直接调用模式（硬编码配置）');

          const config = resolveProviderRuntimeConfig('kegeai');

          const response = await fetchPost(
            `${config.baseURL}/v1/images/generations`,
            config,
            'kegeai',
            {
              model: model,
              prompt: params.prompt,
              n: params.numberOfImages || 1,
              size: this.mapAspectRatioToSize(params.aspectRatio || '1:1'),
              response_format: 'b64_json',
              // 如果有参考图，添加到请求中（已压缩）
              ...(processedReferenceImages.length > 0 && {
                reference_images: processedReferenceImages
              })
            }
          );

          const data = await response.json();

          if (data.data && data.data[0] && data.data[0].b64_json) {
            const result = `data:image/png;base64,${data.data[0].b64_json}`;
            performanceMonitor.completeTask(monitoringTaskId, result.length);
            return result;
          }

          performanceMonitor.failTask(monitoringTaskId, '响应中未找到图片数据', 'api');
          return null;
        } catch (error) {
          safeError('[KegeAI] 图片生成异常:', error);
          performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
          return null;
        }
      }
    });
  }

  /**
   * 使用Gemini原生API生成图片
   */
  private async generateImageWithGeminiAPI(params: ImageGenerationParams, model: string, monitoringTaskId: string): Promise<string | null> {
    try {
      const useProxy = true;

      // 构建Gemini API请求
      const parts: any[] = [
        { text: params.prompt }
      ];

      // 添加参考图（如果有）- 先压缩再发送
      if (params.referenceImages && params.referenceImages.length > 0) {
        safeLog(`[KegeAI] 开始压缩 ${params.referenceImages.length} 张参考图...`);

        for (const img of params.referenceImages) {
          try {
            // 压缩图片：最大 1024x1024，质量 0.8，使用 JPEG 格式
            const compressedImg = await compressBase64Image(img, {
              maxWidth: 1024,
              maxHeight: 1024,
              quality: 0.8,
              mimeType: 'image/jpeg'
            });

            // 处理 base64 图片
            let base64Data = compressedImg;
            if (compressedImg.startsWith('data:image/')) {
              base64Data = compressedImg.split(',')[1];
            }

            parts.push({
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64Data
              }
            });
          } catch (compressionError) {
            safeError('[KegeAI] 图片压缩失败，使用原图:', compressionError);

            // 压缩失败，回退到原图
            let base64Data = img;
            if (img.startsWith('data:image/')) {
              base64Data = img.split(',')[1];
            }
            parts.push({
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64Data
              }
            });
          }
        }

        safeLog(`[KegeAI] 图片压缩完成，共 ${params.referenceImages.length} 张`);
      }

      safeLog(`[KegeAI] 生成图片 (${model}): ${params.prompt.substring(0, 50)}...`);

      if (useProxy) {
        // 使用后端代理（令牌池）
        console.log('[KegeAI Gemini] 🔒 使用后端代理模式（令牌池）');

        const response = await fetch('/api/proxy/kegeai/image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: model,
            prompt: params.prompt,
            aspectRatio: params.aspectRatio || '1:1',
            contents: [{ parts: parts }],
            generationConfig: {
              responseModalities: ['TEXT', 'IMAGE'],
              imageConfig: {
                aspectRatio: params.aspectRatio || '1:1'
              }
            }
          })
        });

        if (!response.ok) {
          const errorText = await response.text();
          safeError('[KegeAI Gemini] 后端代理错误:', errorText);
          // 识别内容安全审核拦截
          const isImageSafety = errorText.includes('IMAGE_SAFETY') || errorText.includes('image_generation_failed');
          const failMsg = isImageSafety
            ? '图片内容安全审核未通过，请修改提示词后重试（避免使用真实人脸、敏感内容等）'
            : '后端代理错误';
          performanceMonitor.failTask(monitoringTaskId, failMsg, isImageSafety ? 'content_policy' : 'network');
          if (isImageSafety) throw new Error(failMsg);
          return null;
        }

        const data = await response.json();

        // 从Gemini响应中提取图片（使用"搜索法"）
        if (data.candidates && data.candidates[0] && data.candidates[0].content) {
          const responseParts = data.candidates[0].content.parts;

          // 搜索法：遍历所有 parts，主动寻找包含图片数据的字段
          for (let i = 0; i < responseParts.length; i++) {
            const part = responseParts[i] as any;

            // 方式1: 标准的 inlineData/inline_data 格式（兼容小驼峰和下划线）
            const inlineData = part.inlineData || part.inline_data;
            if (inlineData && inlineData.data) {
              safeLog(`[KegeAI Gemini] ✓ 找到图片 (inlineData, part[${i}])`);
              const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
              const result = `data:${mimeType};base64,${inlineData.data}`;
              performanceMonitor.completeTask(monitoringTaskId, result.length);
              return result;
            }

            // 方式2: 直接的 data 字段（必须是长字符串且有对应的 mimeType）
            const mimeType = part.mimeType || part.mime_type;
            if (part.data && typeof part.data === 'string' && part.data.length > 100 && mimeType) {
              safeLog(`[KegeAI Gemini] ✓ 找到图片 (data + mimeType, part[${i}])`);
              const result = `data:${mimeType};base64,${part.data}`;
              performanceMonitor.completeTask(monitoringTaskId, result.length);
              return result;
            }
          }

          // 检查顶层的 generatedImage 字段（兼容小驼峰和下划线）
          const candidate = data.candidates[0] as any;
          const generatedImage = candidate.generatedImage || candidate.generated_image;
          if (generatedImage && generatedImage.data) {
            safeLog(`[KegeAI Gemini] ✓ 找到图片 (generatedImage)`);
            const mimeType = generatedImage.mimeType || generatedImage.mime_type || 'image/png';
            const result = `data:${mimeType};base64,${generatedImage.data}`;
            performanceMonitor.completeTask(monitoringTaskId, result.length);
            return result;
          }
        }

        safeError('[KegeAI Gemini] 响应中未找到图片数据');
        performanceMonitor.failTask(monitoringTaskId, '响应中未找到图片数据', 'api');
        return null;
      }

      // 回退到直接调用（仅限本地调试）
      console.log('[KegeAI Gemini] 🔓 使用直接调用模式（硬编码配置）');

      const config = resolveProviderRuntimeConfig('kegeai');

      // 使用 URL query 参数 key（根据 kege图片.md 官方文档）
      const url = `${config.baseURL}/v1beta/models/${model}:generateContent?key=${config.apiKey}`;

      const requestBody = {
        contents: [
          {
            parts: parts
          }
        ],
        generationConfig: {
          responseModalities: ['TEXT', 'IMAGE'],
          imageConfig: {
            aspectRatio: params.aspectRatio || '1:1'
          }
        }
      };

      // 调试：打印请求信息
      console.log('[KegeAI] 请求 URL:', url.replace(/key=[^&]+/, 'key=***REDACTED***'));
      console.log('[KegeAI] 请求 Body:', JSON.stringify(requestBody, null, 2));
      console.log('[KegeAI] 请求 parts 数量:', parts.length);
      console.log('[KegeAI] 提示词长度:', parts[0]?.text?.length || 0);
      if (parts.length > 1) {
        console.log('[KegeAI] 包含参考图数量:', parts.length - 1);
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
          // 不使用 Authorization header，API key 在 URL 参数中
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const error = await response.text();
        safeError('[KegeAI] Gemini API 错误:', error);
        performanceMonitor.failTask(monitoringTaskId, 'Gemini API错误', 'api');
        return null;
      }

      const data = await response.json();

      // 调试：打印完整响应结构
      console.log('[KegeAI] Gemini API 完整响应:', JSON.stringify(data, null, 2));

      // 从Gemini响应中提取图片（使用"搜索法"）
      if (data.candidates && data.candidates[0] && data.candidates[0].content) {
        const responseParts = data.candidates[0].content.parts;
        console.log('[KegeAI] 找到 parts:', responseParts);
        console.log('[KegeAI] parts 数量:', responseParts?.length);

        // 搜索法：遍历所有 parts，主动寻找包含图片数据的字段
        for (let i = 0; i < responseParts.length; i++) {
          const part = responseParts[i] as any; // 使用 any 以支持不同的命名格式
          console.log(`[KegeAI] 检查 part[${i}]:`, Object.keys(part));

          // 方式1: 标准的 inlineData/inline_data 格式（兼容小驼峰和下划线）
          const inlineData = part.inlineData || part.inline_data;
          if (inlineData && inlineData.data) {
            safeLog(`[KegeAI] ✓ 找到图片 (inlineData, part[${i}])`);
            const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
            const result = `data:${mimeType};base64,${inlineData.data}`;
            performanceMonitor.completeTask(monitoringTaskId, result.length);
            return result;
          }

        // 方式2: 直接的 data 字段（必须是长字符串且有对应的 mimeType）
        const mimeType = part.mimeType || part.mime_type;
        if (part.data && typeof part.data === 'string' && part.data.length > 100 && mimeType) {
          safeLog(`[KegeAI] ✓ 找到图片 (data + mimeType, part[${i}])`);
          const result = `data:${mimeType};base64,${part.data}`;
          performanceMonitor.completeTask(monitoringTaskId, result.length);
          return result;
        }
      }

      // 检查顶层的 generatedImage 字段（兼容小驼峰和下划线）
      const candidate = data.candidates[0] as any;
      const generatedImage = candidate.generatedImage || candidate.generated_image;
      if (generatedImage && generatedImage.data) {
        safeLog(`[KegeAI] ✓ 找到图片 (generatedImage)`);
        const mimeType = generatedImage.mimeType || generatedImage.mime_type || 'image/png';
        const result = `data:${mimeType};base64,${generatedImage.data}`;
        performanceMonitor.completeTask(monitoringTaskId, result.length);
        return result;
      }
    }

    safeError('[KegeAI] Gemini 响应中未找到图片数据');
    console.error('[KegeAI] 完整响应结构:', JSON.stringify(data, null, 2));
    performanceMonitor.failTask(monitoringTaskId, 'Gemini响应中未找到图片数据', 'api');
    return null;
    } catch (error) {
      safeError('[KegeAI] Gemini图片生成异常:', error);
      performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
      return null;
    }
  }

  /**
   * 使用 GPT Image 2 的 /edits 端点生成图片（通过后端代理）
   */
  private async generateImageWithGPTEdits(params: ImageGenerationParams, model: string, monitoringTaskId: string): Promise<string | null> {
    try {
      safeLog(`[KegeAI GPT Image 2] 生成图片: ${params.prompt.substring(0, 50)}...`);

      // Plan X: 跳过前端压缩，直接透传给后端
      // 后端 proxy.ts 的 normalizeImageToBuffer 已原生支持 URL/dataURL/Base64 三种格式
      // 前端压缩 PNG→PNG 反而会因 Canvas+Base64 编码开销让文件变大（实测 136%），且对 URL 来说是无意义的下载-上传-下载循环
      const processedReferenceImages: string[] = params.referenceImages || [];
      if (processedReferenceImages.length > 0) {
        safeLog(`[KegeAI GPT Image 2] 透传 ${processedReferenceImages.length} 张参考图（跳过前端压缩，由后端处理）`);
      }

      const response = await fetch('/api/proxy/kegeai/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-image-2',
          prompt: params.prompt,
          numberOfImages: params.numberOfImages || 1,
          aspectRatio: params.aspectRatio || '16:9',
          referenceImages: processedReferenceImages
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        safeError('[KegeAI GPT Image 2] 后端代理错误:', errorText);
        const isImageSafety = errorText.includes('IMAGE_SAFETY') || errorText.includes('image_generation_failed');
        const failMsg = isImageSafety
          ? '图片内容安全审核未通过，请修改提示词后重试'
          : '后端代理错误';
        performanceMonitor.failTask(monitoringTaskId, failMsg, isImageSafety ? 'content_policy' : 'network');
        if (isImageSafety) throw new Error(failMsg);
        return null;
      }

      const data = await response.json();

      // 🔧 Stable Fusion 2.0: 优先处理统一响应格式 { success, image, raw }
      if (data?.success && data?.image) {
        performanceMonitor.completeTask(monitoringTaskId, data.image.length);
        return data.image;
      }

      // OpenAI /edits 响应格式：data[0].b64_json
      if (data.data && data.data[0] && data.data[0].b64_json) {
        const result = `data:image/jpeg;base64,${data.data[0].b64_json}`;
        performanceMonitor.completeTask(monitoringTaskId, result.length);
        return result;
      }

      // 兼容某些情况下返回 URL
      if (data.data && data.data[0] && data.data[0].url) {
        performanceMonitor.completeTask(monitoringTaskId, data.data[0].url.length);
        return data.data[0].url;
      }

      performanceMonitor.failTask(monitoringTaskId, '响应中未找到图片数据', 'api');
      return null;
    } catch (error) {
      safeError('[KegeAI GPT Image 2] 图片生成异常:', error);
      performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
      return null;
    }
  }

  /**
   * BLEND 节点专用：使用 gpt-image-2-all 模型 + /v1/images/generations 端点（JSON）
   * - 不压缩参考图，保持 URL/base64 原样透传给后端代理
   * - 后端代理自动把 base64/dataURL 上传到 COS 拿公网 URL，再调用 KegeAI
   * - 触发条件：model === 'gpt-image-2' && params.scenario === 'blend'
   */
  private async generateImageWithBlend(params: ImageGenerationParams, model: string, monitoringTaskId: string): Promise<string | null> {
    try {
      safeLog(`[KegeAI BLEND] 🟣 启动 gpt-image-2-all 新规范流程: ${params.prompt.substring(0, 50)}...`);

      const referenceImages: string[] = params.referenceImages || [];
      if (referenceImages.length === 0) {
        safeError('[KegeAI BLEND] BLEND 模式至少需要 1 张参考图');
        performanceMonitor.failTask(monitoringTaskId, 'BLEND 模式缺少参考图', 'api');
        return null;
      }
      safeLog(`[KegeAI BLEND] 透传 ${referenceImages.length} 张参考图给后端（不压缩，由后端转换为 COS URL）`);

      const response = await fetch('/api/proxy/kegeai/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'gpt-image-2',
          scenario: 'blend',                              // 后端依据此字段进入 BLEND 分支
          prompt: params.prompt,
          numberOfImages: params.numberOfImages || 1,
          aspectRatio: params.aspectRatio || '1:1',
          referenceImages
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        safeError('[KegeAI BLEND] 后端代理错误:', errorText);
        const isImageSafety = errorText.includes('IMAGE_SAFETY') || errorText.includes('image_generation_failed');
        const failMsg = isImageSafety
          ? '图片内容安全审核未通过，请修改提示词后重试'
          : '后端代理错误';
        performanceMonitor.failTask(monitoringTaskId, failMsg, isImageSafety ? 'content_policy' : 'network');
        if (isImageSafety) throw new Error(failMsg);
        return null;
      }

      const data = await response.json();

      // 统一响应格式：{ success, image, raw }
      if (data?.success && data?.image) {
        performanceMonitor.completeTask(monitoringTaskId, data.image.length);
        safeLog(`[KegeAI BLEND] ✅ 生成成功，结果长度: ${data.image.length}`);
        return data.image;
      }

      // 兼容裸响应 data[0].url
      if (data?.data?.[0]?.url) {
        performanceMonitor.completeTask(monitoringTaskId, data.data[0].url.length);
        return data.data[0].url;
      }

      performanceMonitor.failTask(monitoringTaskId, 'BLEND 响应中未找到图片数据', 'api');
      safeError('[KegeAI BLEND] 响应解析失败:', JSON.stringify(data).substring(0, 300));
      return null;
    } catch (error) {
      safeError('[KegeAI BLEND] 图片生成异常:', error);
      performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
      return null;
    }
  }

  /**
   * Grok Video 3 专用视频生成（不接受 base64 图片，参数格式不同）
   */
  private async generateVideoWithGrok(params: VideoGenerationParams, model: string): Promise<string | null> {
    const monitoringTaskId = `grok_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    performanceMonitor.startTask(monitoringTaskId, 'kegeai', 'video', model, params.prompt.length);

    try {
      safeLog(`[KegeAI Grok] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

      // Grok Video 3 必须使用 HTTPS URL，不接受 base64 图片
      // 如果有图片，需要通过 upload-server 上传获取 URL
      let imageUrl: string | undefined = params.imageUrl;

      // 如果是 base64 图片，拒绝并提示用户
      if (imageUrl && (imageUrl.startsWith('data:image') || imageUrl.startsWith('data:video'))) {
        safeError('[KegeAI Grok] Grok Video 3 不接受 base64 图片，请先上传到服务器获取 HTTPS URL');
        performanceMonitor.failTask(monitoringTaskId, 'Grok Video 3 不接受 base64 图片，请上传到服务器后使用 HTTPS URL', 'api');
        return null;
      }

      // 构建请求体（Grok Video 3 专用格式）
      const requestBody: any = {
        model: model,
        prompt: params.prompt + '  --mode=custom',
        aspect_ratio: params.aspectRatio || '16:9',
        size: params.resolution || '720P'
      };

      // 只有 HTTPS URL 才添加到 images 数组
      if (imageUrl && imageUrl.startsWith('https://')) {
        requestBody.images = [imageUrl];
      }

      safeLog('[KegeAI Grok] 使用后端代理模式');

      // 第一步：创建视频任务
      let taskId: string | null = null;
      const maxSubmitRetries = 3;

      for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
        try {
          safeLog(`[KegeAI Grok] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);
          performanceMonitor.recordSubmitAttempt(monitoringTaskId);

          const createResponse = await fetch('/api/proxy/kegeai/video/create', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(requestBody)
          });

          if (!createResponse.ok) {
            const error = await createResponse.json();
            throw new Error(JSON.stringify(error));
          }

          const createData = await createResponse.json();
          // Grok 返回的 task_id 格式为 "grok:xxx"
          taskId = createData.id || createData.task_id || createData.data?.id || createData.data?.task_id;

          if (taskId) {
            safeLog(`[KegeAI Grok] 视频任务已提交: ${taskId}`);
            performanceMonitor.recordSubmitSuccess(monitoringTaskId);
            break;
          } else {
            throw new Error('未返回 task_id');
          }
        } catch (submitError: any) {
          safeError(`[KegeAI Grok] 提交尝试 ${attempt} 失败:`, submitError.message);
          if (attempt < maxSubmitRetries) {
            await new Promise(resolve => setTimeout(resolve, attempt * 2000));
          } else {
            safeError('[KegeAI Grok] 提交失败，已重试3次');
            performanceMonitor.failTask(monitoringTaskId, '提交失败，已重试3次', 'network');
            return null;
          }
        }
      }

      if (!taskId) {
        safeError('[KegeAI Grok] 未返回task_id');
        performanceMonitor.failTask(monitoringTaskId, '未返回task_id', 'api');
        return null;
      }

      // 第二步：轮询任务状态
      let maxRetries = 240;
      let retryCount = 0;
      let interval = 3000;
      const maxInterval = 15000;

      while (retryCount < maxRetries) {
        if (retryCount > 0) {
          await new Promise(resolve => setTimeout(resolve, interval));
        }

        performanceMonitor.recordPoll(monitoringTaskId);

        const statusResponse = await fetch(`/api/proxy/kegeai/video/query?id=${taskId}`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' }
        });

        if (statusResponse.ok) {
          const statusResult = await statusResponse.json();
          const statusData = statusResult.data ?? statusResult;

          safeLog(`[KegeAI Grok] 任务状态: ${statusData.status}`);

          // 提取 video_url
          const videoUrl = statusData.video_url || statusData.detail?.video_url;

          if ((statusData.status === 'completed' || statusData.status === 'success') && videoUrl) {
            safeLog(`[KegeAI Grok] 视频生成成功: ${videoUrl}`);
            performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
            return videoUrl;
          }

          if (statusData.status === 'failed' || statusData.status === 'error') {
            safeError('[KegeAI Grok] 视频生成失败:', statusData.error || statusData.message);
            performanceMonitor.failTask(monitoringTaskId, statusData.error || statusData.message || '视频生成失败', 'api');
            return null;
          }

          // 动态调整轮询间隔
          if (statusData.status === 'video_generating') {
            interval = Math.min(interval * 1.2, maxInterval);
          } else if (statusData.status === 'processing' || statusData.status === 'pending') {
            interval = Math.min(interval * 1.3, maxInterval);
          } else if (statusData.status === 'queued') {
            interval = Math.min(interval * 1.5, maxInterval);
          }
        }

        retryCount++;
      }

      safeError('[KegeAI Grok] 视频生成超时');
      performanceMonitor.timeoutTask(monitoringTaskId);
      return null;
    } catch (error) {
      safeError('[KegeAI Grok] 视频生成异常:', error);
      performanceMonitor.failTask(monitoringTaskId, String(error), 'unknown');
      return null;
    }
  }

  /**
   * 生成视频
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    return enqueueKegeaiTask({
      type: 'video',
      priority: 'normal',
      metadata: {
        engine: 'kegeai',
        model,
        prompt: params.prompt
      },
      execute: async () => {
        // Grok Video 3 特殊处理：不接受 base64 图片，参数格式不同
        if (model === 'grok-video-3-10s') {
          return await this.generateVideoWithGrok(params, model);
        }

        // 生成任务ID用于监控
        const monitoringTaskId = `kegeai_video_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

        // 开始性能监控
        performanceMonitor.startTask(monitoringTaskId, 'kegeai', 'video', model, params.prompt.length);

        try {
          const config = resolveProviderRuntimeConfig('kegeai');

          safeLog(`[KegeAI] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

          // 检测环境：生产环境使用后端代理，开发环境直接调用
          const useProxy = true;

          if (useProxy) {
            // 使用后端代理
            safeLog('[KegeAI] 使用后端代理模式');

            // 第一步：创建视频生成任务（方案B-P1优先级3：自动重试）
            let createResponse;
            let createData;
            let taskId;
            const maxSubmitRetries = 3; // 最多重试3次

            for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
              try {
                safeLog(`[KegeAI] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);
                performanceMonitor.recordSubmitAttempt(monitoringTaskId);

                createResponse = await fetch('/api/proxy/kegeai/video/create', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    prompt: params.prompt,
                    model: model,
                    images: params.imageUrl ? [params.imageUrl] : [],
                    enhance_prompt: true,
                    enable_upsample: true,
                    aspect_ratio: params.aspectRatio || '9:16'
                  })
                });

                if (!createResponse.ok) {
                  const error = await createResponse.json();
                  throw new Error(JSON.stringify(error));
                }

                createData = await createResponse.json();
                taskId = createData.id || createData.task_id || createData.data?.id || createData.data?.task_id;

                if (taskId) {
                  safeLog(`[KegeAI] 视频任务已提交: ${taskId}`);
                  performanceMonitor.recordSubmitSuccess(monitoringTaskId);
                  break; // 成功，跳出重试循环
                } else {
                  throw new Error('未返回 task_id');
                }
              } catch (submitError: any) {
                safeError(`[KegeAI] 提交尝试 ${attempt} 失败:`, submitError.message);

                if (attempt < maxSubmitRetries) {
                  const delay = attempt * 2000; // 2秒、4秒、6秒
                  safeLog(`[KegeAI] ${delay / 1000}秒后重试...`);
                  await new Promise(resolve => setTimeout(resolve, delay));
                } else {
                  safeError('[KegeAI] 提交失败，已重试3次');
                  performanceMonitor.failTask(monitoringTaskId, '提交失败，已重试3次', 'network');
                  return null;
                }
              }
            }

            if (!taskId) {
              safeError('[KegeAI] 未返回task_id:', createData);
              performanceMonitor.failTask(monitoringTaskId, '未返回task_id', 'api');
              return null;
            }

            // 第二步:轮询任务状态(优化:指数退避策略)
            // KegeAI veo3.1-pro 生成时间约3-5分钟，需要足够的重试次数
            let maxRetries = 240;
            let retryCount = 0;
            let interval = 3000; // 初始3秒（KegeAI生成较慢）
            const maxInterval = 15000; // 最大15秒

            while (retryCount < maxRetries) {
              // 指数退避:首次立即,后续动态调整间隔
              if (retryCount > 0) {
                await new Promise(resolve => setTimeout(resolve, interval));
              }

              performanceMonitor.recordPoll(monitoringTaskId);

              const statusResponse = await fetch(`/api/proxy/kegeai/video/query?id=${taskId}`, {
                method: 'GET',
                headers: {
                  'Content-Type': 'application/json'
                }
              });

              if (statusResponse.ok) {
                const statusResult = await statusResponse.json();
                const statusData = statusResult.data ?? statusResult;

                safeLog(`[KegeAI] 任务状态: ${statusData.status}`);

                // 从顶层或detail中提取video_url（优先使用upsample后的高清版）
                const videoUrl = statusData.upsample_video_url || statusData.video_url ||
                  statusData.detail?.upsample_video_url || statusData.detail?.video_url;

                if (statusData.status === 'completed' && videoUrl) {
                  safeLog(`[KegeAI] 视频生成成功: ${videoUrl}`);
                  performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
                  return videoUrl;
                }

                if (statusData.status === 'success' && videoUrl) {
                  safeLog(`[KegeAI] 视频生成成功: ${videoUrl}`);
                  performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
                  return videoUrl;
                }

                if (statusData.status === 'failed' || statusData.status === 'error') {
                  safeError('[KegeAI] 视频生成失败:', statusData.error || statusData.message);
                  performanceMonitor.failTask(monitoringTaskId, statusData.error || statusData.message || '视频生成失败', 'api');
                  return null;
                }

                // 动态调整轮询间隔
                // video_generating: KegeAI实际生成中，需要耐心等待
                if (statusData.status === 'video_generating') {
                  interval = Math.min(interval * 1.2, maxInterval); // 生成中，间隔增长20%
                } else if (statusData.status === 'processing' || statusData.status === 'pending') {
                  interval = Math.min(interval * 1.3, maxInterval); // 处理中,间隔增长30%
                } else if (statusData.status === 'queued') {
                  interval = Math.min(interval * 1.5, maxInterval); // 排队中,间隔增长50%
                }
              }

              retryCount++;
            }

            safeError('[KegeAI] 视频生成超时');
            performanceMonitor.timeoutTask(monitoringTaskId);
            return null;
          }

          // 回退到直接调用（仅限本地调试）
          safeLog('[KegeAI] 使用直接调用模式');

          // 第一步：创建视频生成任务（方案B-P1优先级3：自动重试）
          let createResponse;
          let createData;
          let taskId;
          const maxSubmitRetries = 3; // 最多重试3次

          for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
            try {
              safeLog(`[KegeAI] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);
              performanceMonitor.recordSubmitAttempt(monitoringTaskId);

              createResponse = await fetchPost(
                `${config.baseURL}/v1/video/create`,
                config,
                'kegeai',
                {
                  prompt: params.prompt,
                  model: model,
                  images: params.imageUrl ? [params.imageUrl] : [],
                  enhance_prompt: true,
                  enable_upsample: true,
                  aspect_ratio: params.aspectRatio || '9:16'
                },
                { 'Accept': 'application/json' }
              );

              createData = await createResponse.json();
              taskId = createData.id || createData.task_id;

              if (taskId) {
                safeLog(`[KegeAI] 视频任务已提交: ${taskId}`);
                performanceMonitor.recordSubmitSuccess(monitoringTaskId);
                break; // 成功，跳出重试循环
              } else {
                throw new Error('未返回 task_id');
              }
            } catch (submitError: any) {
              safeError(`[KegeAI] 提交尝试 ${attempt} 失败:`, submitError.message);

              if (attempt < maxSubmitRetries) {
                const delay = attempt * 2000; // 2秒、4秒、6秒
                safeLog(`[KegeAI] ${delay / 1000}秒后重试...`);
                await new Promise(resolve => setTimeout(resolve, delay));
              } else {
                safeError('[KegeAI] 提交失败，已重试3次');
                performanceMonitor.failTask(monitoringTaskId, '提交失败，已重试3次', 'network');
                return null;
              }
            }
          }

          if (!taskId) {
            safeError('[KegeAI] 未返回task_id:', JSON.stringify(createData));
            performanceMonitor.failTask(monitoringTaskId, '未返回task_id', 'api');
            return null;
          }

          // 第二步:轮询任务状态(优化:指数退避策略)
          // KegeAI veo3.1-pro 生成时间约3-5分钟，需要足够的重试次数
          let maxRetries = 240;
          let retryCount = 0;
          let interval = 3000; // 初始3秒（KegeAI生成较慢）
          const maxInterval = 15000; // 最大15秒

          while (retryCount < maxRetries) {
            // 指数退避:首次立即,后续动态调整间隔
            if (retryCount > 0) {
              await new Promise(resolve => setTimeout(resolve, interval));
            }

            performanceMonitor.recordPoll(monitoringTaskId);

            const statusResponse = await fetchGet(
              `${config.baseURL}/v1/video/query?id=${taskId}`,
              config,
              'kegeai'
            );

            if (statusResponse.ok) {
              const statusResult = await statusResponse.json();
              const statusData = statusResult.data ?? statusResult;

              safeLog(`[KegeAI] 任务状态: ${statusData.status}`);

              // 从顶层或detail中提取video_url（优先使用upsample后的高清版）
              const videoUrl = statusData.upsample_video_url || statusData.video_url ||
                statusData.detail?.upsample_video_url || statusData.detail?.video_url;

              if (statusData.status === 'completed' && videoUrl) {
                safeLog(`[KegeAI] 视频生成成功: ${videoUrl}`);
                performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
                return videoUrl;
              }

              if (statusData.status === 'success' && videoUrl) {
                safeLog(`[KegeAI] 视频生成成功: ${videoUrl}`);
                performanceMonitor.completeTask(monitoringTaskId, videoUrl.length);
                return videoUrl;
              }

              if (statusData.status === 'failed' || statusData.status === 'error') {
                safeError('[KegeAI] 视频生成失败:', statusData.error || statusData.message);
                performanceMonitor.failTask(monitoringTaskId, statusData.error || statusData.message || '视频生成失败', 'api');
                return null;
              }

              // 动态调整轮询间隔
              // video_generating: KegeAI实际生成中，需要耐心等待
              if (statusData.status === 'video_generating') {
                interval = Math.min(interval * 1.2, maxInterval); // 生成中，间隔增长20%
              } else if (statusData.status === 'processing' || statusData.status === 'pending') {
                interval = Math.min(interval * 1.3, maxInterval); // 处理中,间隔增长30%
              } else if (statusData.status === 'queued') {
                interval = Math.min(interval * 1.5, maxInterval); // 排队中,间隔增长50%
              }
            }

            retryCount++;
          }

          safeError('[KegeAI] 视频生成超时');
          performanceMonitor.timeoutTask(monitoringTaskId);
          return null;
        } catch (error) {
          safeError('[KegeAI] 视频生成异常:', error);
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
      const config = resolveProviderRuntimeConfig('kegeai');
      const response = await fetchGet(`${config.baseURL}/models`, config, 'kegeai');
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * 将宽高比映射为KegeAI支持的尺寸
   */
  private mapAspectRatioToSize(aspectRatio: string): string {
    const mapping: Record<string, string> = {
      '1:1': '1024x1024',
      '16:9': '1792x1024',
      '9:16': '1024x1792',
      '4:3': '1536x1152',
      '3:4': '1152x1536',
      '2.35:1': '2048x872'
    };
    return mapping[aspectRatio] || '1024x1024';
  }
}
