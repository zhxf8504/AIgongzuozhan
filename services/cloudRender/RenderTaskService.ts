/**
 * 渲染任务管理服务
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 负责任务的CRUD操作、状态管理、并发控制
 */

import { Pool } from 'pg';
import { v4 as uuidv4 } from 'uuid';
import type {
  RenderTask,
  RenderTaskStatus,
  RenderTaskParams,
  CreateRenderTaskRequest,
  CreateRenderTaskResponse,
  GetRenderTaskResponse,
  ListRenderTasksResponse,
  RetryRenderTaskResponse,
  RenderConcurrencyConfig,
  DEFAULT_CONCURRENCY_CONFIG,
} from '../../types/cloudRender';

/**
 * 任务创建选项（内部使用，包含userId）
 */
interface CreateTaskOptions {
  userId: number;
  inputKey: string;
  engine: string;
  params?: RenderTaskParams;
  idempotencyKey?: string;
}

/**
 * 任务查询过滤器
 */
interface TaskQueryFilter {
  userId?: number;
  status?: RenderTaskStatus | RenderTaskStatus[];
  engine?: string;
  limit?: number;
  offset?: number;
}

/**
 * 渲染任务管理服务
 */
export class RenderTaskService {
  private pool: Pool;
  private concurrency: RenderConcurrencyConfig;

  constructor(pool: Pool, concurrency?: Partial<RenderConcurrencyConfig>) {
    this.pool = pool;
    this.concurrency = {
      ...DEFAULT_CONCURRENCY_CONFIG,
      ...concurrency,
    };

    console.log('✅ [RenderTaskService] Initialized', this.concurrency);
  }

