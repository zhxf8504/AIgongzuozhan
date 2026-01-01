import { Router } from 'express';
import { UploadController, uploadMiddleware } from '../controllers/UploadController';
import { authenticateToken, requireActiveAccount } from '../middlewares/auth';

const router = Router();

// 所有上传操作都需要认证和账号激活
router.use(authenticateToken);
router.use(requireActiveAccount);

// 上传文件（multipart/form-data）
router.post('/', uploadMiddleware, UploadController.uploadFile);

// 上传Base64图片
router.post('/base64', UploadController.uploadBase64);

// 批量上传Base64图片
router.post('/batch', UploadController.uploadBatch);

export default router;
