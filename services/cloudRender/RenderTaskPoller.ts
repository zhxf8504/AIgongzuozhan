/**
 * 渲染任务轮询调度器
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 自动轮询处理队列中的任务：
 * - queued: 尝试提交到云端
 * - submitted/running: 查询状态并更新
 * - uploading: 下载输出并上传到COS
 */

import { Pool } from 'pg';
import { CloudRenderEngineFactory } from './CloudRenderEngine';
import { RenderTaskService } from './RenderTaskService';
import { getCOSService } from '../cosService';
import type {
  RenderTask,
  RenderPollerConfig,
  DEFAULT_POLLER_CONFIG,
  RenderConcurrencyConfig,
} from '../../types/cloudRender';

/**
 * 轮询器状态
 */
interface PollerStats {
  isRunning: boolean;
  lastPollTime?: Date;
  processedCount: number;
  errorCount: number;
  queuedCount: number;
  runningCount: number;
  uploadingCount: number;
}

/**
 * 渲染任务轮询调度器
 */
export class RenderTaskPoller {
  private taskService: RenderTaskService;
  private pool: Pool;
  private config: RenderPollerConfig;
  private timerId: NodeJS.Timeout | null = null;
  private isProcessing: boolean = false;
  private stats: PollerStats = {
    isRunning: false,
    processedCount: 0,
    errorCount: 0,
    queuedCount: 0,
    runningCount: 0,
    uploadingCount: 0,
  };

  constructor(
    taskService: RenderTaskService,
    pool: Pool,
    config?: Partial<RenderPollerConfig>
  ) {
    this.taskService = taskService;
    this.pool = pool;
    this.config = {
      ...DEFAULT_POLLER_CONFIG,
      ...config,
    };

    console.log('✅ [RenderTaskPoller] Initialized', {
      interval: `${this.config.interval}ms`,
      batchSize: this.config.batchSize,
    });
  }

  /**
   * 启动轮询器
   */
  start(): void {
    if (this.timerId) {
      console.log('[RenderTaskPoller] Already running');
      return;
    }

    this.stats.isRunning = true;
    console.log(`🚀 [RenderTaskPoller] Starting (interval: ${this.config.interval}ms)`);

    // 立即执行一次
    this.poll().catch(err => {
      console.error('[RenderTaskPoller] Initial poll failed', err);
    });

    // 设置定时器
    this.timerId = setInterval(() => {
      this.poll().catch(err => {
        console.error('[RenderTaskPoller] Poll failed', err);
        this.stats.errorCount++;
      });
    }, this.config.interval);
  }

  /**
   * 停止轮询器
   */
  stop(): void {
    if (!this.timerId) {
      console.log('[RenderTaskPoller] Not running');
      return;
    }

    clearInterval(this.timerId);
    this.timerId = null;
    this.stats.isRunning = false;

    console.log('🛑 [RenderTaskPoller] Stopped');
  }

  /**
   * 获取统计信息
   */
  getStats(): PollerStats {
    return { ...this.stats };
  }

