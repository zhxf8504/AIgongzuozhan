/**
 * Workflow Routes - 工作流API路由
 * 用于解决localStorage配额超限问题，实现后端存储
 * 创建日期：2026-01-22
 */

import { Router } from 'express';
import { WorkflowController } from '../controllers/WorkflowController';
import { authenticateToken } from '../middlewares/auth';

const router = Router();

// 所有工作流路由都需要认证
router.use(authenticateToken);

// 获取用户的工作流统计信息
router.get('/stats', WorkflowController.getStats);

// 获取用户的工作流列表（支持搜索和分页）
router.get('/', WorkflowController.list);

// 获取单个工作流详情（包含完整数据）
router.get('/:id', WorkflowController.getById);

// 创建新工作流
router.post('/', WorkflowController.create);

// 更新工作流
router.put('/:id', WorkflowController.update);

// 删除工作流
router.delete('/:id', WorkflowController.delete);

export default router;
