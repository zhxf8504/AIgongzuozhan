import { Router, Request, Response } from 'express';
import axios from 'axios';
import https from 'https';
import { config } from '../config';
import { authenticateToken, AuthRequest } from '../middlewares/auth';
import { PointsModel } from '../models/PointsModel';
import pool from '../database/pool';

const router = Router();

// ========== SD2 令牌池（从 tokenConfig.cjs 读取，轮换使用）==========
const TOKEN_POOL_PATH_SD2 = process.env.TOKEN_POOL_PATH || '/www/wwwroot/dazzling-star/server/tokenConfig.cjs';
let sd2Tokens: string[] = [];
let sd2TokenIndex = 0;

function loadSD2Tokens(): string[] {
  try {
    delete require.cache[require.resolve(TOKEN_POOL_PATH_SD2)];
    const tokenConfig = require(TOKEN_POOL_PATH_SD2);
    if (tokenConfig.sd2 && Array.isArray(tokenConfig.sd2)) {
      return tokenConfig.sd2;
    }
  } catch (e: any) {
    console.error('[SD2] 加载令牌池失败:', e.message);
  }
  const envKey = process.env.SD2_API_KEY;
  return envKey ? [envKey] : [];
}

function getNextSD2Token(): string {
  if (sd2Tokens.length === 0) {
    sd2Tokens = loadSD2Tokens();
  }
  if (sd2Tokens.length === 0) {
    throw new Error('SD2 令牌池为空，请检查 tokenConfig.cjs 配置');
  }
  const token = sd2Tokens[sd2TokenIndex % sd2Tokens.length];
  sd2TokenIndex++;
  return token;
}

// 初始加载
sd2Tokens = loadSD2Tokens();
console.log('[SD2] 令牌池已加载: ' + sd2Tokens.length + ' 个密钥');

// 禁用 keep-alive，避免 HTTP/2 连接复用导致的 ERR_HTTP2_PING_FAILED
const noKeepAliveAgent = new https.Agent({ keepAlive: false });

const SD2_BASE_URL = process.env.SD2_BASE_URL || 'https://www.vjimeng.vip';

// SD2 轮询状态映射
const SD2_STATUS_MAP: Record<string, string> = {
  'queued': 'processing',
  'in_progress': 'processing',
  'completed': 'completed',
  'failed': 'failed',
};

/**
 * 解析 SD2 API 响应状态，适配前端期望的格式
 */
function parseStatus(rawStatus: string): string {
  return SD2_STATUS_MAP[rawStatus] || rawStatus;
}

/**
 * POST /api/sd2/video/submit - 提交 SD2 视频生成任务
 */
