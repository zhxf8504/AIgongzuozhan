import { Router } from 'express';
import { UploadController } from '../controllers/UploadController.mock';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth.mock';

const router = Router();

// 所有上传操作都需要认证和账号激活
router.use(authenticateToken);
router.use(requireActiveAccount);

// 上传Base64图片
router.post('/base64', UploadController.uploadBase64);

// 批量上传Base64图片
router.post('/batch', UploadController.uploadBatch);

// 文件上传在Mock模式下不可用
router.post('/', UploadController.uploadFile);

export default router;
