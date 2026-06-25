import { Router } from 'express';
import { PointsController } from '../controllers/PointsController';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth';

const router = Router();

// 所有点数相关操作都需要认证和账号激活
router.use(authenticateToken);
router.use(requireActiveAccount);

// 获取点数余额和统计
router.get('/balance', PointsController.getBalance);

// 获取点数流水记录
router.get('/records', PointsController.getRecords);

// 消耗点数
router.post('/consume', PointsController.consume);

// 退回点数（生成失败补偿）—— v4.5 已停用，返回 410（退点统一收口于服务端异步处理）
router.post('/refund', PointsController.refund);

// 结算消费流水（生成成功后标记，配合 OrphanConsumeRefundChecker 兜底退点）
router.post('/settle', PointsController.settle);

// 待退点任务列表 —— v4.5 改由 GET /api/refund-notifications 提供（旧 getPendingRefunds 已移除）

export default router;
