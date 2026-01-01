import { Router } from 'express';
import { AdminController } from '../controllers/AdminController.mock';
import { authenticateToken, requireAdmin } from '../middlewares/auth.mock';

const router = Router();

router.use(authenticateToken);
router.use(requireAdmin);

router.get('/users', AdminController.getUsers);
router.post('/users/:id/approve', AdminController.approveUser);
router.post('/users/:id/adjust-points', AdminController.adjustPoints);
router.get('/stats', AdminController.getStats);
router.get('/api-logs', AdminController.getApiLogs);

export default router;
