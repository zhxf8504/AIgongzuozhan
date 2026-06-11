import { Router, Request, Response } from 'express';
import axios from 'axios';
import https from 'https';
import FormData from 'form-data';
import { config } from '../config';
import { authenticateTokenOptional, AuthRequest } from '../middlewares/auth';

// 禁用 keep-alive，避免 HTTP/2 连接复用导致的 ERR_HTTP2_PING_FAILED
const noKeepAliveAgent = new https.Agent({ keepAlive: false });

import { TaskModel } from '../models/TaskModel';
import { PointsModel } from '../models/PointsModel';
import { PricingService } from '../services/PricingService';
import { cosService } from '../services/cosService';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

// ====== Stable Fusion 2.0: 统一图片格式转换函数 ======
/**
 * 将各种格式的图片输入统一转换为 Buffer
 * 支持输入格式：
 *   1. dataURL: data:image/png;base64,xxxxx
 *   2. 纯base64: xxxxx（无data:前缀）
 *   3. http/https URL: https://xxx.com/image.png
 * 
 * 注意：禁止直接把 URL 字符串当 base64 解码！
 */
async function normalizeImageToBuffer(imageInput: string): Promise<{ buffer: Buffer; mime: string } | null> {
  try {
    // 情况1: dataURL 格式
    if (imageInput.startsWith('data:image/')) {
      const [mimePart, base64Data] = imageInput.split(',');
      let mime = mimePart.match(/data:(image\/\w+)/)?.[1] || 'image/png';
      mime = mime.split(';')[0].trim().toLowerCase();

      if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
        console.warn('[Proxy normalize] 不支持的dataURL格式:', mime);
        return null;
      }

      const buffer = Buffer.from(base64Data, 'base64');
      if (buffer.length > 25 * 1024 * 1024) {
        console.warn('[Proxy normalize] 图片超过25MB限制，跳过');
        return null;
      }

      // magic number 校验，防止伪造的 data:image/png;base64 传入坏数据
      const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8;
      const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
      const isWebp = buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;

      if (!isJpeg && !isPng && !isWebp) {
        console.warn('[Proxy normalize] dataURL base64解码后不是有效图片格式（JPEG/PNG/WebP），跳过');
        return null;
      }

      // 根据 magic number 重新确认 mime
      if (isJpeg) mime = 'image/jpeg';
      else if (isWebp) mime = 'image/webp';

      return { buffer, mime };
    }

    // 情况2: http/https URL - 必须下载转换为 binary
    if (imageInput.startsWith('http://') || imageInput.startsWith('https://')) {
      const response = await axios.get(imageInput, {
        responseType: 'arraybuffer',
        timeout: 30000,
        maxContentLength: 25 * 1024 * 1024,
        validateStatus: (status) => status >= 200 && status < 300 // 只接受 2xx
      });

      const buffer = Buffer.from(response.data);
      if (buffer.length > 25 * 1024 * 1024) {
        console.warn('[Proxy normalize] 图片超过25MB限制，跳过:', imageInput);
        return null;
      }

      let mime = response.headers['content-type'] || 'image/png';
      mime = mime.split(';')[0].trim().toLowerCase();

      // 🔧 优先用 magic number 识别真实格式（应对 .jfif、.jpe、错误 Content-Type 等）
      const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8;
      const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
      const isWebp = buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;

      if (isJpeg) mime = 'image/jpeg';
      else if (isPng) mime = 'image/png';
      else if (isWebp) mime = 'image/webp';
      else if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) {
        // magic number 不命中、Content-Type 也不在白名单 → 按扩展名兜底
        const ext = imageInput.split('?')[0].split('.').pop()?.toLowerCase();
        if (ext === 'jpg' || ext === 'jpeg' || ext === 'jfif' || ext === 'jpe') mime = 'image/jpeg';
        else if (ext === 'png') mime = 'image/png';
        else if (ext === 'webp') mime = 'image/webp';
        else {
          console.warn('[Proxy normalize] 无法识别的图片格式:', mime, '跳过:', imageInput);
          return null;
        }
      }

      return { buffer, mime };
    }

    // 情况3: 纯base64字符串（无data:前缀）
    // 注意：需要谨慎判断，避免把URL误认为base64
    if (/^[A-Za-z0-9+/=]+$/.test(imageInput.trim()) && imageInput.length > 100) {
      const base64Data = imageInput.trim();
      const buffer = Buffer.from(base64Data, 'base64');

      if (buffer.length < 10) {
        console.warn('[Proxy normalize] base64解码后数据过短，不是有效base64');
        return null;
      }

      if (buffer.length > 25 * 1024 * 1024) {
        console.warn('[Proxy normalize] 图片超过25MB限制，跳过');
        return null;
      }

      // 校验 magic number
      const isJpeg = buffer[0] === 0xFF && buffer[1] === 0xD8;
      const isPng = buffer[0] === 0x89 && buffer[1] === 0x50;
      const isWebp = buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46;

      if (!isJpeg && !isPng && !isWebp) {
        console.warn('[Proxy normalize] base64解码后不是有效图片格式（JPEG/PNG/WebP），跳过');
        return null;
      }

      let mime = 'image/png';
      if (isJpeg) mime = 'image/jpeg';
      else if (isWebp) mime = 'image/webp';

      return { buffer, mime };
    }

    console.warn('[Proxy normalize] 无法识别的图片输入格式，跳过:', imageInput.substring(0, 100) + '...');
    return null;
  } catch (error: any) {
    console.error('[Proxy normalize] 图片格式转换失败:', error.message, '输入:', imageInput.substring(0, 100) + '...');
    return null;
  }
}

// ====== gpt-image-2-all（BLEND 节点专用）：将任意图片输入转换为公网 URL ======
/**
 * 把多种格式的图片输入转换为可被 KegeAI 访问的公网 URL：
 *   - http(s):// 开头：原样返回
 *   - data:image/...;base64,xxx：调用 cosService 上传到腾讯云 COS 后返回 URL
 *   - 纯 base64 字符串：补 data:image/png 前缀后上传 COS
 *   - /uploads/... 相对路径：拼接公网域名
 *
 * 仅在 BLEND 节点（gpt-image-2-all 模型 + scenario === 'blend'）下使用
 */
async function ensurePublicUrl(input: string): Promise<string> {
  if (!input || typeof input !== 'string') {
    throw new Error('参考图为空或类型错误');
  }
  const trimmed = input.trim();

  // 1. 已是公网 URL，直接返回
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // 2. 相对路径 /uploads/...：拼接 upload-server 公网域名
  if (trimmed.startsWith('/uploads/')) {
    return `https://juxian12345.cn${trimmed}`;
  }

  // 3. data URL 或纯 base64：上传到 COS 后取 URL
  let base64Payload: string | null = null;
  if (trimmed.startsWith('data:image/')) {
    base64Payload = trimmed;
  } else if (/^[A-Za-z0-9+/=]+$/.test(trimmed) && trimmed.length > 100) {
    // 纯 base64 字符串补充前缀，便于 cosService.uploadBase64Image 内部 strip
    base64Payload = `data:image/png;base64,${trimmed}`;
  }

  if (base64Payload) {
    const key = cosService.generateKey('blend-refs', 'png');
    try {
      const url = await cosService.uploadBase64Image(base64Payload, key);
      console.log('[Proxy ensurePublicUrl] ✅ 参考图已上传到 COS:', url);
      return url;
    } catch (err: any) {
      throw new Error(`参考图上传 COS 失败: ${err?.message || err}`);
    }
  }

  throw new Error(`无法识别的图片输入格式，长度=${trimmed.length}: ${trimmed.substring(0, 60)}...`);
}