  /**
   * 创建新任务
   */
  async createTask(options: CreateTaskOptions): Promise<CreateRenderTaskResponse> {
    const { userId, inputKey, engine, params, idempotencyKey } = options;

    // 检查幂等性
    if (idempotencyKey) {
      const existing = await this.findTaskByIdempotencyKey(idempotencyKey);
      if (existing) {
        console.log(`[RenderTaskService] Idempotent request, returning existing task: ${existing.id}`);
        return {
          taskId: existing.id,
          status: existing.status,
          createdAt: existing.createdAt.toISOString(),
        };
      }
    }

    // 检查并发限制
    await this.checkConcurrencyLimits(userId);

    const client = await this.pool.connect();

    try {
      const taskId = uuidv4();
      const now = new Date();
      const deadline = new Date(now.getTime() + this.concurrency.taskTimeout);

      const result = await client.query<RenderTask>(
        `INSERT INTO render_tasks (
          id, user_id, status, engine,
          input_provider, input_key,
          params_json, idempotency_key, deadline,
          created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
        [
          taskId,
          userId,
          'queued',
          engine,
          'cos',  // 默认使用COS
          inputKey,
          params ? JSON.stringify(params) : null,
          idempotencyKey,
          deadline,
          now,
          now,
        ]
      );

      const task = result.rows[0];

      console.log(`✅ [RenderTaskService] Created task: ${taskId} for user ${userId}`);

      return {
        taskId: task.id,
        status: task.status,
        createdAt: task.createdAt.toISOString(),
      };
    } catch (error: any) {
      if (error.code === '23505' && error.constraint === 'idx_render_tasks_idempotency') {
        // 幂等性冲突，查询并返回已存在的任务
        const existing = await this.findTaskByIdempotencyKey(idempotencyKey!);
        if (existing) {
          return {
            taskId: existing.id,
            status: existing.status,
            createdAt: existing.createdAt.toISOString(),
          };
        }
      }
      console.error('[RenderTaskService] Failed to create task', error);
      throw new Error(`Failed to create task: ${error.message}`);
    } finally {
      client.release();
    }
  }

  /**
   * 检查并发限制
   */
  private async checkConcurrencyLimits(userId: number): Promise<void> {
    const client = await this.pool.connect();

    try {
      // 检查全局并发
      const globalResult = await client.query<{ count: string }>(
        `SELECT COUNT(*) as count FROM render_tasks
         WHERE status IN ('submitted', 'running')`
      );
      const globalCount = parseInt(globalResult.rows[0].count);

      if (globalCount >= this.concurrency.globalConcurrency) {
        throw new Error(
          `Global concurrency limit reached (${globalCount}/${this.concurrency.globalConcurrency})`
        );
      }

      // 检查单用户并发
      const userResult = await client.query<{ count: string }>(
        `SELECT COUNT(*) as count FROM render_tasks
         WHERE user_id = $1 AND status IN ('submitted', 'running')`,
        [userId]
      );
      const userCount = parseInt(userResult.rows[0].count);

      if (userCount >= this.concurrency.userConcurrency) {
        throw new Error(
          `User concurrency limit reached (${userCount}/${this.concurrency.userConcurrency})`
        );
      }
    } finally {
      client.release();
    }
  }

  /**
   * 根据幂等性Key查找任务
   */
  private async findTaskByIdempotencyKey(key: string): Promise<RenderTask | null> {
    const result = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE idempotency_key = $1 LIMIT 1',
      [key]
    );
    return result.rows[0] || null;
  }

  /**
   * 根据ID查询任务
   */
  async getTask(taskId: string): Promise<GetRenderTaskResponse | null> {
    const result = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE id = $1',
      [taskId]
    );

    const task = result.rows[0];
    if (!task) {
      return null;
    }

    return this.mapTaskToResponse(task);
  }

  /**
   * 查询任务列表
   */
  async listTasks(filter: TaskQueryFilter): Promise<ListRenderTasksResponse> {
    let query = 'SELECT * FROM render_tasks WHERE 1=1';
    const params: any[] = [];
    let paramIndex = 1;

    // 添加过滤条件
    if (filter.userId !== undefined) {
      query += ` AND user_id = $${paramIndex}`;
      params.push(filter.userId);
      paramIndex++;
    }

    if (filter.status) {
      if (Array.isArray(filter.status)) {
        query += ` AND status = ANY($${paramIndex})`;
        params.push(filter.status);
      } else {
        query += ` AND status = $${paramIndex}`;
        params.push(filter.status);
      }
      paramIndex++;
    }

    if (filter.engine) {
      query += ` AND engine = $${paramIndex}`;
      params.push(filter.engine);
      paramIndex++;
    }

    // 排序和分页
    query += ' ORDER BY created_at DESC';

    if (filter.limit) {
      query += ` LIMIT $${paramIndex}`;
      params.push(filter.limit);
      paramIndex++;
    }

    if (filter.offset) {
      query += ` OFFSET $${paramIndex}`;
      params.push(filter.offset);
      paramIndex++;
    }

    const result = await this.pool.query<RenderTask>(query, params);

    const tasks = result.rows.map(task => this.mapTaskToResponse(task));

    return {
      tasks,
      total: result.rowCount || 0,
    };
  }

  /**
   * 更新任务状态
   */
  async updateTaskStatus(
    taskId: string,
    status: RenderTaskStatus,
    updates?: {
      engineJobId?: string;
      progress?: number;
      outputKey?: string;
      outputUrl?: string;
      errorCode?: string;
      errorMessage?: string;
    }
  ): Promise<void> {
    const fields: string[] = ['status = $1'];
    const params: any[] = [status];
    let paramIndex = 2;

    if (updates) {
      if (updates.engineJobId !== undefined) {
        fields.push(`engine_job_id = $${paramIndex}`);
        params.push(updates.engineJobId);
        paramIndex++;
      }

      if (updates.progress !== undefined) {
        fields.push(`progress = $${paramIndex}`);
        params.push(updates.progress);
        paramIndex++;
      }

      if (updates.outputKey !== undefined) {
        fields.push(`output_provider = $${paramIndex}`);
        params.push('cos');
        paramIndex++;
        fields.push(`output_key = $${paramIndex}`);
        params.push(updates.outputKey);
        paramIndex++;
      }

      if (updates.outputUrl !== undefined) {
        fields.push(`output_url = $${paramIndex}`);
        params.push(updates.outputUrl);
        paramIndex++;
      }

      if (updates.errorCode !== undefined) {
        fields.push(`error_code = $${paramIndex}`);
        params.push(updates.errorCode);
        paramIndex++;
      }

      if (updates.errorMessage !== undefined) {
        fields.push(`error_message = $${paramIndex}`);
        params.push(updates.errorMessage);
        paramIndex++;
      }
    }

    params.push(taskId);

    const query = `
      UPDATE render_tasks
      SET ${fields.join(', ')}
      WHERE id = $${paramIndex}
    `;

    await this.pool.query(query, params);

    console.log(`[RenderTaskService] Updated task ${taskId} to status: ${status}`);
  }

  /**
   * 重试失败任务
   */
  async retryTask(taskId: string): Promise<RetryRenderTaskResponse> {
    const task = await this.pool.query<RenderTask>(
      'SELECT * FROM render_tasks WHERE id = $1',
      [taskId]
    );

    if (task.rows.length === 0) {
      throw new Error(`Task not found: ${taskId}`);
    }

    const originalTask = task.rows[0];

    if (originalTask.status !== 'failed') {
      throw new Error(`Can only retry failed tasks. Current status: ${originalTask.status}`);
    }

    // 创建新任务
    const newTaskId = uuidv4();
    const now = new Date();
    const deadline = new Date(now.getTime() + this.concurrency.taskTimeout);

    await this.pool.query(
      `INSERT INTO render_tasks (
        id, user_id, status, engine,
        input_provider, input_key,
        params_json, attempt, deadline,
        created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        newTaskId,
        originalTask.userId,
        'queued',
        originalTask.engine,
        originalTask.inputProvider,
        originalTask.inputKey,
        originalTask.paramsJson,
        originalTask.attempt + 1,
        deadline,
        now,
        now,
      ]
    );

    console.log(`✅ [RenderTaskService] Retried task ${taskId}, new task: ${newTaskId}`);

    return {
      taskId: newTaskId,
      status: 'queued',
    };
  }

  /**
   * 标记超时任务
   */
  async markTimeoutTasks(): Promise<number> {
    const result = await this.pool.query(
      `UPDATE render_tasks
       SET status = 'failed',
           error_code = 'TIMEOUT',
           error_message = 'Task exceeded deadline'
       WHERE status IN ('queued', 'submitted', 'running', 'uploading')
         AND deadline IS NOT NULL
         AND deadline < CURRENT_TIMESTAMP`
    );

    const count = result.rowCount || 0;

    if (count > 0) {
      console.log(`⚠️  [RenderTaskService] Marked ${count} tasks as timeout`);
    }

    return count;
  }

  /**
   * 映射任务到响应格式
   */
  private mapTaskToResponse(task: RenderTask): GetRenderTaskResponse {
    return {
      taskId: task.id,
      status: task.status,
      progress: task.progress || 0,
      inputKey: task.inputKey,
      outputUrl: task.outputUrl || undefined,
      errorCode: task.errorCode || undefined,
      errorMessage: task.errorMessage || undefined,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
    };
  }

  /**
   * 统计各状态任务数量
   */
  async getStatistics(): Promise<Record<RenderTaskStatus, number>> {
    const result = await this.pool.query<{ status: RenderTaskStatus; count: string }>(
      `SELECT status, COUNT(*) as count
       FROM render_tasks
       GROUP BY status`
    );

    const stats: any = {
      queued: 0,
      submitted: 0,
      running: 0,
      uploading: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
    };

    result.rows.forEach(row => {
      stats[row.status] = parseInt(row.count);
    });

    return stats;
  }
}

/**
 * 创建任务服务实例
 */
export function createRenderTaskService(
  pool: Pool,
  concurrency?: Partial<RenderConcurrencyConfig>
): RenderTaskService {
  return new RenderTaskService(pool, concurrency);
}
