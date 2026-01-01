import { Router } from 'express';
import { RechargeController } from '../controllers/RechargeController.mock';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth.mock';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveAccount);

router.post('/create', RechargeController.createOrder);
router.get('/query', RechargeController.queryOrder);
router.post('/callback', RechargeController.paymentCallback);
router.get('/history', RechargeController.getHistory);

export default router;
