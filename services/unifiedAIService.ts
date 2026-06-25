/**
 * 炫彩智星AI短剧工作站 - 统一API服务适配器
 * 整合了:
 * 1. OpenAPI 规范 (gemini-3-pro-image-preview)
 * 2. 自动 Base64 提取与转换
 * 3. 运行环境自适应 (开发模式支持)
 * 4. 多种响应格式兼容
 */

import { resolveProviderRuntimeConfig, EngineName } from './apiConfig';
import { safeLog, safeError } from './errorHandler';

// 定义 API 响应的基础结构（兼容小驼峰和下划线命名）
interface GeminiResponse {
  candidates: Array<{
    content: {
      parts: Array<{
        text?: string;
        // 标准格式（可能是小驼峰或下划线）
        inlineData?: {
          mimeType?: string;
          mime_type?: string;
          data: string;
        };
        inline_data?: {
          mimeType?: string;
          mime_type?: string;
          data: string;
        };
        // 直接字段格式
        data?: string;
        mimeType?: string;
        mime_type?: string;
        // 其他可能的字段（用于识别但不处理）
        thoughtSignature?: string;
        [key: string]: any; // 允许其他未知字段
      }>;
    };
    // 顶层图片字段（兼容两种命名）
    generatedImage?: {
      data: string;
      mimeType?: string;
      mime_type?: string;
    };
    generated_image?: {
      data: string;
      mimeType?: string;
      mime_type?: string;
    };
  }>;
}

export interface ImageGenerationOptions {
  aspectRatio?: '9:16' | '16:9' | '1:1';
  provider?: EngineName;
  model?: string;
}

export interface VideoGenerationOptions {
  aspectRatio?: '9:16' | '16:9' | '1:1';
  imageUrl?: string;
  provider?: EngineName;
  model?: string;
}

export class UnifiedAIService {
  /**
   * 生成图片 - 专门针对 Gemini 3 Pro 优化
   */
  static async generateImage(
    prompt: string,
    options: ImageGenerationOptions = {}
  ): Promise<string | null> {
    const providerId = options.provider || 'kegeai';
    const model = options.model || 'gemini-3-pro-image-preview';
    const config = resolveProviderRuntimeConfig(providerId);

    safeLog(`[UnifiedAI] 生成图片 (${model}): ${prompt.substring(0, 50)}...`);

    // 构建符合 OpenAPI 规范的请求体（移除 role 和 imageSize）
    const payload = {
      contents: [
        {
          parts: [{ text: prompt }]
        }
      ],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: {
          aspectRatio: options.aspectRatio || '16:9'
        }
      }
    };

    try {
      // 使用 URL query 参数传递 API Key（符合 KegeAI 官方规范）
      const url = `${config.baseURL}/v1beta/models/${model}:generateContent?key=${config.apiKey}`;

      console.log('[UnifiedAI] 请求 URL:', url.replace(/key=[^&]+/, 'key=***REDACTED***'));
      console.log('[UnifiedAI] 请求 Body:', JSON.stringify(payload, null, 2));

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
          // 不使用 Authorization header，API key 在 URL 参数中
        },
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const error = await response.text();
        safeError('[UnifiedAI] API 错误:', error);
        throw new Error(`HTTP 错误: ${response.status}`);
      }

      const json: GeminiResponse = await response.json();

      console.log('[UnifiedAI] API 完整响应:', JSON.stringify(json, null, 2));

      // 提取图片数据（支持多种格式）
      const imageData = this.extractImageData(json);

      if (imageData) {
        safeLog('[UnifiedAI] 图片生成成功');
        return imageData;
      }

      safeError('[UnifiedAI] 响应成功但未找到图片数据');
      console.error('[UnifiedAI] 完整响应结构:', JSON.stringify(json, null, 2));
      return null;
    } catch (error) {
      safeError('[UnifiedAI] 请求失败:', error);
      throw error;
    }
  }

  /**
   * 从 Gemini 响应中提取图片数据
   * 使用"搜索法"：主动寻找包含图片数据的字段
   */
  private static extractImageData(json: GeminiResponse): string | null {
    if (!json.candidates || !json.candidates[0] || !json.candidates[0].content) {
      return null;
    }

    const parts = json.candidates[0].content.parts;
    console.log('[UnifiedAI] 找到 parts:', parts);
    console.log('[UnifiedAI] parts 数量:', parts?.length);

    // 搜索法：遍历所有 parts，主动寻找图片数据
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i] as any; // 使用 any 以支持不同的命名格式
      console.log(`[UnifiedAI] 检查 part[${i}]:`, Object.keys(part));

      // 方式1: 标准的 inlineData/inline_data 格式（兼容小驼峰和下划线）
      const inlineData = part.inlineData || part.inline_data;
      if (inlineData && inlineData.data) {
        console.log(`[UnifiedAI] ✓ 找到图片 (inlineData, part[${i}])`);
        const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
        return `data:${mimeType};base64,${inlineData.data}`;
      }

      // 方式2: 直接的 data 字段（必须是长字符串且有对应的 mimeType）
      const mimeType = part.mimeType || part.mime_type;
      if (part.data && typeof part.data === 'string' && part.data.length > 100 && mimeType) {
        console.log(`[UnifiedAI] ✓ 找到图片 (data + mimeType, part[${i}])`);
        return `data:${mimeType};base64,${part.data}`;
      }
    }

    // 检查顶层的 generatedImage 字段（兼容小驼峰和下划线）
    const generatedImage = (json.candidates[0] as any).generatedImage ||
                          (json.candidates[0] as any).generated_image;
    if (generatedImage && generatedImage.data) {
      console.log('[UnifiedAI] ✓ 找到图片 (generatedImage)');
      const mimeType = generatedImage.mimeType || generatedImage.mime_type || 'image/png';
      return `data:${mimeType};base64,${generatedImage.data}`;
    }

    return null;
  }

  /**
   * 视频生成调用（预留接口，对接 MiniMax 或 Pollo）
   */
  static async generateVideo(
    prompt: string,
    options: VideoGenerationOptions = {}
  ): Promise<string | null> {
    const providerId = options.provider || 'minimax';

    safeLog(`[UnifiedAI] 生成视频 (${providerId}): ${prompt.substring(0, 50)}...`);

    // TODO: 实现视频生成逻辑
    console.log('[UnifiedAI] 执行视频生成逻辑...', { prompt, options });

    return null;
  }
}