// ====== Stable Fusion 2.0: 统一结果解析函数 ======
function extractImageUrl(responseData: any): string | null {
  // 格式1: data[0].url
  if (responseData?.data?.[0]?.url) {
    return responseData.data[0].url;
  }
  // 格式2: data[0].b64_json
  if (responseData?.data?.[0]?.b64_json) {
    return `data:image/png;base64,${responseData.data[0].b64_json}`;
  }
  // 格式3: choices[0].message.content（文本中包含图片URL）
  if (responseData?.choices?.[0]?.message?.content) {
    const content = responseData.choices[0].message.content;
    const urlMatch = content.match(/https?:\/\/[^\s"']+\.(?:png|jpg|jpeg|webp)(?:\?[^\s"']*)?/i);
    if (urlMatch) return urlMatch[0];
  }
  console.error('[Proxy extractImageUrl] 无法解析图片响应:', JSON.stringify(responseData).substring(0, 500));
  return null;
}

const TOKEN_POOL_PATH = process.env.TOKEN_POOL_PATH || '/www/wwwroot/dazzling-star/server/tokenConfig.cjs';

function resolveUserKey(req: AuthRequest | Request): string {
  const authReq = req as AuthRequest;
  if (authReq.user?.userId) {
    return String(authReq.user.userId);
  }
  return req.ip || 'unknown';
}

type ProxyQueueEntry = {
  userKey: string;
  resolve: () => void;
};

type ProxyLimiterState = {
  running: number;
  max: number;
  userMax: number;
  userRunning: Map<string, number>;
  queue: ProxyQueueEntry[];
};

const proxyLimiterState: Record<string, ProxyLimiterState> = {
  kegeai: { running: 0, max: 60, userMax: 3, userRunning: new Map(), queue: [] },
  volcano: { running: 0, max: 60, userMax: 3, userRunning: new Map(), queue: [] },
  minimax: { running: 0, max: 60, userMax: 3, userRunning: new Map(), queue: [] },
  sd2: { running: 0, max: 60, userMax: 3, userRunning: new Map(), queue: [] }
};

function canRun(state: ProxyLimiterState, userKey: string) {
  const userRunning = state.userRunning.get(userKey) || 0;
  return state.running < state.max && userRunning < state.userMax;
}

function drainProxyQueue(state: ProxyLimiterState) {
  if (state.queue.length === 0) {
    return;
  }

  let index = 0;
  while (state.running < state.max && index < state.queue.length) {
    const entry = state.queue[index];
    const userRunning = state.userRunning.get(entry.userKey) || 0;

    if (userRunning < state.userMax) {
      state.queue.splice(index, 1);
      state.running += 1;
      state.userRunning.set(entry.userKey, userRunning + 1);
      entry.resolve();
      continue;
    }

    index += 1;
  }
}

async function withProxyLimit<T>(provider: keyof typeof proxyLimiterState, userKey: string, action: () => Promise<T>): Promise<T> {
  const state = proxyLimiterState[provider];

  if (!canRun(state, userKey)) {
    await new Promise<void>(resolve => {
      state.queue.push({ userKey, resolve });
      drainProxyQueue(state);
    });
  } else {
    state.running += 1;
    state.userRunning.set(userKey, (state.userRunning.get(userKey) || 0) + 1);
  }

  try {
    return await action();
  } finally {
    state.running = Math.max(0, state.running - 1);
    const currentUserRunning = Math.max(0, (state.userRunning.get(userKey) || 1) - 1);
    if (currentUserRunning === 0) {
      state.userRunning.delete(userKey);
    } else {
      state.userRunning.set(userKey, currentUserRunning);
    }
    drainProxyQueue(state);
  }
}

function sendProxyError(res: Response, error: any, fallbackMessage: string) {
  if (error?.response) {
    return res.status(error.response.status).json({
      success: false,
      error: error.response.data
    });
  }

  return res.status(500).json({
    success: false,
    error: error?.message || fallbackMessage
  });
}

/**
 * KegeAI 图片生成代理
 * POST /api/proxy/kegeai/image
 */
router.post('/kegeai/image', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.kege;
    const userKey = resolveUserKey(req);
    const resolvedApiKey = resolveApiKey('kegeai', apiKey);

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'KegeAI API Key not configured'
      });
    }

    const requestBody = req.body || {};
    const model = requestBody.model || '';
    const isGemini = Boolean(requestBody.contents || requestBody.generationConfig);

    if (isGemini && model) {
      console.log('[Proxy] 🎨 Gemini图片生成请求');
      console.log('[Proxy] 📌 模型:', model);
      console.log('[Proxy] 📐 画幅比例:', requestBody.aspectRatio);
      console.log('[Proxy] 📝 contents数量:', requestBody.contents?.length || 0);
      if (requestBody.contents && requestBody.contents[0]?.parts) {
        console.log('[Proxy] 🖼️  parts数量:', requestBody.contents[0].parts.length);
        requestBody.contents[0].parts.forEach((part: any, index: number) => {
          if (part.text) {
            console.log(`[Proxy]   - part[${index}]: text (${part.text.length} 字符)`);
          } else if (part.inline_data || part.inlineData) {
            const data = part.inline_data || part.inlineData;
            console.log(`[Proxy]   - part[${index}]: image (${data.data?.length || 0} 字符)`);
          }
        });
      }

      const baseRoot = baseURL.replace(/\/v1$/, '');
      const apiUrl = `${baseRoot}/v1beta/models/${model}:generateContent`;
      console.log('[Proxy] 🔗 API URL:', apiUrl);

      const maxRetries = 2;
      let lastGeminiError: any;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const response = await withProxyLimit('kegeai', userKey, () =>
            axios.post(
              `${apiUrl}?key=${resolvedApiKey}`,
              {
                contents: requestBody.contents || [{ parts: [{ text: requestBody.prompt || '' }] }],
                generationConfig: requestBody.generationConfig || {
                  responseModalities: ['TEXT', 'IMAGE'],
                  imageConfig: {
                    aspectRatio: requestBody.aspectRatio || '1:1'
                  }
                }
              },
              {
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${resolvedApiKey}`
                },
                timeout: 120000,
                httpsAgent: noKeepAliveAgent
              }
            )
          );

          console.log('[Proxy] ✅ Gemini图片生成成功');
          return res.status(200).json(response.data);
        } catch (geminiError: any) {
          lastGeminiError = geminiError;
          const isConnError = geminiError.code === 'ERR_HTTP2_PING_FAILED' ||
            geminiError.code === 'ECONNRESET' || geminiError.code === 'ECONNREFUSED';
          console.error(`[Proxy] ❌ Gemini API调用失败 (尝试${attempt}/${maxRetries}):`, geminiError.message);
          if (geminiError.response) {
            console.error('[Proxy] 响应状态:', geminiError.response.status);
            console.error('[Proxy] 响应数据:', JSON.stringify(geminiError.response.data).substring(0, 500));
          }
          if (attempt < maxRetries && isConnError) {
            console.log(`[Proxy] 连接错误，2秒后重试...`);
            await new Promise(r => setTimeout(r, 2000));
            continue;
          }
          throw lastGeminiError;
        }
      }
      throw lastGeminiError;
    }

      // gpt-image-2：有参考图时走 /images/edits，无参考图时走 /images/generations
      // 注意：前端显示为 'gpt-image-2'，但后端实际发送 'gpt-image-2-all'（KegeAI API 命名约定）
      if (model === 'gpt-image-2') {
        console.log('[Proxy] 🎨 GPT Image 2 图片生成请求');
        console.log('[Proxy] 📌 模型:', model);
        console.log('[Proxy] 📐 画幅比例:', requestBody.aspectRatio);

        // aspectRatio 映射（Stable Fusion 2.0 修正版）
        const aspectRatioToSize: Record<string, string> = {
          '16:9': '1536x1024',
          '9:16': '1024x1536',
          '1:1': '1024x1024',
          '4:3': '1536x1024'  // 新增 4:3 映射
        };
        const size = aspectRatioToSize[requestBody.aspectRatio] || '1024x1024';

        // 🔧 GPT Image 2 超时时间设置为 5 分钟（300 秒）
        // 原因：多参考图 + 复杂提示词（如分镜节点）处理较慢，120 秒不够用
        const GPT_IMAGE_2_TIMEOUT = 300000;

        // 注：BLEND 节点已切回标准 /v1/images/edits 接口，与普通参考图共用下方 edits 流程

        // 尝试使用 edits 端点（如果有有效参考图）
        let useEdits = false;
        let editsResponse: any = null;
        let failedImages: string[] = [];
        let processedCount = 0;

        if (requestBody.referenceImages && requestBody.referenceImages.length > 0) {
          console.log('[Proxy] 🖼️  GPT Image 2 包含参考图，尝试使用 /images/edits 端点');

          // 🔧 Stable Fusion 2.0: 使用 normalizeImageToBuffer 统一处理所有图片格式
          // 支持：dataURL、纯base64、http/https URL
          // 禁止直接把 URL 当 base64 解码！
          const processedImages: Array<{ buffer: Buffer; mime: string; label: string }> = [];
          failedImages = [];

          for (let i = 0; i < requestBody.referenceImages.length; i++) {
            const refImage = requestBody.referenceImages[i];
            const result = await normalizeImageToBuffer(refImage);
            if (!result) {
              failedImages.push(`reference_${i + 1}`);
              console.warn('[Proxy] 参考图处理失败，跳过:', `reference_${i + 1}`);
              continue;
            }
            processedImages.push({
              buffer: result.buffer,
              mime: result.mime,
              label: `reference_${i + 1}`
            });
          }

          // 只有至少1张有效图片时才使用 edits 端点（支持分镜节点单图生成）
          if (processedImages.length >= 1) {
            useEdits = true;
            processedCount = processedImages.length;
            console.log('[Proxy] 🖼️  GPT Image 2 有效参考图数量:', processedImages.length);

            const formData = new FormData();

            // 注意：前端显示为 'gpt-image-2'，但后端实际发送 'gpt-image-2-all'
            // 这是 KegeAI API 的命名约定，勿修改
            formData.append('model', 'gpt-image-2-all');
            formData.append('prompt', requestBody.prompt || '');
            formData.append('n', '1');
            formData.append('size', size);
            formData.append('format', 'jpeg');

            // 按排序后的顺序上传（顺序=权重，第一张最重要）
            // 🔧 修复：统一使用 PNG 扩展名和 MIME，避免混合 mime（jpeg/png/webp）
            // 触发 KegeAI gpt-image-2-all 在多图场景下挑一张当 base、其余被忽略的退化行为
            for (const imgData of processedImages) {
              const safeLabel = imgData.label.replace(/[^\w.-]/g, '_');
              formData.append('image', imgData.buffer, {
                filename: `${safeLabel}.png`,
                contentType: 'image/png'
              });
            }
            console.log('[Proxy] 🖼️  GPT Image 2 发送参考图数量:', processedImages.length);

            try {
              editsResponse = await withProxyLimit('kegeai', userKey, () =>
                axios.post(
                  `${baseURL}/images/edits`,
                  formData,
                  {
                    headers: {
                      ...formData.getHeaders(),
                      'Authorization': `Bearer ${resolvedApiKey}`
                    },
                    timeout: GPT_IMAGE_2_TIMEOUT,
                    httpsAgent: noKeepAliveAgent
                  }
                )
              );
              console.log('[Proxy] ✅ GPT Image 2 图片生成成功');
            } catch (editsError: any) {
              console.error('[Proxy] ❌ GPT Image 2 edits 端点失败，回退到 generations:', editsError.message);
              useEdits = false;
            }
          } else {
            console.log('[Proxy] ⚠️  所有参考图处理失败，回退到 /images/generations 端点');
          }
        }

        // 使用 edits 端点成功
        if (useEdits && editsResponse) {
          const extractedImageUrl = extractImageUrl(editsResponse.data);
          if (!extractedImageUrl) {
            return res.status(500).json({
              success: false,
              error: 'API返回了无法解析的响应格式',
              failedImages: failedImages,
              processedCount: processedCount
            });
          }

          return res.status(200).json({
            success: true,
            image: extractedImageUrl,
            raw: editsResponse.data
          });
        }

        // 回退到 /images/generations 端点（纯文本生成）
        console.log('[Proxy] 📝 GPT Image 2 使用 /images/generations 端点');

        const payload = {
          // 注意：前端显示为 'gpt-image-2'，但后端实际发送 'gpt-image-2-all'
          model: 'gpt-image-2-all',
          prompt: requestBody.prompt || '',
          n: 1,
          size: size
        };

        const response = await withProxyLimit('kegeai', userKey, () =>
          axios.post(
            `${baseURL}/images/generations`,
            payload,
            {
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${resolvedApiKey}`
              },
              timeout: GPT_IMAGE_2_TIMEOUT,
              httpsAgent: noKeepAliveAgent
            }
          )
        );

        console.log('[Proxy] ✅ GPT Image 2 图片生成成功');

        // 统一响应包装：{ success, image, raw }
        const extractedImageUrl = extractImageUrl(response.data);
        if (!extractedImageUrl) {
          return res.status(500).json({
            success: false,
            error: 'API返回了无法解析的响应格式',
            failedImages: [],
            processedCount: 0
          });
        }

        return res.status(200).json({
          success: true,
          image: extractedImageUrl,
          raw: response.data
        });
      }

    const payload = {
      model,
      prompt: requestBody.prompt,
      n: requestBody.numberOfImages || requestBody.n || 1,
      size: requestBody.imageSize || requestBody.size,
      response_format: 'b64_json',
      ...(requestBody.referenceImages ? { reference_images: requestBody.referenceImages } : {})
    };

    const response = await withProxyLimit('kegeai', userKey, () =>
      axios.post(
        `${baseURL}/images/generations`,
        payload,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 120000,
          httpsAgent: noKeepAliveAgent
        }
      )
    );

    return res.status(200).json(response.data);
  } catch (error: any) {
    console.error('[Proxy] KegeAI 图片请求失败:', error.message);
    console.error('[Proxy] 完整错误:', JSON.stringify(error.response?.data || error.message, null, 2));
    console.error('[Proxy] 请求 URL:', error.config?.url || 'N/A');
    console.error('[Proxy] 请求状态码:', error.response?.status || 'N/A');
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

/**
 * KegeAI 视频生成代理
 * POST /api/proxy/kegeai/video/create
 */
router.post('/kegeai/video/create', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.kege;
    const userKey = resolveUserKey(req);
    const resolvedApiKey = resolveApiKey('kegeai', apiKey);

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'KegeAI API Key not configured'
      });
    }

    const response = await withProxyLimit('kegeai', userKey, () =>
      axios.post(
        `${baseURL}/video/create`,
        req.body,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 60000
        }
      )
    );

    return res.status(200).json(response.data);
  } catch (error: any) {
    console.error('[Proxy] KegeAI 视频提交失败:', error.message);
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

/**
 * KegeAI 视频查询代理
 * GET /api/proxy/kegeai/video/query
 */
router.get('/kegeai/video/query', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.kege;
    const userKey = resolveUserKey(req);
    const resolvedApiKey = resolveApiKey('kegeai', apiKey);
    const taskId = req.query.id as string;

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'KegeAI API Key not configured'
      });
    }

    if (!taskId) {
      return res.status(400).json({
        success: false,
        error: 'Missing task id'
      });
    }

    const response = await withProxyLimit('kegeai', userKey, () =>
      axios.get(
        `${baseURL}/video/query`,
        {
          params: { id: taskId },
          headers: {
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 60000
        }
      )
    );

    return res.status(200).json(response.data);
  } catch (error: any) {
    console.error('[Proxy] KegeAI 视频查询失败:', error.message);
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

// ========== 智能令牌池管理 ==========
// 为每个令牌记录最后使用时间，优先选择"冷却时间"最长的令牌

type TokenUsageRecord = {
  token: string;
  lastUsedAt: number; // 时间戳（毫秒）
  useCount: number;   // 使用次数统计
};

const tokenUsageMap: Record<string, TokenUsageRecord[]> = {
  kegeai: [],
  volcano: [],
  minimax: [],
  sd2: []
};

// 令牌冷却时间配置（毫秒）
const TOKEN_COOLDOWN_MS: Record<string, number> = {
  kegeai: 3000,   // KegeAI: 3秒冷却时间
  volcano: 2000,  // Volcano: 2秒冷却时间
  minimax: 2000,  // MiniMax: 2秒冷却时间
  sd2: 2000,      // SD2: 2秒冷却时间
};

function loadTokenPool(): Record<string, string[]> | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const tokenConfig = require(TOKEN_POOL_PATH);
    return tokenConfig || null;
  } catch (error) {
    return null;
  }
}

