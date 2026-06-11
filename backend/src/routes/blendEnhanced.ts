// 独立增强路由 POST /api/blend-enhanced

import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middlewares/auth';
import { generateBlendEnhanced } from '../services/blendImageService';
import { validateBlendRequest } from '../services/blendValidator';

const router = Router();

router.post('/', authenticateToken, async (req: Request, res: Response) => {
  try {
    const blendReq = req.body;

    // 二次校验（不信任前端）
    const validationErrors = validateBlendRequest(blendReq);
    if (validationErrors.length > 0) {
      res.status(400).json({
        success: false,
        error: `校验失败: ${validationErrors.join('; ')}`,
      });
      return;
    }

    // 调用增强版溶图服务
    const result = await generateBlendEnhanced(blendReq);

    if (result.success) {
      res.json(result);
    } else {
      res.status(500).json(result);
    }
  } catch (error) {
    console.error('[Blend Enhanced] 错误:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : '未知错误',
    });
  }
});

export default router;
