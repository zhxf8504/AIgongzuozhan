/**
 * 渲染任务超时扫描器
 * 定时将运行超过 RENDER_TASK_TIMEOUT_MINUTES 分钟仍未完成的任务标为 failed:timeout，
 * 并就地把这些任务交 UnifiedRefundService 完成退点（方案A：锁/事务收口在统一服务）。
 *
 * 回答.md 要求 #4：超时阈值做成配置项，不要硬编码 30 分钟。
 *   默认 30 分钟，可由环境变量 RENDER_TASK_TIMEOUT_MINUTES 覆盖。
 *
 * ⚠️ 退点闭环说明（与线上行为对齐，避免回归）：
 *   RenderTaskPoller 仅轮询 status IN ('pending','queued','running')，一旦任务被标记为
 *   failed 就会离开 Poller 的轮询集合，refundFailedTask 不会再被触发；而 SyncRefundChecker
 *   只扫描 generation_tasks，不覆盖 render_tasks。若本扫描器只标 failed 不退点，超时任务将
 *   永远不会退点（相对线上原 failAndRefund 行为属于回归）。因此本扫描器必须自行触发退点，
 *   但锁/事务/状态机仍唯一收口于 UnifiedRefundService（本扫描器只做只读预筛 + 转发）。
 *
 * 注：render_tasks 的 status CHECK 约束（迁移 003）仅允许
 *     queued|submitted|running|uploading|succeeded|failed|cancelled，
 *     故超时只能标 'failed'（不能标 'timeout'），超时原因写入 error_message。
 */
import pool from '../../database/pool';
import { UnifiedRefundService, RefundSourceType } from '../unifiedRefund/UnifiedRefundService';

export class RenderTaskTimeoutScanner {
  private intervalId: NodeJS.Timeout | null = null;
  private readonly timeoutMinutes: number;
  private readonly refundService: UnifiedRefundService;

  constructor() {
    const parsed = parseInt(process.env.RENDER_TASK_TIMEOUT_MINUTES || '30', 10);
    this.timeoutMinutes = Number.isInteger(parsed) && parsed > 0 ? parsed : 30;
    this.refundService = new UnifiedRefundService(pool);
  }

  start(intervalMs: number = 60_000) {
    // 避免重复启动
    if (this.intervalId) return;

    this.intervalId = setInterval(async () => {
      await this.scanTimeoutTasks();
    }, intervalMs);

    console.log(`[TimeoutScanner] 已启动，间隔 ${intervalMs}ms，超时阈值 ${this.timeoutMinutes} 分钟`);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      console.log('[TimeoutScanner] 已停止');
    }
  }

  /**
   * 扫描超时任务：
   *   1) 轻量只读预读挑出超时任务 id（status='running' 且超过阈值且未退点）
   *   2) 原子地把单个任务标 failed:timeout（仅在 refund_status IS NULL 时）
   *   3) 交 UnifiedRefundService 退点（锁/事务/状态机/通知由统一服务负责）
   */
  private async scanTimeoutTasks() {
    try {
      const result = await pool.query(
        `SELECT id FROM render_tasks
          WHERE status = 'running'
            AND created_at < NOW() - ($1 || ' minutes')::interval
            AND refund_status IS NULL
          ORDER BY created_at ASC
          LIMIT 50`,
        [String(this.timeoutMinutes)]
      );

      if (result.rows.length === 0) return;
      console.log(`[TimeoutScanner] 发现 ${result.rows.length} 个超时任务（阈值 ${this.timeoutMinutes} 分钟）`);

      for (const row of result.rows) {
        await this.failAndRefund(row.id);
      }
    } catch (err: any) {
      console.error('[TimeoutScanner] scanTimeoutTasks 异常:', err?.message || err);
    }
  }

  /**
   * 把单个超时任务标 failed:timeout，再交统一退点服务退点。
   *
   * 标 failed 仅在 status='running' AND refund_status IS NULL 条件下生效（幂等守卫）：
   *   - 不预先写 refund_status（统一服务要求 refund_status IS NULL 才会推进）。
   *   - 若该行已被其他流程处理（状态已变），UPDATE 影响 0 行则跳过退点，避免重复/竞争。
   */
  private async failAndRefund(taskId: number): Promise<void> {
    try {
      // 1) 原子标记 failed:timeout（守卫：仅 running + 未退点）
      const upd = await pool.query(
        `UPDATE render_tasks
            SET status = 'failed', error_message = 'timeout'
          WHERE id = $1
            AND status = 'running'
            AND refund_status IS NULL`,
        [taskId]
      );
      if ((upd.rowCount || 0) === 0) {
        // 已被其它流程处理（状态/退点已变更），跳过
        return;
      }

      // 2) 只读预读，构造退款入参（金额最终以原消费流水为准，由统一服务读取）
      const read = await pool.query(
        `SELECT id, user_id, points_cost, consume_record_id, error_message
           FROM render_tasks
          WHERE id = $1`,
        [taskId]
      );
      if (read.rows.length === 0) return;
      const task = read.rows[0];

      // 3) 交统一退点服务（方案A：锁/事务/状态机/通知唯一收口在服务内）
      await this.refundService.refund({
        userId: task.user_id,
        sourceType: RefundSourceType.CLOUD_RENDER,
        taskId: task.id,                          // 数据库自增 ID（锁行用）
        sourceId: `render_task:${task.id}`,       // 幂等键（与 Poller 一致）
        consumeRecordId: task.consume_record_id,  // 原消费流水 ID（退款金额来源）
        reason: `云端渲染超时: ${task.error_message || 'timeout'}`,
        expectedCost: Number(task.points_cost) || undefined, // 仅校验
      });
    } catch (err: any) {
      console.error(`[TimeoutScanner] failAndRefund 异常 task=${taskId}:`, err?.message || err);
    }
  }
}
