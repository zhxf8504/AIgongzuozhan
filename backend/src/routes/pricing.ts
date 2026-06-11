/**
 * 定价路由 - 前端获取当前用户的模型价格列表
 */
import { Router, Response } from 'express';
import { authenticateToken, AuthRequest } from '../middlewares/auth';
import { PricingService } from '../services/PricingService';

const router = Router();

/**
 * GET /api/pricing/my-prices
 * 返回当前用户所有模型的有效价格
 */
router.get('/my-prices', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const agentId = req.user?.agentId || null;
    const prices = await PricingService.getAllPrices(agentId);
    res.json({ success: true, data: prices, agentId });
  } catch (error: any) {
    console.error('❌ 获取用户价格失败:', error.message);
    res.status(500).json({ success: false, error: '获取价格失败' });
  }
});

/**
 * GET /api/pricing/model/:modelId
 * 获取单个模型的当前用户价格
 */
router.get('/model/:modelId', authenticateToken, async (req: AuthRequest, res: Response) => {
  try {
    const { modelId } = req.params;
    const agentId = req.user?.agentId || null;
    const points = await PricingService.getPrice(modelId, agentId);
    res.json({ success: true, data: { modelId, points, agentId } });
  } catch (error: any) {
    console.error('❌ 获取模型价格失败:', error.message);
    res.status(500).json({ success: false, error: '获取价格失败' });
  }
});

export default router;
