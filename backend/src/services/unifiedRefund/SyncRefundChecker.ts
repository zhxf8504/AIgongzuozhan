import { Pool } from 'pg';
import { UnifiedRefundService, RefundSourceType } from './UnifiedRefundService';

/**
 * 同步任务退点检查器（v4.5）
 * - scanRunningTimeout: 扫描 running 超时的崩溃兜底任务（问题七）
 * - checkFailedTasks: 扫描 failed 且已绑定消费流水的任务退点（问题六）
 *
 * ========== 回答.md 落地要求 #4：超时时间做成配置项，不要硬编码 30 分钟 ==========
 * SYNC_TASK_TIMEOUT_MINUTES 环境变量覆盖，默认 30 分钟。
 * 某些同步 AI 生成可能超过 30 分钟时，可调大此值，避免"任务还在跑但系统已退点"。
 */
export class SyncRefundChecker {
  private pool: Pool;
  private refundService: UnifiedRefundService;
  private intervalId: NodeJS.Timeout | null = null;
  private timeoutMinutes: number;

  constructor(pool: Pool) {
    this.pool = pool;
    this.refundService = new UnifiedRefundService(pool);

    // ========== 回答.md #4：超时分钟数配置项（非硬编码）==========
    const parsed = parseInt(process.env.SYNC_TASK_TIMEOUT_MINUTES || '30', 10);
    this.timeoutMinutes = Number.isInteger(parsed) && parsed > 0 ? parsed : 30;
    console.log(`[SyncRefundChecker] running 超时阈值: ${this.timeoutMinutes} 分钟（SYNC_TASK_TIMEOUT_MINUTES 可覆盖）`);
  }

  start(intervalMs: number = 60000) {
    if (this.intervalId) return;
    this.intervalId = setInterval(async () => {
      await this.scanRunningTimeout();  // 先做崩溃兜底，把卡死 running 转 failed
      await this.checkFailedTasks();    // 再退 failed 任务
    }, intervalMs);
    console.log(`[SyncRefundChecker] 已启动，扫描间隔 ${intervalMs}ms`);
  }

  /**
   * 问题七：running 超时扫描（崩溃兜底）
   * 扣点成功但 AI 生成过程中进程崩溃 -> 任务一直停在 running，不会变 failed
   * 超时阈值用参数化 INTERVAL（this.timeoutMinutes，非硬编码）
   */
  private async scanRunningTimeout() {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // 已扣点（consume_record_id IS NOT NULL）但超时未完成 -> 标记 failed，交退款
      // 参数化 INTERVAL：NOW() - ($1 || ' minutes')::interval
      const stuck = await client.query(
        `SELECT id
         FROM generation_tasks
         WHERE status = 'running'
           AND consume_record_id IS NOT NULL
           AND refund_status IS NULL
           AND created_at < NOW() - ($1 || ' minutes')::interval
         FOR UPDATE SKIP LOCKED
         LIMIT 50`,
        [this.timeoutMinutes]
      );

      for (const row of stuck.rows) {
        await client.query(
          `UPDATE generation_tasks
           SET status = 'failed',
               error_message = '同步任务超时未完成，自动退点',
               updated_at = NOW()
           WHERE id = $1`,
          [row.id]
        );
      }

      // 已超时但未扣点（consume_record_id IS NULL）-> charge_failed + no_cost，不退款
      await client.query(
        `UPDATE generation_tasks
         SET status = 'charge_failed',
             refund_status = 'no_cost',
             updated_at = NOW()
         WHERE status = 'running'
           AND consume_record_id IS NULL
           AND created_at < NOW() - ($1 || ' minutes')::interval`,
        [this.timeoutMinutes]
      );

      await client.query('COMMIT');
    } catch (err: any) {
      try { await client.query('ROLLBACK'); } catch {}
      console.error('[SyncRefundChecker] running 超时扫描失败:', err.message);
    } finally {
      client.release();
    }
  }

  /**
   * 退 failed 任务（只读挑选，退款交统一服务）
   * 问题六：必须 consume_record_id IS NOT NULL
   */
  private async checkFailedTasks() {
    try {
      const result = await this.pool.query(
        `SELECT id, user_id, type, points_cost, related_id, consume_record_id
         FROM generation_tasks
         WHERE status = 'failed'
           AND refund_status IS NULL
           AND consume_record_id IS NOT NULL
           AND created_at < NOW() - INTERVAL '5 minutes'
         ORDER BY created_at ASC
         LIMIT 50`
      );

      if (result.rows.length === 0) return;

      console.log(`[SyncRefundChecker] 发现 ${result.rows.length} 个失败待退点任务`);

      for (const task of result.rows) {
        const res = await this.refundService.refund({
          userId: task.user_id,
          sourceType: task.type === 'inspiration_chat'
            ? RefundSourceType.INSPIRATION
            : RefundSourceType.STORYBOARD,
          taskId: task.id,
          sourceId: task.related_id,
          consumeRecordId: task.consume_record_id,  // 退款金额由统一服务从此流水读取
          reason: `同步生成失败: ${task.type}`,
          expectedCost: Number(task.points_cost) || undefined,  // 仅校验
        });

        if (res.success) {
          console.log(`[SyncRefundChecker] 退点成功: task_id=${task.id} amount=${res.refundedAmount}`);
        } else {
          console.warn(`[SyncRefundChecker] 退点跳过: task_id=${task.id} ${res.message}`);
        }
      }
    } catch (err: any) {
      console.error('[SyncRefundChecker] 扫描失败:', err.message);
    }
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }
}
