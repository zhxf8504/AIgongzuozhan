/**
 * RunningHub 图片上传服务
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 支持图生图（Img2Img）场景，将图片上传到 RunningHub 服务器
 * API 参考：https://docs.runninghub.cn/api/upload
 */

import fetch from 'node-fetch';
import FormData from 'form-data';
import fs from 'fs';
import { Readable } from 'stream';

/**
 * RunningHub 图片上传配置
 */
export interface RunningHubUploadConfig {
  apiKey: string;
  baseUrl?: string;
}

/**
 * 图片上传选项
 */
export interface UploadImageOptions {
  // Buffer 或文件路径或 URL
  image: Buffer | string;
  // 图片名称（可选）
  filename?: string;
}

/**
 * 上传响应
 */
export interface UploadImageResponse {
  success: boolean;
  path: string;      // RunningHub 服务器上的图片路径
  url: string;       // 图片访问 URL
  message?: string;
}

/**
 * RunningHub 图片上传服务
 */
export class RunningHubUploadService {
  private config: RunningHubUploadConfig;

  constructor(config: RunningHubUploadConfig) {
    this.config = {
      baseUrl: 'https://www.runninghub.cn',
      ...config,
    };
  }

  /**
   * 上传图片到 RunningHub
   * @param options 上传选项
   * @returns 上传结果（包含服务器路径）
   */
  async uploadImage(options: UploadImageOptions): Promise<UploadImageResponse> {
    try {
      const { image, filename = 'image.png' } = options;

      // 构造表单数据
      const form = new FormData();

      if (Buffer.isBuffer(image)) {
        // 从 Buffer 上传
        const stream = Readable.from(image);
        form.append('file', stream, {
          filename,
          contentType: 'image/png',
        });
      } else if (image.startsWith('http://') || image.startsWith('https://')) {
        // 从 URL 下载并上传
        const response = await fetch(image);
        if (!response.ok) {
          throw new Error(`Failed to download image from URL: ${response.statusText}`);
        }

        const buffer = await response.buffer();
        const stream = Readable.from(buffer);
        form.append('file', stream, {
          filename,
          contentType: 'image/png',
        });
      } else {
        // 从文件路径上传
        form.append('file', fs.createReadStream(image), {
          filename,
        });
      }

      // 调用 RunningHub 上传 API
      const uploadUrl = `${this.config.baseUrl}/task/openapi/upload`;

      const response = await fetch(uploadUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.config.apiKey}`,
          ...form.getHeaders(),
        },
        body: form,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`Upload failed: ${response.status} ${response.statusText}\n${error}`);
      }

      const result: any = await response.json();

      // RunningHub API 返回格式示例：
      // {
      //   "code": 200,
      //   "data": {
      //     "path": "/upload/2026/01/18/xxx.png",
      //     "url": "https://cdn.runninghub.cn/upload/2026/01/18/xxx.png"
      //   },
      //   "message": "success"
      // }

      if (result.code !== 200) {
        throw new Error(`Upload failed: ${result.message || 'Unknown error'}`);
      }

      return {
        success: true,
        path: result.data.path,
        url: result.data.url || `${this.config.baseUrl}${result.data.path}`,
        message: result.message,
      };
    } catch (error: any) {
      console.error('[RunningHubUpload] Failed to upload image:', error);
      throw new Error(`Failed to upload image to RunningHub: ${error.message}`);
    }
  }

  /**
   * 批量上传图片
   * @param images 图片数组
   * @returns 上传结果数组
   */
  async uploadImages(images: UploadImageOptions[]): Promise<UploadImageResponse[]> {
    return Promise.all(images.map(img => this.uploadImage(img)));
  }
}

/**
 * 全局单例实例
 */
let globalUploadService: RunningHubUploadService | null = null;

/**
 * 初始化上传服务
 */
export function initRunningHubUpload(config: RunningHubUploadConfig): void {
  globalUploadService = new RunningHubUploadService(config);
  console.log('✅ [RunningHubUpload] Upload service initialized');
}

/**
 * 获取上传服务实例
 */
export function getRunningHubUpload(): RunningHubUploadService {
  if (!globalUploadService) {
    throw new Error('RunningHub upload service not initialized. Call initRunningHubUpload() first.');
  }
  return globalUploadService;
}

/**
 * 便捷函数：直接上传图片
 */
export async function uploadToRunningHub(
  image: Buffer | string,
  filename?: string
): Promise<UploadImageResponse> {
  const service = getRunningHubUpload();
  return service.uploadImage({ image, filename });
}
