/**
 * KegeAI API 实现
 * 对接 api.kegeai.top
 */

import { AIEngineInterface } from '../aiEngineInterface';
import { resolveProviderRuntimeConfig, ImageGenerationParams, VideoGenerationParams } from '../apiConfig';
import { fetchPost, fetchGet } from '../apiClient';
import { safeLog, safeError } from '../errorHandler';
import { compressBase64Image } from '../../utils/imageCompression';

export class KegeAIEngine implements AIEngineInterface {
  /**
   * 生成图片
   */
  async generateImage(params: ImageGenerationParams, model: string): Promise<string | null> {
    try {
      // Gemini原生API格式
      if (model.includes('gemini')) {
        return await this.generateImageWithGeminiAPI(params, model);
      }

      // 其他模型(gpt-image-2等)走后端代理，由后端令牌池转发
      // 🔒 不再前端直连第三方，避免空 key/缓存失效导致 401
      safeLog('🔒 [KegeAI] 使用后端代理模式（令牌池）');

      const token = localStorage.getItem('dazzling_star_token');
      const response = await fetch('/api/proxy/kegeai/image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {})
        },
        body: JSON.stringify({
          model: model,
          prompt: params.prompt,
          aspectRatio: params.aspectRatio || '1:1',
          numberOfImages: params.numberOfImages || 1,
          // 如果有参考图，添加到请求中
          ...(params.referenceImages && params.referenceImages.length > 0 && {
            referenceImages: params.referenceImages
          })
        })
      });

      if (!response.ok) {
        const errorText = await response.text();
        safeError('[KegeAI] 后端代理错误:', errorText);
        try {
          const errData = JSON.parse(errorText);
          if (errData.upstream_overload || (errData.error && String(errData.error).includes('上游负载'))) {
            throw new Error('上游负载饱和，请2分钟后重试');
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message.includes('上游负载')) throw parseErr;
        }
        return null;
      }

      const data = await response.json();

      // 后端 gpt-image-2 分支返回 { success, image }
      if (data.image) {
        return data.image;
      }

      // 兼容通用分支返回的原始 OpenAI 格式 { data[0].b64_json }
      if (data.data && data.data[0] && data.data[0].b64_json) {
        return `data:image/png;base64,${data.data[0].b64_json}`;
      }
      if (data.data && data.data[0] && data.data[0].url) {
        return data.data[0].url;
      }