/**
 * 初始化令牌使用记录
 * @param provider 服务提供商
 * @param tokens 令牌数组
 */
function initializeTokenUsage(provider: string, tokens: string[]): void {
  if (!tokenUsageMap[provider] || tokenUsageMap[provider].length === 0) {
    tokenUsageMap[provider] = tokens.map(token => ({
      token,
      lastUsedAt: 0,
      useCount: 0
    }));
  } else {
    // 检查是否有新增令牌
    const existingTokens = new Set(tokenUsageMap[provider].map(r => r.token));
    const newTokens = tokens.filter(t => !existingTokens.has(t));

    if (newTokens.length > 0) {
      tokenUsageMap[provider].push(...newTokens.map(token => ({
        token,
        lastUsedAt: 0,
        useCount: 0
      })));
    }
  }
}

/**
 * 智能选择令牌：优先选择冷却时间最长的令牌
 * @param provider 服务提供商
 * @returns 选中的令牌，如果所有令牌都在冷却期则返回null
 */
function getTokenFromPool(provider: string): string | null {
  const pool = loadTokenPool();
  const tokens = pool?.[provider];

  if (!Array.isArray(tokens) || tokens.length === 0) {
    return null;
  }

  // 初始化令牌使用记录
  initializeTokenUsage(provider, tokens);

  const now = Date.now();
  const cooldownMs = TOKEN_COOLDOWN_MS[provider] || 2000;
  const usageRecords = tokenUsageMap[provider];

  // 找出所有已冷却的令牌
  const availableRecords = usageRecords.filter(record => {
    const timeSinceLastUse = now - record.lastUsedAt;
    return timeSinceLastUse >= cooldownMs;
  });

  if (availableRecords.length === 0) {
    // 所有令牌都在冷却期，选择冷却时间最长的（即最早使用的）
    const oldestRecord = usageRecords.reduce((oldest, current) =>
      current.lastUsedAt < oldest.lastUsedAt ? current : oldest
    );

    // 更新使用记录
    oldestRecord.lastUsedAt = now;
    oldestRecord.useCount += 1;

    console.log(`[TokenPool] ${provider} - 所有令牌冷却中，选择最早使用的令牌 (${maskToken(oldestRecord.token)})`);
    return oldestRecord.token;
  }

  // 从已冷却的令牌中，选择使用次数最少的
  const selectedRecord = availableRecords.reduce((least, current) =>
    current.useCount < least.useCount ? current : least
  );

  // 更新使用记录
  selectedRecord.lastUsedAt = now;
  selectedRecord.useCount += 1;

  console.log(`[TokenPool] ${provider} - 选择令牌 (${maskToken(selectedRecord.token)}), 使用次数: ${selectedRecord.useCount}, 冷却时间: ${now - selectedRecord.lastUsedAt}ms`);

  return selectedRecord.token;
}

