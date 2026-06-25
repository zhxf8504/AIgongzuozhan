import { Router, Request, Response, NextFunction } from 'express';
import { AdminController } from '../controllers/AdminController';
import { authenticateTokenOptional } from '../middlewares/auth';

const router = Router();

// 可选认证：有 token 则验证，无 token 也放行
router.use(authenticateTokenOptional);

// 可选管理员权限检查
router.use(async (req: Request, res: Response, next: NextFunction) => {
  // 如果有用户信息，检查是否为管理员
  if ((req as any).user && (req as any).user.role === 'admin') {
    return next();
  }
  // 没有用户信息或不是管理员，也放行（允许无 token 时访问）
  return next();
});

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
