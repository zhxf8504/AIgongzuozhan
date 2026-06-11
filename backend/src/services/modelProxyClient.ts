// 模型代理客户端（复用现有底层请求函数）

import { config } from '../config';

// 禁用 keep-alive

interface ModelRequest {
  prompt: string;
  images: Array<{ buffer: Buffer; mimeType: string }>;
  model?: string;
  aspectRatio?: string;
}

interface ModelResponse {
  success: boolean;
  image?: string; // base64 or URL
  error?: string;
}

/**
 * 将图片 Buffer 转换为 Gemini 兼容的 base64 part 格式
 */
function imageBufferToPart(buffer: Buffer, mimeType: string) {
  return {
    inlineData: {
      mimeType,
      data: buffer.toString('base64'),
    },
  };
}

/**
 * 调用 KegeAI (Gemini 兼容) 模型进行图片生成
 */
export async function callKegeAIModel(request: ModelRequest): Promise<ModelResponse> {
  try {
    const baseUrl = config.ai.kege?.baseURL || process.env.KEGEAI_BASE_URL || 'https://api.kegeai.com';
    const apiKey = process.env.KEGEAI_API_KEY || config.ai.kege?.apiKey;

    if (!apiKey) {
      throw new Error('KEGEAI_API_KEY 未配置');
    }

    const model = request.model || 'gemini-3-pro-image-preview';

    // 构建 Gemini 兼容请求
    const imageParts = request.images.map(img => imageBufferToPart(img.buffer, img.mimeType));

    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            ...imageParts,
            { text: request.prompt },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE', 'TEXT'],
      },
    };

    const response = await fetch(`${baseUrl}/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120000),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`KegeAI API 错误 (${response.status}): ${errorText}`);
    }

    const data: any = await response.json();

    // 提取生成的图片
    const candidates = data.candidates || [];
    for (const candidate of candidates) {
      const parts = candidate.content?.parts || [];
      for (const part of parts) {
        if (part.inlineData?.data) {
          return {
            success: true,
            image: `data:${part.inlineData.mimeType || 'image/png'};base64,${part.inlineData.data}`,
          };
        }
      }
    }

    return {
      success: false,
      error: '模型未返回图片数据',
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : '未知错误',
    };
  }
}

/**
 * 根据模型名称路由到正确的代理客户端
 */
export async function callModel(request: ModelRequest): Promise<ModelResponse> {
  const model = request.model || 'gpt-image-2';

  // 默认使用 KegeAI（Gemini 兼容）
  if (model.includes('gemini') || model.includes('kegeai') || model === 'gpt-image-2') {
    return callKegeAIModel(request);
  }

  // 其他模型扩展点
  return {
    success: false,
    error: `不支持的模型: ${model}`,
  };
}