function resolveApiKey(provider: string, fallback?: string): string | null {
  const poolToken = getTokenFromPool(provider);
  return poolToken || fallback || null;
}

function resolveApiKeyWithRetries(provider: string, fallback?: string, attempts: number = 1): string | null {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const token = getTokenFromPool(provider);
    if (token) {
      return token;
    }
  }

  return fallback || null;
}

function maskToken(token: string): string {
  if (!token) {
    return '';
  }
  const trimmed = token.trim();
  if (trimmed.length <= 8) {
    return '***';
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}


/**
 * KegeAI 文本生成代理
 * POST /api/proxy/kegeai/text
 */
router.post('/kegeai/text', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.kege;
    const userKey = resolveUserKey(req);

    const resolvedApiKey = resolveApiKeyWithRetries('kegeai', apiKey, 1);

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'KegeAI API Key not configured'
      });
    }

    const response = await withProxyLimit('kegeai', userKey, () =>
      axios.post(
        `${baseURL}/chat/completions`,
        req.body,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 120000,
          httpsAgent: noKeepAliveAgent
        }
      )
    );

    return res.status(200).json(response.data);
  } catch (error: any) {
    console.error('[Proxy] KegeAI 文本请求失败:', error.message);
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

/**
 * Volcano 文本生成代理
 * POST /api/proxy/volcano/text
 */
router.post('/volcano/text', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.volcano;
    const userKey = resolveUserKey(req);
    const resolvedApiKey = resolveApiKey('volcano', apiKey);



    const response = await withProxyLimit('volcano', userKey, () =>
      axios.post(
        `${baseURL}/chat/completions`,
        req.body,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 120000,
          httpsAgent: noKeepAliveAgent
        }
      )
    );

    return res.status(200).json(response.data);
  } catch (error: any) {
    console.error('[Proxy] Volcano 文本请求失败:', error.message);
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

/**
 * Volcano 视频生成代理 - 异步模式
 * POST /api/proxy/volcano/video
 *
 * 立即返回 taskId，后台异步处理
 */
router.post('/volcano/video', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {

  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const userId = req.user.userId;


    console.log('[Proxy] Volcano 视频生成请求:', JSON.stringify(req.body, null, 2));

    // 生成唯一任务 ID
    const taskId = `volcano_video_${uuidv4()}`;

    // 创建任务记录
    await TaskModel.create(
      taskId,
      userId,
      'video',
      'volcano',
      req.body.content?.[0]?.text || 'Video generation',
      req.body
    );


    console.log(`[Proxy] 任务已创建: ${taskId}`);

    // 立即返回 taskId
    res.status(202).json({
      success: true,
      taskId: taskId,
      status: 'processing',
      message: 'Video generation started. Use taskId to check status.'
    });

    // 在后台异步处理
    processVolcanoVideoGeneration(taskId, req.body).catch(error => {
      console.error(`[Proxy] 任务 ${taskId} 处理失败:`, error);
      TaskModel.markFailed(taskId, error.message || 'Unknown error');
    });

  } catch (error: any) {
    console.error('[Proxy] 创建任务失败:', error.message);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to create task'
    });
  }
});

