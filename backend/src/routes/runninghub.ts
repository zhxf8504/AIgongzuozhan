import { Router, Response } from 'express';
import { AuthRequest, authenticateToken, requireActiveAccount } from '../middlewares/auth';
import pool from '../database/pool';
import { PointsModel } from '../models/PointsModel';
import { UnifiedRefundService, RefundSourceType } from '../services/unifiedRefund/UnifiedRefundService';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveAccount);

// 统一退点服务（方案A：锁/事务唯一收口在服务内，本路由只做只读解析 + 转发）
const refundService = new UnifiedRefundService(pool);

/**
 * POST /api/runninghub/request-refund
 *
 * Body:    { taskId: string, amount?: number, reason?: string }
 * Returns: 200 { success, refunded, balance, idempotent? }
 *          400 invalid params
 *          403 task not owned
 *          404 task not found
 *
 * 改造（用户决策 #4）：纳入 UnifiedRefundService 统一退点。
 * - 退款金额一律以原消费流水为准（不再信任请求体 amount）。
 *   请求体 amount 仅作可选校验/告警，不参与实际退款计算。
 * - 锁/事务/幂等/状态机全部交统一服务（方案A），本路由不再自建事务。
 *
 * 幂等:    render_tasks.refund_status 状态机 + points_records(source_consume_record_id) 唯一索引
 */
router.post('/request-refund', async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const { taskId, amount, reason } = req.body || {};

  if (!taskId || typeof taskId !== 'string') {
    return res.status(400).json({ error: 'taskId required' });
  }

  try {
    // 只读解析：taskId 同时支持 render_tasks.id 与 RunningHub 返回的 engine_job_id。
    // 统一服务以数据库自增 id 锁行，故先把外部 taskId 解析成数字 id。
    const taskResult = await pool.query(
      `SELECT id, user_id, points_cost
         FROM render_tasks
        WHERE (id::text = $1) OR (engine_job_id = $1)`,
      [taskId]
    );
    if (taskResult.rows.length === 0) {
      return res.status(404).json({ error: 'task not found' });
    }
    const task = taskResult.rows[0];

    if (task.user_id !== userId) {
      return res.status(403).json({ error: 'forbidden' });
    }

    // 请求体 amount 仅作可选告警（不参与退款金额计算，最终以原消费流水为准）
    if (amount != null && (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0)) {
      console.warn(`[runninghub/request-refund] 忽略非法请求体 amount=${amount}（以原消费流水为准） task=${task.id}`);
    }

    const result = await refundService.refund({
      userId,
      sourceType: RefundSourceType.CLOUD_RENDER,
      taskId: task.id,                              // 数据库自增 ID（锁行用）
      sourceId: `render_task:${task.id}`,           // 幂等键
      reason: reason || `RunningHub 任务失败退点 ${task.id}`,
      expectedCost: Number(task.points_cost) || undefined, // 仅校验
    });

    const balance = await PointsModel.getBalance(userId);

    if (result.success) {
      return res.status(200).json({
        success: true,
        refunded: result.refundedAmount || 0,
        balance,
        idempotent: (result.refundedAmount || 0) === 0,
        message: result.message,
      });
    }

    // 不予退款（状态非失败/已处理/未绑定消费流水等）
    return res.status(400).json({ error: result.message, balance });
  } catch (err: any) {
    console.error('[runninghub/request-refund]', err);
    return res.status(500).json({ error: 'internal error' });
  }
});

export default router;
