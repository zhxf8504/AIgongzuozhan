/**
 * 渲染任务轮询器
 * 后台定时轮询未完成的任务
 */
import { Pool } from 'pg';
import { RenderTaskService } from './RenderTaskService';
import { UnifiedRefundService, RefundSourceType } from '../unifiedRefund/UnifiedRefundService';

export class RenderTaskPoller {
  private pool: Pool;
  private taskService: RenderTaskService;
  private refundService: UnifiedRefundService;
  private intervalId: NodeJS.Timeout | null = null;
  private isRunning: boolean = false;

  constructor(pool: Pool) {
    this.pool = pool;
    this.taskService = new RenderTaskService(pool);
    this.refundService = new UnifiedRefundService(pool);
  }

  /**
   * 启动轮询器
   */
  start(intervalMs: number = 5000) {
    if (this.isRunning) {
      console.warn('RenderTaskPoller 已经在运行中');
      return;
    }

    console.log(`RenderTaskPoller 启动，轮询间隔: ${intervalMs}ms`);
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
    console.log('RenderTaskPoller 已停止');
  }

  /**
   * 轮询所有未完成的任务
   */
  private async pollTasks() {
    try {
      // 查询所有未完成的任务
      const result = await this.pool.query(
        `SELECT id FROM render_tasks
         WHERE status IN ('pending', 'queued', 'running')
         ORDER BY created_at ASC
         LIMIT 50`
      );

      const taskIds = result.rows.map(row => row.id);

      if (taskIds.length > 0) {
        console.log(`轮询 ${taskIds.length} 个未完成任务...`);

        // 并发查询任务状态
        await Promise.all(
          taskIds.map(async (taskId) => {
            try {
              const updatedTask = await this.taskService.queryAndUpdateTask(taskId);
              if (updatedTask.status === 'succeeded') {
                console.log(`任务完成: ${taskId}`);
              } else if (updatedTask.status === 'failed') {
                console.log(`任务失败: ${taskId}, 错误: ${updatedTask.errorMessage}`);
                await this.refundFailedTask(taskId);
              }
            } catch (error: any) {
              console.error(`轮询任务失败 ${taskId}:`, error.message);
            }
          })
        );
      }
    } catch (error: any) {
      console.error('RenderTaskPoller 轮询失败:', error.message);
    }
  }

  /**
   * 任务失败后自动退点（方案A：锁/事务收口在 UnifiedRefundService）
   *
   * 问题一：Poller 不再自建事务、不加 FOR UPDATE、不先标 refunded 再退钱，
   *         只做轻量只读预读挑出 taskId，把锁/查原消费流水/退点/改状态/写通知
   *         全部交给 UnifiedRefundService 的同一事务完成。
   * 退款金额由统一服务从原消费流水读取（不再用 points_cost）。
   * consume_record_id 为空时由统一服务标记 no_cost。
   */
  private async refundFailedTask(taskId: number): Promise<void> {
    try {
      // 轻量只读预读：用于构造退款理由 + 预筛（最终判定与锁由统一服务负责）
      const result = await this.pool.query(
        `SELECT id, user_id, points_cost, refund_status, consume_record_id, status, error_message
           FROM render_tasks
          WHERE id = $1`,
        [taskId]
      );

      if (result.rows.length === 0) return;

      const task = result.rows[0];

      // 预筛：已有退款状态则跳过（最终幂等仍由统一服务的 FOR UPDATE 保证）
      if (task.refund_status) return;

      await this.refundService.refund({
        userId: task.user_id,
        sourceType: RefundSourceType.CLOUD_RENDER,
        taskId: task.id,                          // 数据库自增 ID（锁行用）
        sourceId: `render_task:${task.id}`,       // 幂等键
        consumeRecordId: task.consume_record_id,  // 原消费流水 ID（退款金额来源）
        reason: `云端渲染失败: ${task.error_message || '未知原因'}`,
        expectedCost: Number(task.points_cost) || undefined, // 仅校验
      });
    } catch (err: any) {
      console.error(`refundFailedTask 异常 task=${taskId}:`, err.message);
    }
  }
}
