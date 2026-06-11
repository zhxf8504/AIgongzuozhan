import { Router } from 'express';
import { RechargeController } from '../controllers/RechargeController';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth';

const router = Router();

// 支付回调无需 JWT，只用签名验证
router.post('/callback', RechargeController.paymentCallback);

// 其余接口需要登录
router.use(authenticateToken);
router.use(requireActiveAccount);
router.post('/create', RechargeController.createOrder);
router.get('/query', RechargeController.queryOrder);
router.get('/history', RechargeController.getHistory);

export default router;
