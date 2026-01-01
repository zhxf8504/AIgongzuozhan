import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { ossClient } from '../utils/oss';
import multer from 'multer';

// 配置multer内存存储
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10MB
  },
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type. Only PNG, JPG, JPEG, and WEBP are allowed.'));
    }
  },
});

export const uploadMiddleware = upload.single('file');

export class UploadController {
  /**
   * 上传图片文件（multipart/form-data）
   * POST /api/upload
   */
  static async uploadFile(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
      }

      // 生成唯一文件名
      const timestamp = Date.now();
      const random = Math.random().toString(36).substring(2, 9);
      const ext = req.file.originalname.split('.').pop() || 'png';
      const filename = `images/${req.user.userId}/${timestamp}_${random}.${ext}`;

      // 上传到OSS
      const url = await ossClient.uploadBuffer(filename, req.file.buffer);

      return res.status(200).json({
        message: 'File uploaded successfully',
        url,
        filename,
        size: req.file.size,
      });
    } catch (error: any) {
      console.error('Upload file error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  /**
   * 上传Base64图片
   * POST /api/upload/base64
   */
  static async uploadBase64(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { image } = req.body;

      if (!image) {
        return res.status(400).json({ error: 'No image data provided' });
      }

      // 验证Base64格式
      if (!image.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Invalid base64 image format' });
      }

      // 上传到OSS
      const url = await ossClient.uploadBase64Image(image, req.user.userId);

      return res.status(200).json({
        message: 'Image uploaded successfully',
        url,
      });
    } catch (error: any) {
      console.error('Upload base64 error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  /**
   * 批量上传Base64图片
   * POST /api/upload/batch
   */
  static async uploadBatch(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { images } = req.body;

      if (!Array.isArray(images) || images.length === 0) {
        return res.status(400).json({ error: 'No images provided' });
      }

      if (images.length > 20) {
        return res.status(400).json({ error: 'Maximum 20 images per batch' });
      }

      // 批量上传
      const urls: string[] = [];
      const errors: string[] = [];

      for (let i = 0; i < images.length; i++) {
        try {
          const url = await ossClient.uploadBase64Image(images[i], req.user.userId);
          urls.push(url);
        } catch (error: any) {
          console.error(`Upload image ${i} error:`, error);
          errors.push(`Image ${i + 1}: ${error.message}`);
          urls.push(''); // 占位符
        }
      }

      return res.status(200).json({
        message: 'Batch upload completed',
        urls: urls.filter((u) => u !== ''),
        successCount: urls.filter((u) => u !== '').length,
        totalCount: images.length,
        errors: errors.length > 0 ? errors : undefined,
      });
    } catch (error: any) {
      console.error('Batch upload error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }
}
