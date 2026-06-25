/**
 * API代理路由增强版
 * 集成请求队列和Rate Limiting
 *
 * 改进：
 * 1. 使用 userRequestQueue 确保同一用户请求串行
 * 2. 使用 rateLimiter 防止请求过于频繁
 * 3. 添加详细的日志记录
 * 4. 保留原有的令牌池功能
 */

import { Router, Request, Response } from 'express';
import axios from 'axios';
import { config } from '../config';
import { authenticateTokenOptional, AuthRequest } from '../middlewares/auth';
import { aiRateLimit } from '../middlewares/rateLimiter';
import { userRequestQueue } from '../utils/requestQueue';
import { TaskModel } from '../models/TaskModel';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

const TOKEN_POOL_PATH = process.env.TOKEN_POOL_PATH || '/www/wwwroot/dazzling-star/server/tokenConfig.cjs';

/**
 * 获取用户标识
 */
function resolveUserKey(req: AuthRequest | Request): string {
  const authReq = req as AuthRequest;
  if (authReq.user?.userId) {
    return String(authReq.user.userId);
  }
  return req.ip || 'unknown';
}

/**
 * 发送代理错误响应
 */
function sendProxyError(res: Response, error: any, fallbackMessage: string) {
  console.error('[Proxy] ❌ 错误:', error.message || fallbackMessage);

  if (error?.response) {
    return res.status(error.response.status).json({
      success: false,
      error: error.response.data
    });
  }

  return res.status(500).json({
    success: false,
    error: fallbackMessage
  });
}

/**
 * 从令牌池获取API密钥
 */
function getApiKeyFromPool(provider: string): string | null {
  try {
    delete require.cache[require.resolve(TOKEN_POOL_PATH)];
    const tokenConfig = require(TOKEN_POOL_PATH);

    const providerConfig = tokenConfig[provider];
    if (!providerConfig || !providerConfig.tokens || providerConfig.tokens.length === 0) {
      console.warn(`[Proxy] ⚠️  ${provider} 令牌池为空`);
      return null;
    }

    // 轮询选择令牌
    const index = Math.floor(Math.random() * providerConfig.tokens.length);
    const token = providerConfig.tokens[index];

    console.log(`[Proxy] 🔑 使用 ${provider} 令牌池 (索引: ${index}/${providerConfig.tokens.length})`);
    return token;
  } catch (error: any) {
    console.error(`[Proxy] ❌ 读取令牌池失败:`, error.message);
    return null;
  }
}

// ==================== KegeAI 代理路由 ====================

/**
 * KegeAI 图片生成代理
 * 应用限流 + 队列
 */
router.post('/api/proxy/kegeai/image', authenticateTokenOptional, aiRateLimit, async (req: Request, res: Response) => {
  const userId = resolveUserKey(req);
  const { model, prompt, numberOfImages, aspectRatio, imageSize, referenceImages, contents, generationConfig } = req.body;

  console.log(`[Proxy] 📥 KegeAI图片请求 - 用户: ${userId}, 模型: ${model}`);

  try {
    // 使用队列确保串行执行
    const result = await userRequestQueue.enqueue(userId, 'image', async () => {
      const apiKey = getApiKeyFromPool('kegeai');
      if (!apiKey) {
        throw new Error('KegeAI API密钥不可用');
      }

      // Gemini原生API
      if (model.includes('gemini')) {
        const url = `https://api.kegeai.top/v1beta/models/${model}:generateContent?key=${apiKey}`;

        const response = await axios.post(url, {
          contents: contents || [{ parts: [{ text: prompt }] }],
          generationConfig: generationConfig || {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio: aspectRatio || '1:1' }
          }
        }, {
          headers: { 'Content-Type': 'application/json' },
          timeout: 120000
        });

        return response.data;
      }

      // 标准图片生成API
      const response = await axios.post('https://api.kegeai.top/v1/images/generations', {
        model,
        prompt,
        n: numberOfImages || 1,
        size: imageSize || '1024x1024',
        response_format: 'b64_json',
        ...(referenceImages && referenceImages.length > 0 && {
          reference_images: referenceImages
        })
      }, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 120000
      });

      return response.data;
    });

    console.log(`[Proxy] ✅ KegeAI图片生成成功 - 用户: ${userId}`);
    res.json(result);
  } catch (error: any) {
    sendProxyError(res, error, 'KegeAI图片生成失败');
  }
});

