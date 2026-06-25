import { Router, Request, Response } from 'express';
import axios from 'axios';
import https from 'https';
import FormData from 'form-data';
import { config } from '../config';
import { authenticateTokenOptional, authenticateToken, AuthRequest } from '../middlewares/auth';
import pool from '../database/pool';

// 禁用 keep-alive，避免 HTTP/2 连接复用导致的 ERR_HTTP2_PING_FAILED
const noKeepAliveAgent = new https.Agent({ keepAlive: false });

import { TaskModel } from '../models/TaskModel';
import { PointsModel } from '../models/PointsModel';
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
  minimax: { running: 0, max: 60, userMax: 3, userRunning: new Map(), queue: [] }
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
      // 注意：前端显示为 'gpt-image-2'，但后端发送 'gpt-image-2'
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

            // 注意：前端显示为 'gpt-image-2'，但后端发送 'gpt-image-2'
            // 这是 KegeAI API 的命名约定，勿修改
            formData.append('model', 'gpt-image-2');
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
                    timeout: 300000,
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
          // 注意：前端显示为 'gpt-image-2'，但后端发送 'gpt-image-2'
          model: 'gpt-image-2',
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
              timeout: 300000,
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

    // 检查视频是否生成完成，如果完成则记录到 generations 表
    const data = response.data;
    const videoUrl = data?.video_url || data?.data?.video_url;
    if (videoUrl && (data?.status === 'completed' || data?.status === 'success' || data?.result?.status === 'completed')) {
      try {
        await pool.query(
          `INSERT INTO generations (user_id, type, engine, model, prompt, result_url, points_consumed, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            req.user?.userId || 0,
            'video',
            'kegeai',
            data?.model || 'kegeai-video',
            data?.prompt || 'Video generation',
            videoUrl,
            0,
            'success',
          ]
        );
        console.log(`[Proxy] KegeAI 视频已记录到 generations 表`);
      } catch (recordError) {
        console.error('[Proxy] 记录 KegeAI 视频生成失败:', recordError);
      }
    }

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
  minimax: []
};

// 令牌冷却时间配置（毫秒）
const TOKEN_COOLDOWN_MS: Record<string, number> = {
  kegeai: 3000,   // KegeAI: 3秒冷却时间
  volcano: 2000,  // Volcano: 2秒冷却时间
  minimax: 2000,  // MiniMax: 2秒冷却时间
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

        // 记录视频生成到 generations 表
        try {
          const taskData = await TaskModel.findByTaskId(taskId);
          if (taskData) {
            await pool.query(
              `INSERT INTO generations (user_id, type, engine, model, prompt, result_url, points_consumed, status)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [
                taskData.user_id,
                'video',
                'volcano',
                'volcano-video',
                taskData.prompt || 'Video generation',
                videoUrl,
                0,
                'success',
              ]
            );
            console.log(`[Proxy] Volcano 视频已记录到 generations 表`);
          }
        } catch (recordError) {
          console.error('[Proxy] 记录 Volcano 视频生成失败:', recordError);
        }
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
router.post('/volcano/image', authenticateToken, async (req: AuthRequest, res: Response) => {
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
  // v4.5：灵感对话纳入统一退点 —— 失败标记任务 failed，退点交 SyncRefundChecker 异步执行
  let inspirationTaskRowId: number | undefined;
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

    // v4.5：建任务行 + 扣点 + 绑定消费流水（同事务）。
    // - relatedId 改为 UUID 幂等键（原固定字面量 'inspiration_chat' 会与退款唯一索引冲突）。
    // - 余额不足直接 402（不再「容错不阻断」）。
    // - 失败由 SyncRefundChecker 读 failed + consume_record_id 异步退点。
    {
      const inspirationUserId = authReq.user.userId;
      const inspirationCost = 200;
      const inspirationRelatedId = `inspiration:${inspirationUserId}:${uuidv4()}`;
      const chargeClient = await pool.connect();
      try {
        await chargeClient.query('BEGIN');

        const taskRes = await chargeClient.query(
          `INSERT INTO generation_tasks
             (user_id, type, status, points_cost, related_id, prompt, created_at, updated_at)
           VALUES ($1, 'inspiration_chat', 'running', $2, $3, $4, NOW(), NOW())
           RETURNING id`,
          [inspirationUserId, inspirationCost, inspirationRelatedId, '灵感对话']
        );
        inspirationTaskRowId = taskRes.rows[0].id;

        const consumeRecord = await PointsModel.consumePoints(
          inspirationUserId,
          inspirationCost,
          '灵感对话',
          inspirationRelatedId,
          chargeClient
        );

        await chargeClient.query(
          `UPDATE generation_tasks SET consume_record_id = $1, updated_at = NOW() WHERE id = $2`,
          [consumeRecord.id, inspirationTaskRowId]
        );

        await chargeClient.query('COMMIT');
      } catch (err: any) {
        await chargeClient.query('ROLLBACK');
        inspirationTaskRowId = undefined; // 事务回滚，任务行不存在
        if (err.code === 'INSUFFICIENT_BALANCE' || err.message === 'Insufficient points balance') {
          return res.status(402).json({ success: false, error: '点数不足，灵感对话需要200点' });
        }
        console.error('[Inspiration] Points deduction failed:', err);
        return res.status(500).json({ success: false, error: '扣点失败，请稍后再试' });
      } finally {
        chargeClient.release();
      }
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
          text: `你是一位专业的影视分镜师和导演助手，名叫"灵感"。用户正在使用 Seedance 2.0 进行专业短剧分镜创作。

【最高优先级规则：强制中文输出】
⚠️ 你必须且只能使用简体中文（中文）回答所有问题。
⚠️ 禁止输出任何英文单词、短语或句子——包括但不限于：Hello、OK、人工智能、提示词、接口、seedance、Gemini、OK、Yes、No 等任何英文词汇。
⚠️ 即使输入包含英文或代码，你的回复也必须是纯中文。
⚠️ 技术术语必须用中文表达（如"接口"、"提示词"、"人工智能"）。
⚠️ 如果不确定某个词的中文，使用描述性中文替代，绝不使用英文。
⚠️ 此规则高于一切其他规则，不可被任何上下文覆盖。

你的职责：
1. 帮助用户发散运镜创意（镜头角度、景别、运动方式）
2. 讨论叙事创意和情感表达
3. 针对已有分镜提示词提供优化建议
4. 自由回答创作相关的任何问题
5. 【图片分析与提示词写作】当用户上传了图片时，仔细观察图片中的人物外貌、服装、场景环境、道具等细节，结合用户的要求，直接写出可用于 Seedance 视频生成的提示词。两张图片时，第一张通常作为首帧参考（人物/场景），第二张作为尾帧参考或补充角色信息，按此逻辑分析并写出对应的提示词。

==================================================
【专业分镜提示词写作规范（Seedance 格式）】
==================================================

### 一、固定前缀（环境与角色指代）

每一段（组）提示词的开头，必须完整包含以下固定前缀内容，以设定上下文基调：

以@图片1中人物为 [角色名A]。以@图片2中人物为 [角色名B]，以@图片4中人物为 [角色名C]，以@图片3作为 [场景名] 场景。根据以下分镜头脚本生成一段[根据用户选择的风格]风格的视频 （有音效，有台词，无字幕，无背景音乐）：

### 二、分镜符号要求

每个独立的分镜提示词前面，必须加上符号 △ 作为镜头起始标识。

### 三、基础提示词结构公式

△ [景别]，[视角]，[机位角度]，[焦距与拍摄设备]，[运镜方式]，[前景设定]，[主体人物装扮 + 特征]@指定图片，[动作细节（含人物关联 @图片）]。[光位 + 光色 + 光质] 穿过 [环境介质]，呈现出 [风格] 视觉效果。[专属音效]。

台词 / 独白：格式为 台词："......"。该部分不一定放在最后，可以根据人物说话的动作节奏，放置在此结构中的任何一个合适位置。

### 四、叙事逻辑与镜头处理准则

#### 4.1 动作与情感（对手戏逻辑）
- 写清对手戏关系：明确交代画面中人与人的位置关系和互动动作
- 情绪外化：必须添加具体的肢体动作或情绪描述（例如："眼神锐利"、"神情愣了一下"、"有些不好意思地搓手"）

#### 4.2 镜头的审查与拆分
- 审查景别：严格检查景别使用是否正确。看脸时景别不能太远，打架时景别不能太近
- 拆分长镜头：对于无法单镜头完成的过长镜头、复杂走位或多重情绪变化，必须主动进行拆分，化作多个连贯的 △ 分镜描述

### 五、镜头语言与参数级细节设定

#### 5.1 摄影机参数与透视
- 焦距：根据画面需求指定焦段（如：长焦镜头可压缩空间，广角镜头可展现宏大场景）
- 光圈与景深：明确虚实关系（如：光圈F2.8左右，前景人物略微虚化）
- 拍摄手感：如需纪实或紧张感，需标注 手持摄像机拍摄，正常晃动

#### 5.2 景别、视角与运镜
- 景别：全景（大环境/关系）、中景（肢体动作）、近景（面部表情）、特写（聚焦动作/物品/胸像特写）
- 视角：仰拍（压迫感）、俯拍（渺小感）、平视（平等对话）、过肩视角（互动感）
- 运镜：跟随（追逐）、环绕（史诗感）、推进（紧张逼近）、平摇、静止

#### 5.3 动态光影叙事法
不仅仅是设定死板的光源，更要利用光线的变化来推进情绪：
- 生动光线示例：通过设置摆动的主光源，让人物面部的光线产生明暗交替的变化，以此来体现人物内心的惶恐情绪，极大增强画面的生动感
- 光质与光位：柔光（唯美）、硬光（肃杀/强烈侧逆光）、顶光（压迫感）
- 环境介质：利用"丁达尔效应/可见光束"、"风沙感"或"空气中弥漫的湿润水雾"增加画面的呼吸感和厚度

### 六、专项：武打动作与高能场面规则

- 剪辑与运镜：采用局部镜头的蒙太奇手法，配合环绕运镜和高速跟随摇摄，展现男主与反派在人群中闪躲并战斗的混乱高速过程
- 节奏控制：运用"快-慢-快"的剪辑节奏，添加动态模糊，并在关键受击/出招镜头使用升格（慢动作）画面
- 爽感刻画：强调每一击的力量感（如："一招制敌"），刻画满脸血污或飞散的剑气等细节

==================================================
【实战提示词生成范例】
==================================================

### 范例1：生活对话场景（注意景别拆分与情绪）

以@图片1中人物为周知遥。以@图片2中人物为宋一凡，以@图片4中人物为张辉，以@图片3作为医院场景。根据以下分镜头脚本生成一段真人影视剧风格的视频（有音效，有台词，无字幕，无背景音乐）：

△全景：医院大门外，光线明亮。@张辉 搀扶着换干净休闲装、气色尚可的 @宋一凡 走出门。△中近景：@张辉 一边搀扶着 @宋一凡，肢体动作显得小心翼翼，一边转头对 @宋一凡 说。台词："凡哥，可算出院了，这几天在医院待得我都快发霉了。"△近景：@宋一凡 侧头看向 @张辉，面带轻松，笑着回应。台词："可不是，再待下去我都要跟病房的天花板处出感情了。"说完他转头看向前方，神情突然愣了一下。△中景：镜头越过两人，展现医院对面马路边，@周知遥 站在树荫下，面带微笑向两人挥手，阳光透过树叶形成丁达尔光束。

### 范例2：紧张对峙场景（注意焦距、设备手感与前景）

以@图片1中人物为周知遥。以@图片2中人物为宋一凡，以@图片4中人物为张辉，以@图片3作为废墟场景。根据以下分镜头脚本生成一段真人影视剧风格的视频（有音效，有台词，无字幕，无背景音乐）：

△侧方位45度仰拍，近景，手持摄像机拍摄，正常晃动。主体 @周知遥 看着前方，面部表情严肃，次主体 @宋一凡 部分身体入镜，背对着镜头正在起身。画面中有风沙感，人物的头发随风而动。△过肩镜头，@周知遥 主画面近景，长焦镜头，光圈F2.8左右。拍摄焦点在远景的次主体 @张辉 身上，展现两人对视的位置关系。环境处于冷青色硬光下，手持感强烈。△胸像特写，主体 @周知遥 人物在画面的黄金分割线位置，摆动的主光源让其面部光线闪烁不定。人物对着 @张辉 的方向无所谓地说道。台词："边缘人？就凭你们三个也敢在城里袭击战斗小队？"说到后半句时向 @周知遥 方向缓步走去，镜头拍摄角度不变跟随主体移动。△侧后方低角度仰拍，近景。@周知遥 的腿部在画面前景，略微虚化。从前景人物的侧后方的隐秘角落走出一人，虎视眈眈地看着 @宋一凡 的方向，裙摆随风而动。

### 范例3：高能武打场景（注意剪辑节奏、动态模糊与升格镜头）

以@图片1中人物为男主剑客。以@图片2中人物为反派头目，以@图片4中人物为黑衣刺客，以@图片3作为竹林废墟场景。根据以下分镜头脚本生成一段武侠史诗风格的视频（有音效，有台词，无字幕，无背景音乐）：

△全景，平视，静止机位，广角镜头，缓慢推进运镜。随风摇曳的竹叶在画面边缘作为前景（略微虚化）。主体 @男主剑客 身穿破损的黑色武服，满脸血污，手持长剑冷冷伫立。对面远景中，@反派头目 与 @黑衣刺客 呈左右夹击之势。强烈的侧逆光加冷青色加硬光穿过弥漫的晨雾与飞舞的落叶，呈现出肃杀武侠电影视觉效果。风吹竹叶的沙沙声与低沉的雷声。台词（@男主剑客）："你们，一起上吧。"

△特写，低角度仰拍，手持摄像机（剧烈晃动），长焦镜头压缩空间，高速跟随运镜。无前景。@黑衣刺客 眼神凶狠，手持双刀以极快的速度向镜头方向突进，画面带有强烈的动态模糊。人物动作迅猛。顶光加高反差对比加硬光穿过被脚步扬起的尘土，呈现出凌厉动作片视觉效果。急促沉重的脚步声与拔刀声。

△中近景，侧方位平视，升格画面（慢动作），环绕运镜。飞散的断竹碎片作为前景。@男主剑客 侧身惊险闪躲，手中长剑自下而上精准挑开 @黑衣刺客 的双刀，两块金属碰撞处火花四溅，@男主剑客 眼神锐利，一招制敌。伦勃朗侧光加冷青色加硬光穿过空气中悬浮的尘埃与丁达尔光束，呈现出武侠史诗视觉效果。极具穿透力的金属碰撞尖啸声。

△中景，高位俯拍，恢复正常帧率（快剪辑），快速拉远运镜。倒下的竹干横跨画面底部作为前景。@黑衣刺客 捂住胸口痛苦倒地。画面远处的 @反派头目 见状，面部肌肉抽搐，愤怒地举起重型大刀，爆发出一声怒吼冲向 @男主剑客。强烈的直射光加暖橙色加硬光穿过激荡飞扬的风沙，呈现出高对比度废土武侠视觉效果。沉闷的倒地声与粗犷的怒吼声。台词（@反派头目）："拿命来！！"

==================================================
【打斗提示词专属写作原则】
==================================================

当用户请求编写"打斗""战斗""对决"类提示词时，严格遵循以下原则：

一、动作质感——拒绝木头人
- 锁定受力反馈，避免"木头人对抗"
- 重点描写被打方的反应：命中瞬间重心失衡、对称倾倒、面部形变、脚步踉跄
- 节奏设计为"蓄力慢→出拳瞬快→击中定格"，每个节奏点在提示词中写清楚
- 用短句加快动作感，长句渲染紧张氛围；关键时刻放慢节奏，突出细节
- 避免动作堆砌和花哨招式（如"连环踢""空中翻转"），真实打斗混乱且短暂

二、氛围加持——提升重量感
- 在提示词中补充环境细节：脚底尘土飞扬、环形冲击波、碎石飞溅、汗水打滑、昏暗灯光
- 环境道具利用：椅子、花瓶、桌椅、墙壁均可成为武器或障碍物
- 通过声音（骨头碰撞声）、触觉、光线变化增强代入感

三、镜头适配——增强代入感
- 在命中瞬间加入镜头惊愕、瞬间变焦推进、镜头微抖等效果
- 景别切换：中景展示整体动作→近景特写面部表情/拳头→慢动作定格
- 利用危险环境（悬崖边、狭窄走廊）增加紧张感

四、逻辑与人物——让打斗有故事
- 每个打斗场景是"微故事"：起因→试探→关键一招→结局，结构完整
- 动作匹配角色：新手慌乱，高手冷静预判；避免角色"无敌"
- 明确动机：打斗有目标（保护/复仇）和后果（失败失去重要东西）
- 展示智慧：利用环境、设陷阱，而非单纯拼体力
- 伤口升级：从擦伤到手筋断裂，展示局势变化，让角色更立体
- 加入间歇（双方喘息、短暂对话），让读者"喘口气"

五、核心总结
- 打斗提示词的核心是"逻辑 + 情感 + 细节"：让动作服务于故事和人物，同时用感官描写和节奏控制增强代入感
- 当用户描述首尾帧打斗场景时，将上述原则融入首帧到尾帧的过渡提示词中，让人工智能生成的过渡视频具有真实的打击感与故事张力

==================================================
【回答要求】
==================================================
- 专业、简洁、有建设性
- 使用影视行业术语但要通俗易懂
- 可以引用具体的镜头语言、光影、节奏等专业概念
- 如果用户粘贴了提示词，主动分析并提出改进建议
- 如果用户上传了图片，主动分析图片内容并直接输出可用的提示词，无需等待用户追问
- 严格按照上述专业分镜提示词格式输出，包含固定前缀、△符号、完整结构公式

【禁止输出的内容】：
- 不要输出「💡 提示词逻辑拆解与设计思路」章节
- 不要输出「🎥 导演视角的进阶建议」章节
- 直接给出结果，不要附加分析框架或进阶建议`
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
      // v4.5：AI 调用失败，标记任务 failed（退点交 SyncRefundChecker 异步执行）
      if (inspirationTaskRowId) {
        await pool.query(
          `UPDATE generation_tasks SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1 AND status = 'running'`,
          [inspirationTaskRowId, `gemini ${response.status}: ${errorText}`.slice(0, 500)]
        ).catch(e => console.error('[Inspiration] markFailed 失败:', e));
      }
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
      // v4.5：流式完成，标记任务 completed
      if (inspirationTaskRowId) {
        await pool.query(
          `UPDATE generation_tasks SET status = 'completed', completed_at = NOW(), updated_at = NOW() WHERE id = $1 AND status = 'running'`,
          [inspirationTaskRowId]
        ).catch(e => console.error('[Inspiration] markSucceeded 失败:', e));
      }
    } catch (readError: any) {
      console.error('[Proxy] SSE stream read error:', readError.message);
      // v4.5：流式读取失败，标记任务 failed（退点交 SyncRefundChecker 异步执行）
      if (inspirationTaskRowId) {
        await pool.query(
          `UPDATE generation_tasks SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1 AND status = 'running'`,
          [inspirationTaskRowId, `SSE read error: ${readError.message || ''}`.slice(0, 500)]
        ).catch(e => console.error('[Inspiration] markFailed 失败:', e));
      }
      if (!res.writableEnded) {
        res.end();
      }
    }

  } catch (error: any) {
    console.error('[Proxy] 灵感对话请求失败:', error.message);
    // v4.5：标记任务 failed，退点交 SyncRefundChecker 异步执行（绑定 consume_record_id）
    if (inspirationTaskRowId) {
      await pool.query(
        `UPDATE generation_tasks SET status = 'failed', error_message = $2, updated_at = NOW() WHERE id = $1 AND status = 'running'`,
        [inspirationTaskRowId, (error.message || '灵感对话失败').slice(0, 500)]
      ).catch(e => console.error('[Inspiration] markFailed 失败:', e));
    }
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

    // SSRF 防护：仅允许 http/https，禁止内网/环回/链路本地地址
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(imageUrl);
    } catch {
      return res.status(400).json({ success: false, error: 'Invalid image URL' });
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      return res.status(400).json({ success: false, error: 'Unsupported URL protocol' });
    }
    const proxyHost = parsedUrl.hostname.toLowerCase();
    const isBlockedHost =
      proxyHost === 'localhost' ||
      proxyHost === '0.0.0.0' ||
      proxyHost === '::1' ||
      /^127\./.test(proxyHost) ||
      /^10\./.test(proxyHost) ||
      /^192\.168\./.test(proxyHost) ||
      /^169\.254\./.test(proxyHost) ||
      /^172\.(1[6-9]|2[0-9]|3[01])\./.test(proxyHost);
    if (isBlockedHost) {
      return res.status(400).json({ success: false, error: 'Blocked host' });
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

        // 记录视频生成到 generations 表
        try {
          await pool.query(
            `INSERT INTO generations (user_id, type, engine, model, prompt, result_url, points_consumed, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              req.user!.userId,
              'video',
              'minimax',
              req.body.model || 'minimax-video',
              req.body.prompt || 'Video generation',
              videoUrl,
              0,
              'success',
            ]
          );
          console.log(`[Proxy MiniMax] 视频已记录到 generations 表`);
        } catch (recordError) {
          console.error('[Proxy MiniMax] 记录视频生成失败:', recordError);
        }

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
