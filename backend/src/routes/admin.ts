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
router.get('/users/:id/points-records', AdminController.getUserPointsRecords);
router.delete('/users/:id', AdminController.deleteUser);

// 数据统计
router.get('/stats', AdminController.getStats);

// API日志
router.get('/api-logs', AdminController.getApiLogs);

// 邀请码管理
router.post('/invitation-codes', AdminController.createInvitationCode);
router.get('/invitation-codes', AdminController.getInvitationCodes);
router.get('/invitation-codes/:id/usage', AdminController.getInvitationCodeUsage);
router.put('/invitation-codes/:id/disable', AdminController.disableInvitationCode);
router.delete('/invitation-codes/:id', AdminController.deleteInvitationCode);

// 权限控制
router.post('/users/:id/toggle-seedance', AdminController.toggleSeedancePermission);
router.post('/users/:id/permissions', AdminController.toggleSeedancePermission);
router.delete('/users/:id/permissions/seedance', AdminController.removeSeedancePermission);

// 充值记录
router.get('/recharge-records', AdminController.getRechargeRecords);

export default router;
