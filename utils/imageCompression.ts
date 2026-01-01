/**
 * 图片压缩工具
 * 解决 Base64 图片数据过大导致的请求超时问题
 */

export interface CompressionOptions {
  maxWidth?: number;        // 最大宽度，默认 1024
  maxHeight?: number;       // 最大高度，默认 1024
  quality?: number;         // 压缩质量 0-1，默认 0.8
  mimeType?: string;        // 输出格式，默认 'image/jpeg'
}

/**
 * 压缩 Base64 图片
 * @param base64Image - Base64 格式的图片（data:image/...;base64,xxx）或 HTTPS URL
 * @param options - 压缩选项
 * @returns 压缩后的 Base64 图片或原 URL
 */
export async function compressBase64Image(
  base64Image: string,
  options: CompressionOptions = {}
): Promise<string> {
  // 如果已经是 HTTPS URL，直接返回（无需压缩）
  if (base64Image.startsWith('https://') || base64Image.startsWith('http://')) {
    console.log('[图片压缩] 检测到 URL 格式，跳过压缩:', base64Image);
    return base64Image;
  }

  // 如果不是有效的 Base64 格式，直接返回
  if (!base64Image.startsWith('data:')) {
    console.warn('[图片压缩] 无效的图片格式，跳过压缩:', base64Image.substring(0, 50));
    return base64Image;
  }

  const {
    maxWidth = 1024,
    maxHeight = 1024,
    quality = 0.8,
    mimeType = 'image/jpeg'
  } = options;

  return new Promise((resolve, reject) => {
    try {
      const img = new Image();

      img.onload = () => {
        // 计算缩放比例
        let { width, height } = img;
        let scale = 1;

        if (width > maxWidth || height > maxHeight) {
          const widthScale = maxWidth / width;
          const heightScale = maxHeight / height;
          scale = Math.min(widthScale, heightScale);
        }

        const targetWidth = Math.floor(width * scale);
        const targetHeight = Math.floor(height * scale);

        // 创建 canvas 进行压缩
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('无法获取 Canvas 上下文'));
          return;
        }

        // 绘制压缩后的图片
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        // 转换为 Base64
        const compressedBase64 = canvas.toDataURL(mimeType, quality);

        console.log(`[图片压缩] 原始: ${base64Image.length} bytes → 压缩后: ${compressedBase64.length} bytes (${Math.round(compressedBase64.length / base64Image.length * 100)}%)`);
        console.log(`[图片压缩] 尺寸: ${width}x${height} → ${targetWidth}x${targetHeight}`);

        resolve(compressedBase64);
      };

      img.onerror = () => {
        reject(new Error('图片加载失败'));
      };

      img.src = base64Image;
    } catch (error) {
      reject(error);
    }
  });
}

/**
 * 批量压缩多张 Base64 图片
 * @param base64Images - Base64 图片数组
 * @param options - 压缩选项
 * @returns 压缩后的 Base64 图片数组
 */
export async function compressBase64Images(
  base64Images: string[],
  options: CompressionOptions = {}
): Promise<string[]> {
  const compressionPromises = base64Images.map(img =>
    compressBase64Image(img, options)
  );

  return Promise.all(compressionPromises);
}
