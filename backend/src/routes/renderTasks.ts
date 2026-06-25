/**
 * 云端渲染任务API路由
 * 版本：v3.5.0
 * 更新日期：2026-06-13
 *
 * 提供4个REST API端点：
 * - POST /api/render-tasks - 创建渲染任务
 * - GET /api/render-tasks/:taskId - 查询任务状态
 * - GET /api/render-tasks - 查询任务列表
 * - POST /api/render-tasks/:taskId/retry - 重试失败任务
 */

import { Router, Request, Response } from 'express';
import { RenderTaskService } from '../services/cloudRender/RenderTaskService';
import type {
  CreateTaskRequest,
  RenderTask,
} from '../types/cloudRender';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth';

// 定义任务状态类型
type RenderTaskStatus = RenderTask['status'];

/**
 * 扩展Request类型，包含用户信息
 */
interface AuthenticatedRequest extends Request {
  user?: {
    userId: number;
    email: string;
  };
}

/**
 * 创建渲染任务路由
 */
export function createRenderTaskRoutes(taskService: RenderTaskService): Router {
  const router = Router();

  // 应用真实JWT鉴权中间件（替代旧版 stub createAuthMiddleware）
  router.use(authenticateToken);
  router.use(requireActiveAccount);

  /**
   * POST /api/render-tasks
   * 创建渲染任务
   */
  router.post('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
      // 验证用户身份（从鉴权中间件获取）
      if (!req.user?.userId) {
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'User authentication required',
        });
      }

      const body = req.body as CreateTaskRequest & { nodeId?: string; pointsCost?: number };

      // 验证必需字段
      if (!body.inputKey) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Missing required field: inputKey',
        });
      }

      if (!body.engine) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Missing required field: engine',
        });
      }

      // 创建任务（userId从鉴权Token解析，不从前端传递）
      // pointsCost 由前端在扣点后传入，用于失败时自动退点
      const pointsCost = typeof body.pointsCost === 'number' && body.pointsCost > 0
        ? body.pointsCost
        : undefined;
      const result = await taskService.createTask(
        req.user.userId,
        body.nodeId || `node-${Date.now()}`,
        body,
        pointsCost
      );

      res.status(201).json(result);
    } catch (error: any) {
      console.error('[API] Failed to create render task', error);

      // 处理并发限制错误
      if (error.message?.includes('concurrency limit')) {
        return res.status(429).json({
          error: 'Too Many Requests',
          message: error.message,
        });
      }

      res.status(500).json({
        error: 'Internal Server Error',
        message: error.message || 'Failed to create render task',
      });
    }
  });

  /**
   * GET /api/render-tasks/:taskId
   * 查询任务状态
   */
  router.get('/:taskId', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { taskId } = req.params;

      if (!taskId) {
        return res.status(400).json({
          error: 'Bad Request',
          message: 'Missing task ID',
        });
      }

      const task = await taskService.queryAndUpdateTask(taskId);

      if (!task) {
        return res.status(404).json({
          error: 'Not Found',
          message: `Task not found: ${taskId}`,
        });
      }

      // 返回任务信息（包括状态、进度、输出URL等）
      const taskData = task as any;
      res.json({
        taskId: taskData.id,
        status: taskData.status,
        progress: taskData.progress,
        outputUrl: taskData.output_key || taskData.outputKey,
        errorMessage: taskData.error_message || taskData.errorMessage,
        createdAt: taskData.created_at || taskData.createdAt,
        completedAt: taskData.completed_at || taskData.completedAt,
      });
    } catch (error: any) {
      console.error('[API] Failed to get render task', error);

      res.status(500).json({
        error: 'Internal Server Error',
        message: error.message || 'Failed to get render task',
      });
    }
  });

  /**
   * GET /api/render-tasks
   * 查询任务列表（自动过滤当前用户）
   */
  router.get('/', async (req: AuthenticatedRequest, res: Response) => {
    try {
      // 验证用户身份
      if (!req.user?.userId) {
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'User authentication required',
        });
      }

      // 解析查询参数
      const limit = req.query.limit ? parseInt(req.query.limit as string) : 50;

      // 查询任务列表（自动按真实 userId 过滤）
      const tasks = await taskService.getUserTasks(req.user.userId, limit);

      res.json({ tasks });
    } catch (error: any) {
      console.error('[API] Failed to list render tasks', error);

      res.status(500).json({
        error: 'Internal Server Error',
        message: error.message || 'Failed to list render tasks',
      });
    }
  });

  return router;
}

/**
 * 保留 stub 函数体（兼容旧版导入，但不再在 server.ts 中使用）
 * @deprecated 使用 authenticateToken + requireActiveAccount 替代
 */
export function createAuthMiddleware() {
  return (req: AuthenticatedRequest, res: Response, next: Function) => {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Missing authentication token',
      });
    }

    try {
      // 已改用 authenticateToken 中间件，此为兼容旧版
      const { authenticateToken: auth } = require('../middlewares/auth');
      auth(req as any, res, () => next());
    } catch (error) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid authentication token',
      });
    }
  };
}
