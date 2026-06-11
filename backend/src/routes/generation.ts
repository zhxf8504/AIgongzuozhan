import { Router } from 'express';
import { GenerationController } from '../controllers/GenerationController';
import { authenticateToken } from '../middlewares/auth';

const router = Router();

// 所有路由都需要认证
router.use(authenticateToken);

// POST /api/generations/record - 记录单次生成
router.post('/record', GenerationController.recordGeneration);

// POST /api/generations/record-batch - 批量记录生成
router.post('/record-batch', GenerationController.recordBatch);

// GET /api/generations/history - 获取生成历史
router.get('/history', GenerationController.getHistory);

export default router;
