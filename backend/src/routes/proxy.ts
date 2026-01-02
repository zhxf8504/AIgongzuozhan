import { Router, Request, Response } from 'express';
import axios from 'axios';
import { config } from '../config';
import { TaskModel } from '../models/TaskModel';
import { authenticateToken, AuthRequest } from '../middlewares/auth';
import { v4 as uuidv4 } from 'uuid';

const router = Router();

/**
 * Volcano 视频生成代理 - 异步模式
 * POST /api/proxy/volcano/video
 *
 * 立即返回 taskId，后台异步处理
 */
router.post('/volcano/video', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    console.log('[Proxy] Volcano 视频生成请求:', JSON.stringify(req.body, null, 2));

    // 生成唯一任务 ID
    const taskId = `volcano_video_${uuidv4()}`;

    // 创建任务记录
    await TaskModel.create(
      taskId,
      req.user.userId,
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
    const VOLCANO_API_KEY = process.env.VOLCANO_API_KEY;
    const VOLCANO_BASE_URL = process.env.VOLCANO_BASE_URL || 'https://ark.cn-beijing.volces.com/api/v3';

    if (!VOLCANO_API_KEY) {
      throw new Error('Volcano API Key not configured');
    }

    console.log(`[Proxy] 开始处理任务 ${taskId}...`);
    console.log(`[Proxy] 请求体:`, JSON.stringify(requestBody, null, 2));

    // 第一步：提交任务到火山引擎
    const submitResponse = await axios.post(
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
    const volcanoTaskId = submitResponse.data?.id || submitResponse.data?.task_id;

    if (!volcanoTaskId) {
      throw new Error('No task ID returned from Volcano API');
    }

    console.log(`[Proxy] 火山引擎任务ID: ${volcanoTaskId}`);

    // 第二步：轮询查询任务状态（最多轮询60次，每5秒一次，总共5分钟）
    for (let attempt = 1; attempt <= 60; attempt++) {
      // 等待5秒
      await new Promise(resolve => setTimeout(resolve, 5000));

      console.log(`[Proxy] 查询任务状态 (${attempt}/60)...`);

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

      // 任务处理中（processing），继续轮询
      console.log(`[Proxy] 任务处理中... (${attempt}/60)`);
    }

    // 超时
    throw new Error('Task timeout: exceeded 5 minutes');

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
router.get('/task/:taskId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { taskId } = req.params;

    const task = await TaskModel.findByTaskId(taskId);

    if (!task) {
      return res.status(404).json({
        success: false,
        error: 'Task not found'
      });
    }

    // 检查权限：只能查询自己的任务
    if (req.user && task.user_id !== req.user.userId) {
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
 * Volcano 图片生成代理（如果需要的话）
 * POST /api/proxy/volcano/image
 */
router.post('/volcano/image', async (req: Request, res: Response) => {
  try {
    console.log('[Proxy] Volcano 图片生成请求:', JSON.stringify(req.body, null, 2));

    const VOLCANO_API_KEY = process.env.VOLCANO_API_KEY;
    const VOLCANO_BASE_URL = process.env.VOLCANO_BASE_URL || 'https://api.volcengineapi.com/api/v3';

    if (!VOLCANO_API_KEY) {
      return res.status(500).json({
        success: false,
        error: 'Volcano API Key not configured'
      });
    }

    const response = await axios.post(
      `${VOLCANO_BASE_URL}/images/generations`,
      req.body,
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${VOLCANO_API_KEY}`
        },
        timeout: 60000
      }
    );

    return res.status(200).json({
      success: true,
      data: response.data
    });
  } catch (error: any) {
    console.error('[Proxy] Volcano 图片请求失败:', error.message);

    if (error.response) {
      return res.status(error.response.status).json({
        success: false,
        error: error.response.data
      });
    }

    return res.status(500).json({
      success: false,
      error: error.message || 'Proxy request failed'
    });
  }
});

export default router;
