import axios from 'axios';
import { config } from '../config';

/**
 * 上传服务客户端（调用现有上传服务器，不使用腾讯云COS直传）
 */
export class UploadClient {
  private baseUrl: string;
  private batchUrl: string;

  constructor() {
    this.baseUrl = config.upload.serverUrl;
    this.batchUrl = config.upload.batchUrl;
  }

  /**
   * 上传Buffer到上传服务器
   * @param filename 文件名
   * @param buffer 文件Buffer
   * @returns HTTPS URL
   */
  async uploadBuffer(filename: string, buffer: Buffer): Promise<string> {
    try {
      // 将Buffer转换为Base64
      const mimeType = this.getMimeTypeFromFilename(filename);
      const base64 = `data:${mimeType};base64,${buffer.toString('base64')}`;

      // 调用上传服务器API
      const response = await axios.post(
        this.baseUrl,
        {
          image: base64,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 60000, // 60秒超时
        }
      );

      if (!response.data.success || !response.data.data?.url) {
        throw new Error(response.data.message || 'Upload server returned invalid response');
      }

      return response.data.data.url;
    } catch (error: any) {
      console.error('Upload server error:', error.message);
      throw new Error('Failed to upload to server');
    }
  }

  /**
   * 上传Base64图片到上传服务器
   * @param base64Data Base64格式图片（含data:image/png;base64,前缀）
   * @param userId 用户ID（用于生成唯一文件名）
   * @returns HTTPS URL
   */
  async uploadBase64Image(base64Data: string, userId: number): Promise<string> {
    try {
      // 验证Base64格式
      if (!base64Data.startsWith('data:image/')) {
        throw new Error('Invalid base64 image format');
      }

      // 调用上传服务器API
      const response = await axios.post(
        this.baseUrl,
        {
          image: base64Data,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 60000, // 60秒超时
        }
      );

      if (!response.data.success || !response.data.data?.url) {
        throw new Error(response.data.message || 'Upload server returned invalid response');
      }

      return response.data.data.url;
    } catch (error: any) {
      console.error('Upload base64 image error:', error.message);
      throw error;
    }
  }

  /**
   * 批量上传Base64图片
   * @param images Base64图片数组
   * @param userId 用户ID
   * @returns HTTPS URL数组
   */
  async uploadBatch(images: string[], userId: number): Promise<string[]> {
    try {
      // 调用批量上传API
      const response = await axios.post(
        this.batchUrl,
        {
          images: images,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 120000, // 120秒超时（批量上传可能较慢）
        }
      );

      if (!response.data.success || !Array.isArray(response.data.data)) {
        throw new Error(response.data.message || 'Batch upload failed');
      }

      // 提取URL列表
      return response.data.data.map((item: any) => item.url);
    } catch (error: any) {
      console.error('Batch upload error:', error.message);
      throw error;
    }
  }

  /**
   * 根据文件名推断MIME类型
   */
  private getMimeTypeFromFilename(filename: string): string {
    const ext = filename.split('.').pop()?.toLowerCase() || 'png';
    const mimeTypes: Record<string, string> = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
      bmp: 'image/bmp',
    };
    return mimeTypes[ext] || 'image/png';
  }

  /**
   * 删除文件（兼容接口，实际不删除服务器文件）
   * @param filename 文件名或完整URL
   */
  async deleteFile(filename: string): Promise<void> {
    // 现有上传服务器没有删除接口，暂时不实现
    // 如需删除功能，需要在上传服务器添加对应接口
    console.log('Delete operation not supported by current upload server');
  }
}

export const uploadClient = new UploadClient();

// 为兼容旧代码，保留ossClient导出名
export const ossClient = uploadClient;
