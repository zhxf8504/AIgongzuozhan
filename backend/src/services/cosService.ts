/**
 * 腾讯云 COS 对象存储服务
 */
import COS from 'cos-nodejs-sdk-v5';
import config from '../config';

export class COSService {
  private cos: COS;
  private bucket: string;
  private region: string;

  constructor() {
    this.bucket = config.cos.bucket;
    this.region = config.cos.region;

    this.cos = new COS({
      SecretId: config.cos.secretId,
      SecretKey: config.cos.secretKey,
    });
  }

  /**
   * 上传 Base64 图片到 COS
   */
  async uploadBase64Image(base64Data: string, key: string): Promise<string> {
    // 去掉 data:image/xxx;base64, 前缀
    const base64Content = base64Data.replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Content, 'base64');

    return new Promise((resolve, reject) => {
      this.cos.putObject(
        {
          Bucket: this.bucket,
          Region: this.region,
          Key: key,
          Body: buffer,
          ContentType: 'image/jpeg',
        },
        (err, data) => {
          if (err) {
            reject(err);
          } else {
            const url = `https://${this.bucket}.cos.${this.region}.myqcloud.com/${key}`;
            resolve(url);
          }
        }
      );
    });
  }

  /**
   * 从 COS 下载图片为 Base64
   */
  async downloadImageAsBase64(key: string): Promise<string> {
    return new Promise((resolve, reject) => {
      this.cos.getObject(
        {
          Bucket: this.bucket,
          Region: this.region,
          Key: key,
        },
        (err, data) => {
          if (err) {
            reject(err);
          } else {
            if (data.Body instanceof Buffer) {
              const base64 = data.Body.toString('base64');
              const mimeType = data.headers?.['content-type'] || 'image/jpeg';
              resolve(`data:${mimeType};base64,${base64}`);
            } else {
              reject(new Error('Unexpected response body type'));
            }
          }
        }
      );
    });
  }

  /**
   * 生成唯一的文件 key
   */
  generateKey(prefix: string, ext: string = 'jpg'): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 8);
    return `${prefix}/${timestamp}-${random}.${ext}`;
  }
}

export const cosService = new COSService();