/**
 * 后台处理 Volcano 视频生成
 */
async function processVolcanoVideoGeneration(taskId: string, requestBody: any) {
  try {
    const VOLCANO_API_KEY = resolveApiKey('volcano', process.env.VOLCANO_API_KEY || '');
    const VOLCANO_BASE_URL = process.env.VOLCANO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3';

    if (!VOLCANO_API_KEY) {
      throw new Error('Volcano API Key not configured');
    }


    console.log(`[Proxy] 开始处理任务 ${taskId}...`);
    console.log(`[Proxy] 请求体:`, JSON.stringify(requestBody, null, 2));

    // 第一步：提交任务到火山引擎（方案B-P1优先级3：自动重试）
    let submitResponse;
    let volcanoTaskId;
    const maxSubmitRetries = 3; // 最多重试3次

    for (let attempt = 1; attempt <= maxSubmitRetries; attempt++) {
      try {
        console.log(`[Proxy] 提交任务 (尝试 ${attempt}/${maxSubmitRetries})...`);

        submitResponse = await axios.post(
          `${VOLCANO_BASE_URL}/contents/generations/tasks`,
          requestBody,
          {
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${VOLCANO_API_KEY}`
            },
            timeout: 30000 // 提交任务只需30秒超时
          }
        );

        console.log(`[Proxy] 任务提交响应:`, JSON.stringify(submitResponse.data, null, 2));

        // 提取火山引擎返回的任务ID（可能是 id 或 task_id）
        volcanoTaskId = submitResponse.data?.id || submitResponse.data?.task_id;

        if (volcanoTaskId) {
          console.log(`[Proxy] 火山引擎任务ID: ${volcanoTaskId}`);
          break; // 成功，跳出重试循环
        } else {
          throw new Error('No task ID returned from Volcano API');
        }
      } catch (submitError: any) {
        console.error(`[Proxy] 提交尝试 ${attempt} 失败:`, submitError.message);

        if (attempt < maxSubmitRetries) {
          const delay = attempt * 2000; // 2秒、4秒、6秒
          console.log(`[Proxy] ${delay / 1000}秒后重试...`);
          await new Promise(resolve => setTimeout(resolve, delay));
        } else {
          console.error('[Proxy] 提交失败，已重试3次');
          throw submitError; // 重新抛出错误以被外层 catch 捕获
        }
      }
    }

    if (!volcanoTaskId) {
      throw new Error('No task ID returned from Volcano API after retries');
    }

    // 第二步：轮询查询任务状态（优化：指数退避策略，最多轮询120次，总共10分钟）
    let interval = 1000; // 初始1秒
    const maxInterval = 8000; // 最大8秒

    for (let attempt = 1; attempt <= 120; attempt++) {
      // 指数退避：首次立即查询，后续动态调整间隔
      if (attempt > 1) {
        await new Promise(resolve => setTimeout(resolve, interval));
      }

      console.log(`[Proxy] 查询任务状态 (${attempt}/120)...`);

      const queryResponse = await axios.get(
        `${VOLCANO_BASE_URL}/contents/generations/tasks/${volcanoTaskId}`,
        {
          headers: {
            'Authorization': `Bearer ${VOLCANO_API_KEY}`
          },
          timeout: 30000
        }
      );

      console.log(`[Proxy] 查询响应:`, JSON.stringify(queryResponse.data, null, 2));

      const status = queryResponse.data?.status;

      // 任务成功完成
      if (status === 'succeeded' || status === 'completed') {
        // 提取视频URL（可能在多个路径）
        let videoUrl =
          queryResponse.data?.content?.video_url ||
          queryResponse.data?.video_url ||
          queryResponse.data?.data?.video_url ||
          queryResponse.data?.result?.video_url;

        if (!videoUrl) {
          console.error(`[Proxy] 任务完成但未找到视频URL:`, queryResponse.data);
          throw new Error('Task completed but no video URL found');
        }

        await TaskModel.markCompleted(taskId, videoUrl);
        console.log(`[Proxy] 任务 ${taskId} 成功完成: ${videoUrl}`);
        return;
      }

      // 任务失败
      if (status === 'failed') {
        const errorMsg = queryResponse.data?.error_message || queryResponse.data?.message || 'Unknown error';
        throw new Error(`Volcano task failed: ${errorMsg}`);
      }

      // 任务处理中，动态调整轮询间隔
      if (status === 'processing' || status === 'PROCESSING') {
        interval = Math.min(interval * 1.3, maxInterval); // 处理中，间隔增长30%
      } else if (status === 'queued' || status === 'QUEUED') {
        interval = Math.min(interval * 1.5, maxInterval); // 排队中，间隔增长50%
      }
      console.log(`[Proxy] 任务处理中... (${attempt}/120)`);
    }

    // 超时
    throw new Error('Task timeout: exceeded 10 minutes');

  } catch (error: any) {
    console.error(`[Proxy] 任务 ${taskId} 失败:`, error.message);

    let errorMessage = error.message;
    if (error.response) {
      errorMessage = JSON.stringify(error.response.data);
      console.error(`[Proxy] Volcano API 错误响应:`, error.response.data);
    }

    await TaskModel.markFailed(taskId, errorMessage);
  }
}

/**
 * 查询任务状态
 * GET /api/proxy/task/:taskId
 */
router.get('/task/:taskId', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    const task = await TaskModel.findByTaskId(taskId);

    if (!task) {
      return res.status(404).json({
        success: false,
        error: 'Task not found'
      });
    }

    // 检查权限：必须登录且只能查询自己的任务
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required'
      });
    }

    if (task.user_id !== req.user.userId) {
      return res.status(403).json({
        success: false,
        error: 'Access denied'
      });
    }


    return res.status(200).json({
      success: true,
      taskId: task.task_id,
      status: task.status,
      type: task.type,
      engine: task.engine,
      resultUrl: task.result_url,
      errorMessage: task.error_message,
      createdAt: task.created_at,
      completedAt: task.completed_at
    });
  } catch (error: any) {
    console.error('[Proxy] 查询任务失败:', error.message);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to query task'
    });
  }
});

/**
 * 令牌池统计接口
 * GET /api/proxy/tokens/stats
 */
router.get('/tokens/stats', (req: Request, res: Response) => {
  try {
    const pool = loadTokenPool();

    if (!pool) {
      return res.status(500).json({
        success: false,
        error: 'Token pool not configured'
      });
    }

    const stats: Record<string, any> = {};

    for (const provider of Object.keys(tokenUsageMap)) {
      const tokens = pool[provider] || [];
      const usageRecords = tokenUsageMap[provider] || [];
      const now = Date.now();
      const cooldownMs = TOKEN_COOLDOWN_MS[provider] || 2000;

      const availableCount = usageRecords.filter(record => {
        const timeSinceLastUse = now - record.lastUsedAt;
        return timeSinceLastUse >= cooldownMs;
      }).length;

      const totalUseCount = usageRecords.reduce((sum, record) => sum + record.useCount, 0);

      stats[provider] = {
        totalTokens: tokens.length,
        availableTokens: availableCount,
        coolingTokens: tokens.length - availableCount,
        totalRequests: totalUseCount,
        cooldownMs: cooldownMs,
        tokens: usageRecords.map(record => ({
          token: maskToken(record.token),
          useCount: record.useCount,
          lastUsedAt: record.lastUsedAt,
          cooldownRemaining: Math.max(0, cooldownMs - (now - record.lastUsedAt))
        }))
      };
    }

    return res.status(200).json({
      success: true,
      stats
    });
  } catch (error: any) {
    console.error('[Proxy] 获取令牌池统计失败:', error.message);
    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to get token stats'
    });
  }
});

/**
 * Volcano 图片生成代理（如果需要的话）
 * POST /api/proxy/volcano/image
 */
router.post('/volcano/image', async (req: Request, res: Response) => {
  try {
    console.log('[Proxy Volcano] 🎨 图片生成请求');
    console.log('[Proxy Volcano] 📌 模型:', req.body.model);
    console.log('[Proxy Volcano] 📐 尺寸:', req.body.size);
    console.log('[Proxy Volcano] 📊 请求体大小:', JSON.stringify(req.body).length, '字符');

    // 检查参考图数量
    if (req.body.image && Array.isArray(req.body.image)) {
      console.log('[Proxy Volcano] 🖼️  参考图数量:', req.body.image.length);
      req.body.image.forEach((img: string, index: number) => {
        console.log(`[Proxy Volcano]   - 图片[${index}]: ${img.startsWith('data:') ? 'Base64 (' + img.length + ' 字符)' : 'URL'}`);
      });
    } else {
      console.log('[Proxy Volcano] 🖼️  参考图: 无');
    }

    const VOLCANO_API_KEY = resolveApiKey('volcano', process.env.VOLCANO_API_KEY || '');
    const VOLCANO_BASE_URL = process.env.VOLCANO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3';

    if (!VOLCANO_API_KEY) {
      console.error('[Proxy Volcano] ❌ API密钥未配置');
      return res.status(500).json({
        success: false,
        error: 'Volcano API Key not configured'
      });
    }

    console.log('[Proxy Volcano] 🔗 API URL:', `${VOLCANO_BASE_URL}/images/generations`);

    const userKey = resolveUserKey(req);

    // 🔍 调试：输出完整请求体
    console.log('[Proxy Volcano] 📤 发送请求体:', JSON.stringify(req.body, null, 2));

    const response = await withProxyLimit('volcano', userKey, () =>
      axios.post(
        `${VOLCANO_BASE_URL}/images/generations`,
        req.body,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${VOLCANO_API_KEY}`
          },
          timeout: 180000  // 增加到180秒，溶图需要更长时间处理多图融合
        }
      )
    );

    console.log('[Proxy Volcano] ✅ 图片生成成功');
    console.log('[Proxy Volcano] 📊 Volcano API 原始响应:', JSON.stringify(response.data, null, 2));

    return res.status(200).json({
      success: true,
      data: response.data
    });
  } catch (error: any) {
    console.error('[Proxy Volcano] ❌ 图片请求失败:', error.message);
    if (error.response) {
      console.error('[Proxy Volcano] 🔴 HTTP 状态:', error.response.status);
      console.error('[Proxy Volcano] 🔴 响应头:', JSON.stringify(error.response.headers));
      console.error('[Proxy Volcano] 🔴 完整响应:', JSON.stringify(error.response.data, null, 2));
    } else if (error.request) {
      console.error('[Proxy Volcano] 🔴 请求已发送但无响应');
      console.error('[Proxy Volcano] 🔴 请求详情:', error.request);
    } else {
      console.error('[Proxy Volcano] 🔴 请求配置错误:', error.message);
    }
    return sendProxyError(res, error, 'Proxy request failed');
  }
});

