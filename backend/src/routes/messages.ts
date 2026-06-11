import express from 'express';
import { authenticateToken } from '../middlewares/auth';
import { MessageController } from '../controllers/MessageController';

const router = express.Router();

// 管理员消息接口（必须在 :id 路由之前）
router.post('/admin/send', authenticateToken, MessageController.sendMessage);
router.get('/admin/list', authenticateToken, MessageController.getAllMessages);

// 用户消息接口
router.get('/', authenticateToken, MessageController.getMessages);
router.post('/read-all', authenticateToken, MessageController.markAllAsRead);
router.post('/:id/read', authenticateToken, MessageController.markAsRead);
router.delete('/:id', authenticateToken, MessageController.deleteMessage);

export default router;
