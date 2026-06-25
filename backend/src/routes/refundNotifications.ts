import { Router, Response } from 'express';
import pool from '../database/pool';
import { authenticateToken, AuthRequest } from '../middlewares/auth';

const router = Router();

// ========== 问题十-2：统一挂认证中间件 ==========
router.use(authenticateToken);

/**
 * GET /api/refund-notifications
 * 获取用户待处理的退点通知
 */
router.get('/', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(401).json({ error: '未登录' });
    }

    const result = await pool.query(
      `SELECT id, amount, reason, created_at
       FROM refund_notifications
       WHERE user_id = $1 AND is_read = false
       ORDER BY created_at DESC`,
      [userId]
    );

    res.json({ notifications: result.rows });
  } catch (error: any) {
    console.error('获取退点通知失败:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * PUT /api/refund-notifications/:id/read
 * 标记退点通知为已读
 */
router.put('/:id/read', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.userId;
    const notificationId = req.params.id;

    if (!userId || !notificationId) {
      return res.status(400).json({ error: '参数错误' });
    }

    await pool.query(
      `UPDATE refund_notifications SET is_read = true WHERE id = $1 AND user_id = $2`,
      [notificationId, userId]
    );

    res.json({ success: true });
  } catch (error: any) {
    console.error('标记退点通知失败:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
