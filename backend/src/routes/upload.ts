import { Router } from 'express';
import { UploadController, uploadMiddleware, uploadVideoMiddleware } from '../controllers/UploadController';
import { MediaSaveController } from '../controllers/MediaSaveController';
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

// 上传视频
router.post('/video', uploadVideoMiddleware, UploadController.uploadVideo);

// 自动生成媒体保存（图片/视频）
router.post('/auto-save-generated', MediaSaveController.autoSaveGeneratedMedia);

export default router;