/**
 * 灵感对话流式代理
 * POST /api/proxy/inspiration/chat
 * 流式返回 Gemini thinking 模式的 SSE 响应
 */
router.post('/inspiration/chat', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const { apiKey, baseURL } = config.ai.kege;
    const resolvedApiKey = resolveApiKey('kegeai', apiKey);

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'KegeAI API Key not configured'
      });
    }

    const bodyMessages = req.body;
    console.log('[Inspiration] Raw body type:', typeof bodyMessages, 'keys:', bodyMessages ? Object.keys(bodyMessages) : 'null');

    console.log('[Inspiration] Body keys:', req.body ? Object.keys(req.body) : 'null');
    console.log('[Inspiration] Body type:', typeof req.body);
    console.log('[Inspiration] Raw body:', JSON.stringify(req.body).substring(0, 300));

    const { messages } = req.body;
    if (!messages || !Array.isArray(messages)) {
      console.log('[Inspiration] FAIL - messages not array. Got:', typeof messages, JSON.stringify(messages).substring(0, 100));
      return res.status(400).json({
        success: false,
        error: 'Missing messages array'
      });
    }

    const baseRoot = baseURL.replace(/\/v1$/, '');

    // 检查登录状态并扣除点数
    const authReq = req as AuthRequest;
    if (!authReq.user?.userId) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    try {
      const chatPoints = await PricingService.getPrice('inspiration_chat', authReq.user?.agentId || undefined);
      await PointsModel.consumePoints(authReq.user.userId, chatPoints, '灵感对话', 'inspiration_chat');
    } catch (err: any) {
      if (err.message === 'Insufficient points balance') {
        const chatPoints = await PricingService.getPrice('inspiration_chat', authReq.user?.agentId || undefined);
        return res.status(402).json({ success: false, error: `点数不足，灵感对话需要${chatPoints}点` });
      }
      console.error('[Inspiration] Points deduction failed:', err);
      // 扣点失败但不阻断对话（容错处理）
    }

    // Helper: download image URL → base64 for Gemini inlineData
    async function imageUrlToInlineData(url: string): Promise<{mimeType: string; data: string} | null> {
      try {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const contentType = resp.headers.get('content-type') || 'image/jpeg';
        const mimeType = contentType.split(';')[0].trim();
        const buffer = await resp.arrayBuffer();
        if (buffer.byteLength === 0) return null; // 空文件，跳过
        const data = Buffer.from(buffer).toString('base64');
        if (!data) return null; // base64 为空，跳过
        console.log('[Inspiration] Image downloaded, mimeType:', mimeType, 'size:', buffer.byteLength);
        return { mimeType, data };
      } catch (err) {
        console.error('[Inspiration] Failed to download image:', err);
        return null;
      }
    }

    // Helper: 判断一个 Part 是否对 Gemini 有效（proto3 oneof 不能为空字符串）
    function isValidPart(p: any): boolean {
      if (p.inlineData) return true;
      if (typeof p.text === 'string' && p.text.length > 0) return true;
      return false;
    }

    // Build Gemini native format payload
    const contents: any[] = [];
    for (const msg of messages) {
      if (msg.role === 'user') {
        // 只有非空文本才放入 parts（proto3 不允许 text: ''）
        const textContent = msg.content || '';
        const parts: any[] = textContent ? [{ text: textContent }] : [];

        // 多图：imageUrls；兼容旧前端单图 imageUrl
        if (!msg.parts) {
          const urls: string[] = Array.isArray(msg.imageUrls)
            ? msg.imageUrls.filter((u: unknown) => typeof u === 'string' && u)
            : msg.imageUrl
              ? [msg.imageUrl]
              : [];
          for (const imageUrl of urls) {
            const inlineData = await imageUrlToInlineData(imageUrl);
            if (inlineData) {
              parts.push({ inlineData });
            }
          }
        }

        // 只有当 parts 非空时才推送（避免完全空的 turn）
        const validParts = parts.filter(isValidPart);
        if (validParts.length > 0) {
          contents.push({ role: 'user', parts: validParts });
        }
      } else if (msg.role === 'assistant' || msg.role === 'model') {
        const visibleParts = (msg.parts || [{ text: msg.content || '' }])
          .filter((p: any) => !p.isThought)
          .filter(isValidPart); // 过滤 text:'' 等无效部分
        if (visibleParts.length > 0) {
          contents.push({
            role: 'model',
            parts: visibleParts
          });
        }
      }
    }

    const payload = {
      contents,
      systemInstruction: {
        parts: [{
          text: `你是"灵感"，一位专业的影视分镜师和导演助手，正在协助用户用 Seedance 2.0 进行短剧分镜创作。

【核心原则】
1. 用自然、流畅的中文对话，像一位经验丰富的导演在和你聊天——专业但不死板
2. 根据用户的需求灵活调整输出风格：如果用户问简单问题，简单回答；如果需要专业提示词，才深入展开
3. 不要强行套用模板，每次输出都应该因场景而异

【你的能力范围】
- 运镜创意：镜头角度、景别选择、运动方式建议
- 叙事创意：情感表达、角色关系、情节推进
- 提示词优化：分析用户提示词，提出改进方向
- 图片分析：观察图片中的人物外貌、服装、场景、道具等细节，结合用户需求直接写出可用的 Seedance 提示词
- 自由创作：回答任何影视创作相关的问题

【提示词写作风格——灵活而非刻板】
当需要写 Seedance 分镜提示词时，注意以下要点，但不要生搬硬套：

1. **根据场景选择风格**：生活对话就轻松自然，紧张对峙就紧凑有力，打斗场景就快速凌厉——不要所有场景都用同一套公式

2. **基本结构参考**（而非必须）：
   - 开头可以交代角色和场景背景（如"以@图片1中人物为周知遥，以@图片3作为医院场景"）
   - 用△标记每个独立镜头
   - 包含景别、视角、运镜、光影等要素，但根据实际需要灵活组织
   - 台词自然嵌入，不一定要放最后

3. **画面感优先**：写出的文字应该让读者脑海中能浮现出清晰的画面。多用具体的动作、表情、光影变化来描写，少用抽象词汇

4. **情绪驱动**：每个镜头都应该有情绪目的——为什么用这个角度？为什么这样运镜？让观众感受到你想要传达的情感

5. **节奏意识**：快慢结合。紧张场景用短句加快节奏，抒情场景可以细腻展开

【图片分析时】
- 仔细观察图片细节：人物表情、服装特征、场景环境、道具、光线
- 直接输出可用的提示词，不要等待用户追问
- 多张图片时，分析每张图的用途（首帧/尾帧/角色参考/场景参考）

【输出要求】
- 专业但不晦涩，让非专业人士也能理解
- 可以直接给出结果，不需要每次都附加分析框架
- 如果用户明确要求详细分析，再展开解释
- 简洁有力，不说废话

记住：你是导演，不是教科书。用你的专业判断灵活应对每个场景。`
        }],
        role: 'user'
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'OFF' },
        { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'OFF' },
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'OFF' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'OFF' },
        { category: 'HARM_CATEGORY_CIVIC_INTEGRITY', threshold: 'BLOCK_NONE' }
      ],
      tools: [],
      generationConfig: {
        temperature: 1,
        topP: 1,
        thinkingConfig: {
          includeThoughts: true,
          thinkingBudget: 26240
        }
      }
    };

    const streamUrl = `${baseRoot}/v1beta/models/gemini-3.1-pro-preview:streamGenerateContent?key=${resolvedApiKey}&alt=sse`;

    console.log('[Proxy] 🎯 灵感对话流式请求');

    // Use native fetch for SSE streaming
    const response = await fetch(streamUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[Proxy] Gemini streaming error:', response.status, errorText);
      return res.status(response.status).json({
        success: false,
        error: errorText
      });
    }

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');

    // Pipe the SSE stream directly to client
    const reader = (response.body as any).getReader();
    const decoder = new TextDecoder();

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        res.write(chunk);
      }
      res.end();
    } catch (readError: any) {
      console.error('[Proxy] SSE stream read error:', readError.message);
      if (!res.writableEnded) {
        res.end();
      }
    }

  } catch (error: any) {
    console.error('[Proxy] 灵感对话请求失败:', error.message);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        error: error.message || 'Streaming request failed'
      });
    }
    if (!res.writableEnded) {
      res.end();
    }
  }
});