      return null;
    } catch (error) {
      safeError('[KegeAI] 图片生成异常:', error);
      return null;
    }
  }

  /**
   * 使用Gemini原生API生成图片
   */
  private async generateImageWithGeminiAPI(params: ImageGenerationParams, model: string): Promise<string | null> {
    try {
      const config = resolveProviderRuntimeConfig('kegeai');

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

      // 🔒 走后端代理（令牌池），不再前端直连
      const url = '/api/proxy/kegeai/image';

      const requestBody = {
        model: model,
        prompt: params.prompt,
        aspectRatio: params.aspectRatio || '1:1',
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

      const geminiToken = localStorage.getItem('dazzling_star_token');
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(geminiToken ? { 'Authorization': `Bearer ${geminiToken}` } : {})
        },
        body: JSON.stringify(requestBody)
      });

      if (!response.ok) {
        const errorText = await response.text();
        safeError('[KegeAI] Gemini API 错误:', errorText);
        // 解析后端返回的上游过载错误
        try {
          const errData = JSON.parse(errorText);
          if (errData.upstream_overload || (errData.error && errData.error.includes('上游负载'))) {
            throw new Error('上游负载饱和，请2分钟后重试');
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && parseErr.message.includes('上游负载')) throw parseErr;
        }
        return null;
      }

      const data = await response.json();

      // 调试：打印完整响应结构
      console.log('[KegeAI] Gemini API 完整响应:', JSON.stringify(data, null, 2));

      // 从Gemini响应中提取图片（使用"搜索法"）
      if (data.candidates && data.candidates[0] && data.candidates[0].content) {
        const parts = data.candidates[0].content.parts;
        console.log('[KegeAI] 找到 parts:', parts);
        console.log('[KegeAI] parts 数量:', parts?.length);

        // 搜索法：遍历所有 parts，主动寻找包含图片数据的字段
        for (let i = 0; i < parts.length; i++) {
          const part = parts[i] as any; // 使用 any 以支持不同的命名格式
          console.log(`[KegeAI] 检查 part[${i}]:`, Object.keys(part));

          // 方式1: 标准的 inlineData/inline_data 格式（兼容小驼峰和下划线）
          const inlineData = part.inlineData || part.inline_data;
          if (inlineData && inlineData.data) {
            safeLog(`[KegeAI] ✓ 找到图片 (inlineData, part[${i}])`);
            const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
            return `data:${mimeType};base64,${inlineData.data}`;
          }

          // 方式2: 直接的 data 字段（必须是长字符串且有对应的 mimeType）
          const mimeType = part.mimeType || part.mime_type;
          if (part.data && typeof part.data === 'string' && part.data.length > 100 && mimeType) {
            safeLog(`[KegeAI] ✓ 找到图片 (data + mimeType, part[${i}])`);
            return `data:${mimeType};base64,${part.data}`;
          }
        }

        // 检查顶层的 generatedImage 字段（兼容小驼峰和下划线）
        const candidate = data.candidates[0] as any;
        const generatedImage = candidate.generatedImage || candidate.generated_image;
        if (generatedImage && generatedImage.data) {
          safeLog(`[KegeAI] ✓ 找到图片 (generatedImage)`);
          const mimeType = generatedImage.mimeType || generatedImage.mime_type || 'image/png';
          return `data:${mimeType};base64,${generatedImage.data}`;
        }
      }

      safeError('[KegeAI] Gemini 响应中未找到图片数据');
      console.error('[KegeAI] 完整响应结构:', JSON.stringify(data, null, 2));
      return null;
    } catch (error) {
      safeError('[KegeAI] Gemini图片生成异常:', error);
      return null;
    }
  }

  /**
   * 生成视频
   */
  async generateVideo(params: VideoGenerationParams, model: string): Promise<string | null> {
    try {
      const config = resolveProviderRuntimeConfig('kegeai');

      safeLog(`[KegeAI] 生成视频 (${model}): ${params.prompt.substring(0, 50)}...`);

      // 第一步：创建视频生成任务
      const createResponse = await fetchPost(
        `${config.baseURL}/v1/video/create`,
        config,
        'kegeai',
        {
          prompt: params.prompt,
          model: model,
          images: params.imageUrl ? [params.imageUrl] : [], // 视频API需要HTTPS图片URL数组
          enhance_prompt: true,
          enable_upsample: true,
          aspect_ratio: params.aspectRatio || '9:16'
        },
        { 'Accept': 'application/json' }
      );

      const createData = await createResponse.json();
      const taskId = createData.id || createData.task_id;

      if (!taskId) {
        safeError('[KegeAI] 未返回task_id:', JSON.stringify(createData));
        return null;
      }

      safeLog(`[KegeAI] 视频任务已提交: ${taskId}`);

      // 第二步：轮询任务状态
      let maxRetries = 120; // 最多等待10分钟（每5秒查询一次）
      let retryCount = 0;

      while (retryCount < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 5000)); // 等待5秒

        const statusResponse = await fetchGet(
          `${config.baseURL}/v1/video/query?id=${taskId}`,
          config,
          'kegeai',
          { 'Accept': 'application/json' }
        );

        if (statusResponse.ok) {
          const statusData = await statusResponse.json();

          safeLog(`[KegeAI] 任务状态: ${statusData.status}`);

          // 检查状态
          if (statusData.status === 'completed' && statusData.video_url) {
            safeLog(`[KegeAI] 视频生成成功: ${statusData.video_url}`);
            return statusData.video_url;
          }

          if (statusData.status === 'success' && statusData.video_url) {
            safeLog(`[KegeAI] 视频生成成功: ${statusData.video_url}`);
            return statusData.video_url;
          }

          if (statusData.status === 'failed' || statusData.status === 'error') {
            safeError('[KegeAI] 视频生成失败:', statusData.error || statusData.message);
            return null;
          }

          // 状态为 processing/pending/queued，继续等待
        }

        retryCount++;
      }

      safeError('[KegeAI] 视频生成超时');
      return null;
    } catch (error) {
      safeError('[KegeAI] 视频生成异常:', error);
      return null;
    }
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
