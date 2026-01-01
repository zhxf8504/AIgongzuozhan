import { Router } from 'express';
import { PointsController } from '../controllers/PointsController.mock';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth.mock';

const router = Router();

router.use(authenticateToken);
router.use(requireActiveAccount);

router.get('/balance', PointsController.getBalance);
router.get('/records', PointsController.getRecords);
router.get('/history', PointsController.getRecords); // 别名,用于个人中心消耗记录查询
router.post('/consume', PointsController.consume);

export default router;
