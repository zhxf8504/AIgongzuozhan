import OSS from 'ali-oss';
import { config } from '../config';

/**
 * 阿里云OSS客户端
 */
export class OSSClient {
  private client: OSS;

  constructor() {
    this.client = new OSS({
      region: config.oss.region,
      accessKeyId: config.oss.accessKeyId,
      accessKeySecret: config.oss.accessKeySecret,
      bucket: config.oss.bucket,
    });
  }

  /**
   * 上传Buffer到OSS
   * @param filename 文件名
   * @param buffer 文件Buffer
   * @returns HTTPS URL
   */
  async uploadBuffer(filename: string, buffer: Buffer): Promise<string> {
    try {
      const result = await this.client.put(filename, buffer);

      // 返回HTTPS URL
      if (result.url) {
        return result.url.replace('http://', 'https://');
      }

      // 手动构建URL
      return `https://${config.oss.bucket}.${config.oss.region}.aliyuncs.com/${filename}`;
    } catch (error) {
      console.error('OSS upload error:', error);
      throw new Error('Failed to upload to OSS');
    }
  }

  /**
   * 上传Base64图片到OSS
   * @param base64Data Base64格式图片（含data:image/png;base64,前缀）
   * @param userId 用户ID（用于生成唯一文件名）
   * @returns HTTPS URL
   */
  async uploadBase64Image(base64Data: string, userId: number): Promise<string> {
    try {
      // 解析Base64
      const matches = base64Data.match(/^data:image\/(\w+);base64,(.+)$/);
      if (!matches) {
        throw new Error('Invalid base64 image format');
      }

      const ext = matches[1]; // png, jpg, etc.
      const base64String = matches[2];
      const buffer = Buffer.from(base64String, 'base64');

      // 生成唯一文件名
      const timestamp = Date.now();
      const random = Math.random().toString(36).substring(2, 9);
      const filename = `images/${userId}/${timestamp}_${random}.${ext}`;

      return await this.uploadBuffer(filename, buffer);
    } catch (error) {
      console.error('Upload base64 image error:', error);
      throw error;
    }
  }

  /**
   * 删除OSS文件
   * @param filename 文件名或完整URL
   */
  async deleteFile(filename: string): Promise<void> {
    try {
      // 如果是完整URL，提取filename
      if (filename.startsWith('http')) {
        const url = new URL(filename);
        filename = url.pathname.substring(1); // 去掉开头的 /
      }

      await this.client.delete(filename);
    } catch (error) {
      console.error('OSS delete error:', error);
      throw new Error('Failed to delete from OSS');
    }
  }
}

export const ossClient = new OSSClient();