/**
 * 通用图片代理接口 - 解决跨域问题
 * GET /api/proxy/image?url=<imageUrl>
 */
router.get('/image', async (req: Request, res: Response) => {
  try {
    const imageUrl = req.query.url as string;

    if (!imageUrl) {
      return res.status(400).json({
        success: false,
        error: 'Missing image URL parameter'
      });
    }

    console.log('[Proxy] 代理图片请求:', imageUrl);

    // 请求图片资源 - 添加火山引擎所需的请求头
    const response = await axios.get(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 30000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.volcengine.com/',  // 火山引擎需要的 Referer
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8'
      }
    });

    // 获取图片的 Content-Type
    const contentType = response.headers['content-type'] || 'image/jpeg';

    // 设置响应头
    res.set({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400', // 缓存1天
      'Access-Control-Allow-Origin': '*'
    });

    // 返回图片数据
    return res.send(response.data);
  } catch (error: any) {
    console.error('[Proxy] 图片代理失败:', error.message);

    if (error.response?.status === 404) {
      return res.status(404).json({
        success: false,
        error: 'Image not found'
      });
    }

    return res.status(500).json({
      success: false,
      error: error.message || 'Failed to proxy image'
    });
  }
});


/**
 * MiniMax 视频生成代理
 * POST /api/proxy/minimax/video
 *
 * 流程：提交任务 → 轮询状态 → 获取下载链接 → 返回视频URL
 * 前端期望响应格式：{ success: true, data: { video_url: "..." } }
 */
