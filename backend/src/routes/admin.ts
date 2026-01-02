import { Router } from 'express';
import { AdminController } from '../controllers/AdminController';
import { authenticateToken, requireAdmin } from '../middlewares/auth';

const router = Router();

// 所有管理员操作都需要认证和管理员权限
router.use(authenticateToken);
router.use(requireAdmin);

// 用户管理
router.get('/users', AdminController.getUsers);
router.post('/users/:id/approve', AdminController.approveUser);
router.post('/users/:id/adjust-points', AdminController.adjustPoints);
router.delete('/users/:id', AdminController.deleteUser);

// 数据统计
router.get('/stats', AdminController.getStats);

// API日志
router.get('/api-logs', AdminController.getApiLogs);

export default router;
