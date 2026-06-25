/**
 * 渲染任务服务层
 */
import { Pool } from 'pg';
import { CloudRenderEngine } from './CloudRenderEngine';
import { RunningHubEngine } from './engines/RunningHubEngine';
import { cosService } from '../cosService';
import { RenderTask, CreateTaskRequest } from '../../types/cloudRender';

export class RenderTaskService {
  private pool: Pool;
  private engines: Map<string, CloudRenderEngine>;

  constructor(pool: Pool) {
    this.pool = pool;
    this.engines = new Map();

    // 注册支持的渲染引擎
    this.engines.set('runninghub', new RunningHubEngine());
  }

  /**
   * 创建渲染任务
   */
  async createTask(userId: number, nodeId: string, request: CreateTaskRequest, pointsCost?: number): Promise<RenderTask> {
    const { inputKey, engine, params, idempotencyKey } = request;

    // 幂等性检查
    const existingTask = await this.findTaskByIdempotencyKey(idempotencyKey);
    if (existingTask) {
      console.log(`⚠️ 幂等性检测：任务已存在 ${existingTask.id}`);
      return existingTask;
    }

    // 获取渲染引擎
    const renderEngine = this.engines.get(engine);
    if (!renderEngine) {
      throw new Error(`不支持的渲染引擎: ${engine}`);
    }

    // ✅ 跳过COS上传，直接使用图片URL
    // 如果是Base64或URL，都直接传给渲染引擎处理
    let inputImageUrl: string;
    let inputProvider: string;

    if (inputKey.startsWith('data:image')) {
      console.log('📤 [RenderTask] 检测到Base64图片，将由渲染引擎处理上传');
      inputImageUrl = inputKey;  // 直接传Base64给引擎
      inputProvider = 'base64';
    } else if (inputKey.startsWith('http://') || inputKey.startsWith('https://')) {
      console.log('🔗 [RenderTask] 使用图片URL:', inputKey);
      inputImageUrl = inputKey;  // 直接使用URL
      inputProvider = 'url';
    } else {
      // 可能是相对路径或其他格式（假设是COS路径）
      console.log('⚠️ [RenderTask] 未知图片格式，尝试直接使用:', inputKey);
      inputImageUrl = inputKey;
      inputProvider = 'cos';
    }

    // 提交任务到云端引擎
    const submitResult = await renderEngine.submitTask({
      inputImageUrl,
      workflowParams: params,
    });

    // 保存任务记录到数据库
    const result = await this.pool.query<RenderTask>(
      `INSERT INTO render_tasks
       (user_id, node_id, engine, input_provider, input_key, status, progress, params, external_task_id, idempotency_key, points_cost)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        userId,
        nodeId,
        engine,
        inputProvider,
        inputImageUrl,
        submitResult.status,
        0,
        JSON.stringify(params),
        submitResult.externalTaskId,
        idempotencyKey,
        pointsCost ?? null,
      ]
    );

    return result.rows[0];
  }

  /**
   * 查询任务状态并更新数据库
   */
  async queryAndUpdateTask(taskId: string): Promise<RenderTask> {
    // 从数据库读取任务
    const taskResult = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE id = $1',
      [taskId]
    );

    if (taskResult.rows.length === 0) {
      throw new Error(`任务不存在: ${taskId}`);
    }

    const task = taskResult.rows[0];

    // 如果任务已完成或失败，直接返回
    if (['succeeded', 'failed', 'cancelled'].includes(task.status)) {
      return task;
    }

    // 获取渲染引擎
    const renderEngine = this.engines.get(task.engine);
    if (!renderEngine) {
      throw new Error(`不支持的渲染引擎: ${task.engine}`);
    }

    // 查询云端任务状态
    // ✅ 修复：PostgreSQL 返回的字段名是下划线格式
    const externalTaskId = (task as any).external_task_id || task.externalTaskId;
    const queryResult = await renderEngine.queryTask(externalTaskId!);

    // 更新数据库
    let outputKey: string | null = null;
    if (queryResult.status === 'succeeded' && queryResult.outputImageUrl) {
      // 如果需要，可以下载结果并转为 Base64
      // 这里直接保存 URL
      outputKey = queryResult.outputImageUrl;
    }

    const updateResult = await this.pool.query<RenderTask>(
      `UPDATE render_tasks
       SET status = $1::text, progress = $2, output_key = $3, error_message = $4,
           completed_at = CASE WHEN $1::text IN ('succeeded', 'failed', 'cancelled') THEN NOW() ELSE completed_at END,
           updated_at = NOW()
       WHERE id = $5
       RETURNING *`,
      [queryResult.status, queryResult.progress || 0, outputKey, queryResult.errorMessage || null, taskId]
    );

    return updateResult.rows[0];
  }

  /**
   * 根据幂等性 key 查找任务
   */
  private async findTaskByIdempotencyKey(idempotencyKey: string): Promise<RenderTask | null> {
    const result = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE idempotency_key = $1',
      [idempotencyKey]
    );
    return result.rows[0] || null;
  }

  /**
   * 获取用户的所有任务
   */
  async getUserTasks(userId: number, limit: number = 50): Promise<RenderTask[]> {
    const result = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2',
      [userId, limit]
    );
    return result.rows;
  }
}