router.post('/video/submit', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { model, prompt, duration, images, audios, metadata } = req.body;

    if (!prompt) {
      return res.status(400).json({ success: false, message: 'prompt 为必填项' });
    }

    // 验证模型
    const validModels = ['sd2-720p-fast', 'sd2-720p', 'sd2-1080p-fast', 'sd2-1080p'];
    if (model && !validModels.includes(model)) {
      return res.status(400).json({ success: false, message: `无效的模型: ${model}，可选: ${validModels.join(', ')}` });
    }

    const modelName = model || 'sd2-720p-fast';
    const dur = duration || 4;

    // 构建请求体
    const requestBody: any = {
      model: modelName,
      prompt,
      duration: dur,
      metadata: metadata || {},
    };

    if (images && Array.isArray(images) && images.length > 0) {
      requestBody.images = images.slice(0, 9);
    }

    if (audios && Array.isArray(audios) && audios.length > 0) {
      requestBody.audios = audios.slice(0, 3);
    }

    console.log('🎬 [SD2] 提交任务:', JSON.stringify({
      model: modelName,
      prompt: prompt.substring(0, 100),
      duration: dur,
      imageCount: requestBody.images?.length || 0,
      audioCount: requestBody.audios?.length || 0,
    }));

    // 调用 SD2 API
    const response = await axios.post(
      `${SD2_BASE_URL}/v1/video/submit/generate`,
      requestBody,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${getNextSD2Token()}`,
        },
        timeout: 60000,
        httpsAgent: noKeepAliveAgent,
      }
    );

    const data = response.data;
    console.log('[SD2] 任务提交响应:', JSON.stringify(data));

    if (!data.id) {
      return res.status(500).json({ success: false, message: 'SD2 API 未返回任务 ID' });
    }

    return res.status(200).json({
      success: true,
      data: {
        id: data.id,
        status: data.status,
        object: data.object,
      },
    });
  } catch (error: any) {
    console.error('[SD2] 任务提交失败:', error.message);
    if (error.response) {
      console.error('[SD2] API 响应:', JSON.stringify(error.response.data));
      return res.status(error.response.status).json({
        success: false,
        message: error.response.data?.message || error.response.data?.error?.message || 'SD2 API 错误',
        detail: error.response.data,
      });
    }
    return res.status(500).json({ success: false, message: error.message || 'SD2 提交失败' });
  }
});

/**
 * GET /api/sd2/video/status/:taskId - 查询 SD2 任务状态
 *
 * SD2 API 实际返回格式（与文档不同）：
 * { code: "success", data: { status: "SUCCESS", result_url: "...", data: { video_url: "..." } } }
 */
router.get('/video/status/:taskId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    console.log('[SD2] 查询任务状态:', taskId);

    const response = await axios.get(
      `${SD2_BASE_URL}/v1/video/fetch/${taskId}`,
      {
        headers: {
          'Authorization': `Bearer ${getNextSD2Token()}`,
        },
        timeout: 30000,
        httpsAgent: noKeepAliveAgent,
      }
    );

    const raw = response.data;

    // 适配两种可能的响应格式
    // 格式A（实际）: { code, data: { status, result_url, data: { video_url } } }
    // 格式B（文档）: { status, metadata: { url } }
    const innerData = raw.data || raw;
    const rawStatus = (innerData.status || raw.status || '').toString().toLowerCase();
    const videoUrl = innerData.result_url || innerData.data?.video_url || raw.metadata?.url || null;
    const progress = innerData.progress || raw.progress || null;

    console.log('[SD2] 查询响应:', JSON.stringify({ rawStatus, hasUrl: !!videoUrl, progress }));

    // 判断完成
    if ((rawStatus === 'success' || rawStatus === 'completed') && videoUrl) {
      return res.status(200).json({
        success: true,
        status: 'completed',
        id: taskId,
        progress: '100%',
        metadata: { url: videoUrl },
      });
    }

    // 判断失败
    if (rawStatus === 'failed' || rawStatus === 'fail') {
      const failReason = innerData.fail_reason || innerData.error?.message || raw.error?.message || '生成失败';
      return res.status(200).json({
        success: true,
        status: 'failed',
        id: taskId,
        progress,
        error: { message: failReason },
      });
    }

    // 进行中
    return res.status(200).json({
      success: true,
      status: 'processing',
      id: taskId,
      progress,
      error: null,
    });
  } catch (error: any) {
    console.error('[SD2] 查询失败:', error.message);
    if (error.response) {
      console.error('[SD2] API 响应:', JSON.stringify(error.response.data));
      return res.status(error.response.status).json({
        success: false,
        message: error.response.data?.message || 'SD2 查询失败',
        detail: error.response.data,
      });
    }
    return res.status(500).json({ success: false, message: error.message || 'SD2 查询失败' });
  }
});

/**
 * POST /api/sd2/request-refund - 退点验证路由
 * 核心安全逻辑：
 * 1. 查询 SD2 API 确认任务真实状态
 * 2. 只有 status='failed' 才退点
 * 3. 通过数据库唯一约束防止重复退点
 */
router.post('/request-refund', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { taskId, pointsCost, failReason } = req.body;
    const userId = req.user!.userId;

    if (!taskId || !pointsCost) {
      return res.status(400).json({ success: false, message: '缺少必填参数' });
    }

    console.log(`[SD2 Refund] 用户 ${userId} 请求退点: taskId=${taskId}, points=${pointsCost}`);

    // 第1步：查询 SD2 API 获取任务真实状态
    let realStatus: string;
    let realError: string;
    let videoUrl: string | null = null;

    try {
      const statusResp = await axios.get(
        `${SD2_BASE_URL}/v1/video/fetch/${taskId}`,
        {
          headers: { 'Authorization': `Bearer ${getNextSD2Token()}` },
          timeout: 10000,
          httpsAgent: noKeepAliveAgent,
        }
      );

      const raw = statusResp.data;
      const innerData = raw.data || raw;
      realStatus = (innerData.status || raw.status || '').toString().toLowerCase();
      realError = innerData.fail_reason || innerData.error?.message || '';
      videoUrl = innerData.result_url || innerData.data?.video_url || null;
    } catch (apiErr: any) {
      console.error('[SD2 Refund] 查询 API 失败:', apiErr.message);
      return res.json({
        success: false,
        refunded: false,
        message: '无法验证任务状态，拒绝退点。请联系管理员手动处理。',
      });
    }

    // 第2步：验证是否真正失败
    if (realStatus !== 'failed' && realStatus !== 'fail') {
      return res.json({
        success: false,
        refunded: false,
        message: `任务状态为 "${realStatus}"，非失败状态，拒绝退点。`,
      });
    }

    // 第3步：执行退点
    // 新签名要求传入原消费流水 ID（source_consume_record_id），用于绑定幂等。
    // 以 related_id = taskId 且 type = 'consume' 反查原始扣点流水。
    const consumeRow = await pool.query(
      `SELECT id FROM points_records
        WHERE user_id = $1 AND type = 'consume' AND related_id = $2
        ORDER BY id DESC
        LIMIT 1`,
      [userId, taskId]
    );
    if (consumeRow.rows.length === 0) {
      return res.json({
        success: false,
        refunded: false,
        message: '未找到该任务的原始扣点流水，拒绝退点。请联系管理员手动处理。',
      });
    }
    const sourceConsumeRecordId = consumeRow.rows[0].id;

    try {
      await PointsModel.refundPoints(
        userId,
        pointsCost,
        `SD2 视频生成失败退回（原因：${realError || failReason || '未知'}）`,
        taskId,
        sourceConsumeRecordId
      );
    } catch (refundErr: any) {
      // 五审-1：已退点抛 REFUND_ALREADY_EXISTS，统一识别为幂等成功
      if (refundErr.code === 'REFUND_ALREADY_EXISTS') {
        return res.json({
          success: true,
          refunded: false,
          message: '该任务已退点过，无法重复退点。',
        });
      }
      if (refundErr.message && refundErr.message.includes('已退点过')) {
        return res.json({
          success: true,
          refunded: false,
          message: '该任务已退点过，无法重复退点。',
        });
      }
      throw refundErr;
    }

    console.log(`[SD2 Refund] 退点成功: user=${userId}, taskId=${taskId}, points=${pointsCost}`);

    // 第4步：记录到 generations 表
    try {
      await pool.query(
        `INSERT INTO generations
         (user_id, type, engine, status, external_task_id, points_consumed, created_at)
         VALUES ($1, 'video', 'sd2', 'failed', $2, $3, NOW())
         ON CONFLICT DO NOTHING`,
        [userId, taskId, -pointsCost]
      );
    } catch (dbErr) {
      console.error('[SD2 Refund] 写入 generations 失败（非致命）:', dbErr);
    }

    return res.json({
      success: true,
      refunded: true,
      message: `任务确认失败，已退回 ${pointsCost} 点。`,
    });
  } catch (error: any) {
    console.error('[SD2 Refund] 处理失败:', error);
    return res.status(500).json({ success: false, refunded: false, message: error.message });
  }
});

export default router;