  /**
   * 执行一次轮询
   */
  private async poll(): Promise<void> {
    if (this.isProcessing) {
      console.log('[RenderTaskPoller] Previous poll still processing, skipping');
      return;
    }

    this.isProcessing = true;
    this.stats.lastPollTime = new Date();

    try {
      // 1. 标记超时任务
      await this.taskService.markTimeoutTasks();

      // 2. 处理queued任务（尝试提交到云端）
      await this.processQueuedTasks();

      // 3. 处理submitted/running任务（查询状态）
      await this.processRunningTasks();

      // 4. 处理uploading任务（下载并上传到COS）
      await this.processUploadingTasks();

      this.stats.processedCount++;
    } catch (error) {
      console.error('[RenderTaskPoller] Poll error', error);
      this.stats.errorCount++;
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * 处理queued任务
   */
  private async processQueuedTasks(): Promise<void> {
    try {
      // 查询queued任务
      const result = await this.pool.query<RenderTask>(
        `SELECT * FROM render_tasks
         WHERE status = 'queued'
         ORDER BY created_at ASC
         LIMIT $1`,
        [this.config.batchSize]
      );

      this.stats.queuedCount = result.rows.length;

      if (result.rows.length === 0) {
        return;
      }

      console.log(`[RenderTaskPoller] Processing ${result.rows.length} queued tasks`);

      for (const task of result.rows) {
        try {
          await this.submitTask(task);
        } catch (error) {
          console.error(`[RenderTaskPoller] Failed to submit task ${task.id}`, error);

          // 标记为失败
          await this.taskService.updateTaskStatus(task.id, 'failed', {
            errorCode: 'SUBMIT_FAILED',
            errorMessage: error instanceof Error ? error.message : String(error),
          });
        }
      }
    } catch (error) {
      console.error('[RenderTaskPoller] Failed to process queued tasks', error);
    }
  }

  /**
   * 提交任务到云端
   */
  private async submitTask(task: RenderTask): Promise<void> {
    // 检查并发限制
    const runningCount = await this.getRunningCount();
    if (runningCount >= this.config.concurrency.globalConcurrency) {
      console.log(`[RenderTaskPoller] Global concurrency limit reached (${runningCount}/${this.config.concurrency.globalConcurrency}), skipping task ${task.id}`);
      return;
    }

    const userRunningCount = await this.getUserRunningCount(task.userId);
    if (userRunningCount >= this.config.concurrency.userConcurrency) {
      console.log(`[RenderTaskPoller] User concurrency limit reached (${userRunningCount}/${this.config.concurrency.userConcurrency}), skipping task ${task.id}`);
      return;
    }

    // 获取引擎
    const engine = CloudRenderEngineFactory.getEngine(task.engine);

    // 获取COS签名URL
    const cosService = getCOSService();
    const inputUrl = cosService.getSignedUrl(task.inputKey);

    // 提交任务
    const { jobId } = await engine.submitTask(
      {
        provider: task.inputProvider,
        key: task.inputKey,
        url: inputUrl,
      },
      task.paramsJson || {}
    );

    // 更新任务状态
    await this.taskService.updateTaskStatus(task.id, 'submitted', {
      engineJobId: jobId,
    });

    console.log(`✅ [RenderTaskPoller] Submitted task ${task.id}, jobId: ${jobId}`);
  }

  /**
   * 处理submitted/running任务
   */
  private async processRunningTasks(): Promise<void> {
    try {
      // 查询submitted/running任务
      const result = await this.pool.query<RenderTask>(
        `SELECT * FROM render_tasks
         WHERE status IN ('submitted', 'running')
         ORDER BY created_at ASC
         LIMIT $1`,
        [this.config.batchSize]
      );

      this.stats.runningCount = result.rows.length;

      if (result.rows.length === 0) {
        return;
      }

      console.log(`[RenderTaskPoller] Checking ${result.rows.length} running tasks`);

      for (const task of result.rows) {
        try {
          await this.checkTaskStatus(task);
        } catch (error) {
          console.error(`[RenderTaskPoller] Failed to check task ${task.id}`, error);
        }
      }
    } catch (error) {
      console.error('[RenderTaskPoller] Failed to process running tasks', error);
    }
  }

  /**
   * 检查任务状态
   */
  private async checkTaskStatus(task: RenderTask): Promise<void> {
    if (!task.engineJobId) {
      console.error(`[RenderTaskPoller] Task ${task.id} has no engine job ID`);
      return;
    }

    const engine = CloudRenderEngineFactory.getEngine(task.engine);
    const status = await engine.getStatus(task.engineJobId);

    // 更新进度
    if (status.progress !== undefined && status.progress !== task.progress) {
      await this.taskService.updateTaskStatus(task.id, status.status, {
        progress: status.progress,
      });
    }

    // 处理状态变化
    if (status.status === 'succeeded' && status.outputs && status.outputs.length > 0) {
      // 任务完成，进入uploading状态
      await this.taskService.updateTaskStatus(task.id, 'uploading', {
        progress: 100,
      });

      console.log(`✅ [RenderTaskPoller] Task ${task.id} completed, entering upload phase`);
    } else if (status.status === 'failed') {
      // 任务失败
      await this.taskService.updateTaskStatus(task.id, 'failed', {
        errorCode: status.errorCode || 'UNKNOWN_ERROR',
        errorMessage: status.errorMessage || 'Task failed on cloud platform',
      });

      console.log(`❌ [RenderTaskPoller] Task ${task.id} failed: ${status.errorMessage}`);
    } else if (status.status !== task.status) {
      // 状态变化
      await this.taskService.updateTaskStatus(task.id, status.status, {
        progress: status.progress,
      });
    }
  }

  /**
   * 处理uploading任务
   */
  private async processUploadingTasks(): Promise<void> {
    try {
      // 检查IO并发限制
      const uploadingCount = await this.getUploadingCount();
      if (uploadingCount >= this.config.concurrency.ioConcurrency) {
        console.log(`[RenderTaskPoller] IO concurrency limit reached (${uploadingCount}/${this.config.concurrency.ioConcurrency})`);
        return;
      }

      // 查询uploading任务
      const limit = this.config.concurrency.ioConcurrency - uploadingCount;
      const result = await this.pool.query<RenderTask>(
        `SELECT * FROM render_tasks
         WHERE status = 'uploading'
         ORDER BY created_at ASC
         LIMIT $1`,
        [limit]
      );

      this.stats.uploadingCount = result.rows.length;

      if (result.rows.length === 0) {
        return;
      }

      console.log(`[RenderTaskPoller] Uploading ${result.rows.length} task outputs`);

      // 并发处理
      await Promise.all(
        result.rows.map(task => this.uploadTaskOutput(task))
      );
    } catch (error) {
      console.error('[RenderTaskPoller] Failed to process uploading tasks', error);
    }
  }

  /**
   * 上传任务输出到COS
   */
  private async uploadTaskOutput(task: RenderTask): Promise<void> {
    try {
      if (!task.engineJobId) {
        throw new Error('Missing engine job ID');
      }

      // 获取引擎和输出URL
      const engine = CloudRenderEngineFactory.getEngine(task.engine);
      const status = await engine.getStatus(task.engineJobId);

      if (!status.outputs || status.outputs.length === 0) {
        throw new Error('No outputs available');
      }

      const output = status.outputs[0];  // 取第一个输出
      const sourceUrl = output.url;

      // 生成COS路径
      const timestamp = Date.now();
      const outputKey = `render/${task.userId}/${task.id}/${timestamp}.png`;

      // 下载并上传到COS
      const cosService = getCOSService();
      const { key, url } = await cosService.downloadAndUpload(sourceUrl, outputKey);

      // 更新任务状态为成功
      await this.taskService.updateTaskStatus(task.id, 'succeeded', {
        outputKey: key,
        outputUrl: url,
        progress: 100,
      });

      console.log(`✅ [RenderTaskPoller] Task ${task.id} output uploaded to COS: ${key}`);
    } catch (error) {
      console.error(`[RenderTaskPoller] Failed to upload task ${task.id} output`, error);

      // 标记为失败
      await this.taskService.updateTaskStatus(task.id, 'failed', {
        errorCode: 'UPLOAD_FAILED',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /**
   * 统计运行中的任务数量
   */
  private async getRunningCount(): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM render_tasks
       WHERE status IN ('submitted', 'running')`
    );
    return parseInt(result.rows[0].count);
  }

  /**
   * 统计用户运行中的任务数量
   */
  private async getUserRunningCount(userId: number): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM render_tasks
       WHERE user_id = $1 AND status IN ('submitted', 'running')`,
      [userId]
    );
    return parseInt(result.rows[0].count);
  }

  /**
   * 统计uploading状态的任务数量
   */
  private async getUploadingCount(): Promise<number> {
    const result = await this.pool.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM render_tasks
       WHERE status = 'uploading'`
    );
    return parseInt(result.rows[0].count);
  }
}

/**
 * 创建轮询器实例
 */
export function createRenderTaskPoller(
  taskService: RenderTaskService,
  pool: Pool,
  config?: Partial<RenderPollerConfig>
): RenderTaskPoller {
  return new RenderTaskPoller(taskService, pool, config);
}