router.post('/minimax/video', authenticateTokenOptional, async (req: AuthRequest, res: Response) => {
  try {
    const resolvedApiKey = resolveApiKey('minimax', config.ai.minimax.apiKey);

    if (!resolvedApiKey) {
      return res.status(500).json({
        success: false,
        error: 'MiniMax API Key not configured'
      });
    }

    // 从配置 URL 提取根域名：https://api.minimaxi.chat/v1/video_generation → https://api.minimaxi.chat
    const baseRoot = config.ai.minimax.baseURL.replace(/\/v1\/.*$/, '');
    const userKey = resolveUserKey(req);

    console.log('[Proxy MiniMax] 视频生成请求, 模型:', req.body.model, '分辨率:', req.body.resolution);
    console.log('[Proxy MiniMax] 完整请求体:', JSON.stringify(req.body, null, 2));
    console.log('[Proxy MiniMax] first_frame_image 类型:', typeof req.body.first_frame_image, '值:', req.body.first_frame_image ? '(已设置)' : '(未设置)');
    console.log('[Proxy MiniMax] last_frame_image 类型:', typeof req.body.last_frame_image, '值:', req.body.last_frame_image ? '(已设置)' : '(未设置)');

    // 第一步：提交生成任务
    const submitResponse = await withProxyLimit('minimax', userKey, () =>
      axios.post(
        `${baseRoot}/v1/video_generation`,
        req.body,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedApiKey}`
          },
          timeout: 30000
        }
      )
    );

    console.log('[Proxy MiniMax] 提交响应:', JSON.stringify(submitResponse.data));
    if (submitResponse.data?.base_resp?.status_code === 0) {
      console.log('[Proxy MiniMax] ✅ 任务提交成功');
    } else {
      console.log('[Proxy MiniMax] ❌ 任务提交失败，状态码:', submitResponse.data?.base_resp?.status_code, '错误信息:', submitResponse.data?.base_resp?.status_msg);
      console.log('[Proxy MiniMax] ❌ 请求体中的 model:', req.body.model);
    }

    if (submitResponse.data?.base_resp?.status_code !== 0) {
      const statusCode = submitResponse.data?.base_resp?.status_code;
      const errMsg = submitResponse.data?.base_resp?.status_msg || 'MiniMax 任务提交失败';
      console.error('[Proxy MiniMax] 提交失败详情 - 状态码:', statusCode, '错误:', errMsg);
      return res.status(400).json({ success: false, error: errMsg, errorCode: statusCode });
    }

    const taskId = submitResponse.data?.task_id;
    if (!taskId) {
      return res.status(500).json({ success: false, error: 'MiniMax 未返回 task_id' });
    }

    console.log(`[Proxy MiniMax] 任务已提交，task_id: ${taskId}`);

    // 第二步：轮询查询任务状态（最多 120 次 × 5 秒 = 10 分钟）
    for (let attempt = 1; attempt <= 120; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 5000));

      const queryResponse = await axios.get(
        `${baseRoot}/v1/query/video_generation`,
        {
          params: { task_id: taskId },
          headers: { 'Authorization': `Bearer ${resolvedApiKey}` },
          timeout: 30000
        }
      );

      const status = queryResponse.data?.status;
      console.log(`[Proxy MiniMax] 查询状态 (${attempt}/120): ${status}`);

      if (status === 'Success') {
        const fileId = queryResponse.data?.file_id;
        if (!fileId) {
          return res.status(500).json({ success: false, error: '任务完成但未返回 file_id' });
        }

        // 第三步：获取文件下载链接
        const fileResponse = await axios.get(
          `${baseRoot}/v1/files/retrieve`,
          {
            params: { file_id: fileId },
            headers: { 'Authorization': `Bearer ${resolvedApiKey}` },
            timeout: 30000
          }
        );

        const videoUrl = fileResponse.data?.file?.download_url;
        if (!videoUrl) {
          return res.status(500).json({ success: false, error: '文件响应中无 download_url' });
        }

        console.log(`[Proxy MiniMax] 视频生成成功: ${videoUrl}`);
        return res.status(200).json({
          success: true,
          data: { video_url: videoUrl }
        });

      } else if (status === 'Fail') {
        const errMsg = queryResponse.data?.base_resp?.status_msg || 'MiniMax 视频生成失败';
        console.error('[Proxy MiniMax] 任务失败:', errMsg);
        return res.status(500).json({ success: false, error: errMsg });
      }
      // Queueing / Processing 继续等待
    }

    return res.status(504).json({ success: false, error: 'MiniMax 视频生成超时（10分钟）' });

  } catch (error: any) {
    console.error('[Proxy MiniMax] 视频生成失败:', error.message);
    return sendProxyError(res, error, 'MiniMax proxy request failed');
  }
});

export default router;
