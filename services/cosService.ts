/**
 * 腾讯云COS存储服务
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 提供文件上传、下载、签名URL生成等功能
 * 作为云端渲染系统的唯一交付源
 */

import COS from 'cos-nodejs-sdk-v5';

/**
 * COS配置
 */
export interface COSConfig {
  secretId: string;         // 腾讯云SecretId
  secretKey: string;        // 腾讯云SecretKey
  region: string;           // 地域，如 ap-guangzhou
  bucket: string;           // 存储桶名称
  domain?: string;          // 自定义域名（可选）
  urlExpireSeconds?: number; // URL签名有效期（秒，默认3600）
}

/**
 * 上传选项
 */
export interface UploadOptions {
  key: string;              // 对象键（路径）
  body: Buffer | string;    // 文件内容
  contentType?: string;     // Content-Type
  metadata?: Record<string, string>; // 自定义元数据
}

/**
 * 下载选项
 */
export interface DownloadOptions {
  key: string;              // 对象键（路径）
}

/**
 * 腾讯云COS服务类
 */
export class COSService {
  private cos: COS;
  private config: COSConfig;

  constructor(config: COSConfig) {
    if (!config.secretId || !config.secretKey) {
      throw new Error('[COS] Missing secretId or secretKey');
    }
    if (!config.region || !config.bucket) {
      throw new Error('[COS] Missing region or bucket');
    }

    this.config = {
      urlExpireSeconds: 3600, // 默认1小时
      ...config,
    };

    this.cos = new COS({
      SecretId: config.secretId,
      SecretKey: config.secretKey,
    });

    console.log(`✅ [COS] Initialized (Region: ${config.region}, Bucket: ${config.bucket})`);
  }

  /**
   * 上传文件到COS
   */
  async upload(options: UploadOptions): Promise<{ key: string; url: string }> {
    try {
      const { key, body, contentType, metadata } = options;

      console.log(`[COS] Uploading: ${key}`);

      const result = await new Promise<COS.PutObjectResult>((resolve, reject) => {
        this.cos.putObject(
          {
            Bucket: this.config.bucket,
            Region: this.config.region,
            Key: key,
            Body: body,
            ContentType: contentType,
            Metadata: metadata,
          },
          (err, data) => {
            if (err) {
              reject(err);
            } else {
              resolve(data);
            }
          }
        );
      });

      const url = this.getSignedUrl(key);

      console.log(`✅ [COS] Uploaded: ${key}`);

      return { key, url };
    } catch (error) {
      console.error(`❌ [COS] Upload failed: ${options.key}`, error);
      throw new Error(`[COS] Upload failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * 从COS下载文件
   */
  async download(options: DownloadOptions): Promise<Buffer> {
    try {
      const { key } = options;

      console.log(`[COS] Downloading: ${key}`);

      const result = await new Promise<COS.GetObjectResult>((resolve, reject) => {
        this.cos.getObject(
          {
            Bucket: this.config.bucket,
            Region: this.config.region,
            Key: key,
          },
          (err, data) => {
            if (err) {
              reject(err);
            } else {
              resolve(data);
            }
          }
        );
      });

      if (!result.Body) {
        throw new Error('No body in response');
      }

      const buffer = Buffer.from(result.Body as any);

      console.log(`✅ [COS] Downloaded: ${key} (${buffer.length} bytes)`);

      return buffer;
    } catch (error) {
      console.error(`❌ [COS] Download failed: ${options.key}`, error);
      throw new Error(`[COS] Download failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * 从URL下载文件并上传到COS
   */
  async downloadAndUpload(sourceUrl: string, targetKey: string): Promise<{ key: string; url: string }> {
    try {
      console.log(`[COS] Downloading from URL: ${sourceUrl}`);

      // 下载文件
      const response = await fetch(sourceUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      const contentType = response.headers.get('content-type') || 'application/octet-stream';

      console.log(`[COS] Downloaded ${buffer.length} bytes, uploading to ${targetKey}`);

      // 上传到COS
      return await this.upload({
        key: targetKey,
        body: buffer,
        contentType,
      });
    } catch (error) {
      console.error(`❌ [COS] Download and upload failed`, error);
      throw new Error(`[COS] Download and upload failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * 生成签名URL
   */
  getSignedUrl(key: string, expires?: number): string {
    try {
      const url = this.cos.getObjectUrl({
        Bucket: this.config.bucket,
        Region: this.config.region,
        Key: key,
        Sign: true,
        Expires: expires || this.config.urlExpireSeconds,
      });

      return url;
    } catch (error) {
      console.error(`❌ [COS] Failed to generate signed URL: ${key}`, error);
      throw new Error(`[COS] Failed to generate signed URL: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * 删除文件
   */
  async delete(key: string): Promise<void> {
    try {
      console.log(`[COS] Deleting: ${key}`);

      await new Promise<void>((resolve, reject) => {
        this.cos.deleteObject(
          {
            Bucket: this.config.bucket,
            Region: this.config.region,
            Key: key,
          },
          (err) => {
            if (err) {
              reject(err);
            } else {
              resolve();
            }
          }
        );
      });

      console.log(`✅ [COS] Deleted: ${key}`);
    } catch (error) {
      console.error(`❌ [COS] Delete failed: ${key}`, error);
      throw new Error(`[COS] Delete failed: ${error instanceof Error ? error.message : error}`);
    }
  }

  /**
   * 检查文件是否存在
   */
  async exists(key: string): Promise<boolean> {
    try {
      await new Promise<void>((resolve, reject) => {
        this.cos.headObject(
          {
            Bucket: this.config.bucket,
            Region: this.config.region,
            Key: key,
          },
          (err) => {
            if (err) {
              reject(err);
            } else {
              resolve();
            }
          }
        );
      });

      return true;
    } catch (error: any) {
      if (error?.statusCode === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * 批量删除文件
   */
  async deleteMultiple(keys: string[]): Promise<void> {
    if (keys.length === 0) {
      return;
    }

    try {
      console.log(`[COS] Deleting ${keys.length} files`);

      await new Promise<void>((resolve, reject) => {
        this.cos.deleteMultipleObject(
          {
            Bucket: this.config.bucket,
            Region: this.config.region,
            Objects: keys.map(key => ({ Key: key })),
          },
          (err) => {
            if (err) {
              reject(err);
            } else {
              resolve();
            }
          }
        );
      });

      console.log(`✅ [COS] Deleted ${keys.length} files`);
    } catch (error) {
      console.error(`❌ [COS] Batch delete failed`, error);
      throw new Error(`[COS] Batch delete failed: ${error instanceof Error ? error.message : error}`);
    }
  }
}

/**
 * 创建COS服务实例
 */
export function createCOSService(config: COSConfig): COSService {
  return new COSService(config);
}

/**
 * 全局COS服务实例（单例模式）
 */
let globalCOSService: COSService | null = null;

/**
 * 初始化全局COS服务
 */
export function initCOSService(config: COSConfig): void {
  globalCOSService = new COSService(config);
}

/**
 * 获取全局COS服务实例
 */
export function getCOSService(): COSService {
  if (!globalCOSService) {
    throw new Error('[COS] Service not initialized. Call initCOSService() first.');
  }
  return globalCOSService;
}
