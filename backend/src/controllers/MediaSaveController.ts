import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import fs from 'fs';
import path from 'path';
import axios from 'axios';

const SAVE_BASE_PATH = '/www/wwwroot/uploads/images/';

export class MediaSaveController {
  /**
   * 自动生成媒体保存接口
   * POST /api/upload/auto-save-generated
   * 将AI节点生成的图片/视频自动保存到服务器本地文件系统
   */
  static async autoSaveGeneratedMedia(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { mediaUrl, mediaType, nodeType, nodeId, workflowId } = req.body;

      if (!mediaUrl || !mediaType || !nodeType || !nodeId) {
        return res.status(400).json({ error: 'Missing required parameters: mediaUrl, mediaType, nodeType, nodeId' });
      }

      if (!['image', 'video'].includes(mediaType)) {
        return res.status(400).json({ error: 'Invalid mediaType. Must be "image" or "video"' });
      }

      // 获取当前用户ID用于目录结构
      const userId = req.user.userId;

      // 创建目录结构: /www/wwwroot/uploads/images/{userId}/{nodeType}/{nodeId}/
      const saveDir = path.join(SAVE_BASE_PATH, String(userId), nodeType, nodeId);
      await fs.promises.mkdir(saveDir, { recursive: true });

      let savedPath: string;
      let fileExtension: string;

      if (mediaUrl.startsWith('data:')) {
        // Base64 格式媒体文件
        const matches = mediaUrl.match(/^data:(image|video|application)\/([a-zA-Z0-9]+);base64,/);
        if (!matches) {
          return res.status(400).json({ error: 'Invalid base64 media format' });
        }

        const mimeType = matches[2];
        fileExtension = mimeType === 'jpeg' ? 'jpg' : mimeType;

        // 生成文件名: timestamp_random.ext
        const timestamp = Date.now();
        const random = Math.random().toString(36).substring(2, 9);
        const filename = `${timestamp}_${random}.${fileExtension}`;
        savedPath = path.join(saveDir, filename);

        // 解码 base64 并保存
        const base64Data = mediaUrl.replace(/^data:[^;]+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');
        await fs.promises.writeFile(savedPath, buffer);

        console.log(`[MediaSave] Base64 ${mediaType} saved: ${savedPath}`);
      } else {
        // URL 格式媒体文件（从远程下载）
        fileExtension = mediaType === 'video' ? 'mp4' : 'png';

        // 尝试从 URL 推断文件扩展名
        const urlMatch = mediaUrl.match(/\.([a-zA-Z0-9]+)(?:\?.*)?$/);
        if (urlMatch) {
          fileExtension = urlMatch[1].toLowerCase();
        }

        const timestamp = Date.now();
        const random = Math.random().toString(36).substring(2, 9);
        const filename = `${timestamp}_${random}.${fileExtension}`;
        savedPath = path.join(saveDir, filename);

        // 下载远程媒体文件
        const response = await axios({
          method: 'GET',
          url: mediaUrl,
          responseType: 'arraybuffer',
          timeout: 120000, // 120秒超时（视频可能较大）
          maxContentLength: 100 * 1024 * 1024, // 最大100MB
        });

        await fs.promises.writeFile(savedPath, Buffer.from(response.data));

        console.log(`[MediaSave] Downloaded ${mediaType} from URL saved: ${savedPath}`);
      }

      // 构建访问 URL（通过 Nginx 访问）
      const relativePath = path.relative(SAVE_BASE_PATH, savedPath).replace(/\\/g, '/');
      const accessUrl = `/uploads/images/${relativePath}`;

      return res.status(200).json({
        success: true,
        message: `${mediaType} saved successfully`,
        savedPath,
        savedUrl: accessUrl,
        nodeType,
        nodeId,
      });
    } catch (error: any) {
      console.error('Auto save generated media error:', error);
      return res.status(500).json({
        success: false,
        error: error.message || 'Failed to save media',
      });
    }
  }
}
