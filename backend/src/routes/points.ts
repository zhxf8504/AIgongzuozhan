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

// 退回点数（生成失败补偿）
router.post('/refund', PointsController.refund);

export default router;
