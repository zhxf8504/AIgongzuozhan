/**
 * 渲染任务轮询器
 * 后台定时轮询未完成的任务
 */
import { Pool } from 'pg';
import { RenderTaskService } from './RenderTaskService';

export class RenderTaskPoller {
  private pool: Pool;
  private taskService: RenderTaskService;
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;

  constructor(pool: Pool) {
    this.pool = pool;
    this.taskService = new RenderTaskService(pool);
  }

  /**
   * 启动轮询器
   */
  start(intervalMs: number = 5000) {
    if (this.isRunning) {
      console.warn('⚠️ RenderTaskPoller 已经在运行中');
      return;
    }

    console.log(`🚀 RenderTaskPoller 启动，轮询间隔: ${intervalMs}ms`);
    this.isRunning = true;

    this.intervalId = setInterval(async () => {
      await this.pollTasks();
    }, intervalMs);
  }

  /**
   * 停止轮询器
   */
  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    console.log('🛑 RenderTaskPoller 已停止');
  }

  /**
   * 轮询所有未完成的任务
   */
  private async pollTasks() {
    try {
      // 调试：打印当前连接信息
      const dbInfo = await this.pool.query('SELECT current_database(), current_user');
      console.log('🔍 [Poller Debug] Database:', dbInfo.rows[0].current_database, 'User:', dbInfo.rows[0].current_user);

      // 查询所有未完成的任务
      const result = await this.pool.query(
        `SELECT id FROM public.render_tasks
         WHERE status IN ('pending', 'queued', 'running')
         ORDER BY created_at ASC
         LIMIT 50`
      );

      const taskIds = result.rows.map(row => row.id);

      if (taskIds.length > 0) {
        console.log(`🔄 轮询 ${taskIds.length} 个未完成任务...`);

        // 并发查询任务状态
        await Promise.all(
          taskIds.map(async (taskId) => {
            try {
              const updatedTask = await this.taskService.queryAndUpdateTask(taskId);
              if (updatedTask.status === 'succeeded') {
                console.log(`✅ 任务完成: ${taskId}`);
              } else if (updatedTask.status === 'failed') {
                console.log(`❌ 任务失败: ${taskId}, 错误: ${updatedTask.errorMessage}`);
              }
            } catch (error: any) {
              console.error(`❌ 轮询任务失败 ${taskId}:`, error.message);
            }
          })
        );
      }
    } catch (error: any) {
      console.error('❌ RenderTaskPoller 轮询失败:', error.message);
    }
  }
}