/**
 * KegeAI 视频创建代理
 */
router.post('/api/proxy/kegeai/video/create', authenticateTokenOptional, aiRateLimit, async (req: Request, res: Response) => {
  const userId = resolveUserKey(req);
  const { prompt, model, images, enhance_prompt, enable_upsample, aspect_ratio } = req.body;

  console.log(`[Proxy] 📥 KegeAI视频创建请求 - 用户: ${userId}, 模型: ${model}`);

  try {
    const result = await userRequestQueue.enqueue(userId, 'video', async () => {
      const apiKey = getApiKeyFromPool('kegeai');
      if (!apiKey) {
        throw new Error('KegeAI API密钥不可用');
      }

      const response = await axios.post('https://api.kegeai.top/v1/video/create', {
        prompt,
        model,
        images: images || [],
        enhance_prompt: enhance_prompt !== false,
        enable_upsample: enable_upsample !== false,
        aspect_ratio: aspect_ratio || '9:16'
      }, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        timeout: 30000
      });

      return response.data;
    });

    console.log(`[Proxy] ✅ KegeAI视频任务创建成功 - 用户: ${userId}`);
    res.json(result);
  } catch (error: any) {
    sendProxyError(res, error, 'KegeAI视频创建失败');
  }
});

/**
 * KegeAI 视频查询代理
 */
router.get('/api/proxy/kegeai/video/query', authenticateTokenOptional, async (req: Request, res: Response) => {
  const userId = resolveUserKey(req);
  const { id } = req.query;

  if (!id) {
    return res.status(400).json({ error: '缺少任务ID' });
  }

  try {
    const apiKey = getApiKeyFromPool('kegeai');
    if (!apiKey) {
      throw new Error('KegeAI API密钥不可用');
    }

    const response = await axios.get(`https://api.kegeai.top/v1/video/query?id=${id}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      timeout: 10000
    });

    res.json(response.data);
  } catch (error: any) {
    sendProxyError(res, error, 'KegeAI视频查询失败');
  }
});

// ==================== Volcano 代理路由 ====================

/**
 * Volcano 图片上传代理
 */
router.post('/api/proxy/volcano/upload', authenticateTokenOptional, aiRateLimit, async (req: Request, res: Response) => {
  const userId = resolveUserKey(req);

  console.log(`[Proxy] 📥 Volcano图片上传请求 - 用户: ${userId}`);

  try {
    const result = await userRequestQueue.enqueue(userId, 'image', async () => {
      const apiKey = getApiKeyFromPool('volcano');
      if (!apiKey) {
        throw new Error('Volcano API密钥不可用');
      }

      const response = await axios.post('https://visual.volcengineapi.com', req.body, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      });

      return response.data;
    });

    console.log(`[Proxy] ✅ Volcano图片上传成功 - 用户: ${userId}`);
    res.json(result);
  } catch (error: any) {
    sendProxyError(res, error, 'Volcano图片上传失败');
  }
});

/**
 * Volcano 视频生成代理
 */
router.post('/api/proxy/volcano/video', authenticateTokenOptional, aiRateLimit, async (req: Request, res: Response) => {
  const userId = resolveUserKey(req);

  console.log(`[Proxy] 📥 Volcano视频生成请求 - 用户: ${userId}`);

  try {
    const result = await userRequestQueue.enqueue(userId, 'video', async () => {
      const apiKey = getApiKeyFromPool('volcano');
      if (!apiKey) {
        throw new Error('Volcano API密钥不可用');
      }

      const response = await axios.post('https://visual.volcengineapi.com', req.body, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 60000
      });

      return response.data;
    });

    console.log(`[Proxy] ✅ Volcano视频生成成功 - 用户: ${userId}`);
    res.json(result);
  } catch (error: any) {
    sendProxyError(res, error, 'Volcano视频生成失败');
  }
});

// ==================== 监控路由 ====================

/**
 * 获取队列状态
 */
router.get('/api/proxy/queue/status', authenticateTokenOptional, (req: Request, res: Response) => {
  const userId = resolveUserKey(req);
  const userStatus = userRequestQueue.getUserQueueStatus(userId);
  const globalStats = userRequestQueue.getStats();

  res.json({
    user: userStatus,
    global: globalStats
  });
});

export default router;
