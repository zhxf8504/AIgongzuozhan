/**
 * Mock上传控制器
 * 不需要真实的阿里云OSS，返回模拟的URL
 */
import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';

export class UploadController {
  /**
   * Mock上传Base64图片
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

      if (!image.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Invalid base64 image format' });
      }

      // Mock URL
      const timestamp = Date.now();
      const random = Math.random().toString(36).substring(2, 9);
      const mockUrl = `https://mock-oss.dazzling-star.com/images/${req.user.userId}/${timestamp}_${random}.png`;

      return res.status(200).json({
        message: 'Image uploaded successfully (mock)',
        url: mockUrl,
      });
    } catch (error: any) {
      console.error('Upload base64 error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  /**
   * Mock批量上传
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

      // Mock URLs
      const urls: string[] = [];
      for (let i = 0; i < images.length; i++) {
        const timestamp = Date.now();
        const random = Math.random().toString(36).substring(2, 9);
        urls.push(`https://mock-oss.dazzling-star.com/images/${req.user.userId}/${timestamp}_${random}_${i}.png`);
      }

      return res.status(200).json({
        message: 'Batch upload completed (mock)',
        urls,
        successCount: urls.length,
        totalCount: images.length,
      });
    } catch (error: any) {
      console.error('Batch upload error:', error);
      return res.status(500).json({ error: error.message || 'Internal server error' });
    }
  }

  /**
   * Mock文件上传
   */
  static async uploadFile(req: AuthRequest, res: Response) {
    return res.status(501).json({ error: 'File upload not implemented in mock mode' });
  }
}
