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
  // 🔧 如果是 HTTPS URL，先下载为 Base64
  if (base64Image.startsWith('https://') || base64Image.startsWith('http://')) {
    console.log('[图片压缩] 检测到 URL 格式，开始下载并转换为 Base64:', base64Image);
    try {
      // 下载图片并转换为 Base64
      const response = await fetch(base64Image);
      if (!response.ok) {
        console.error('[图片压缩] URL 下载失败:', response.status, response.statusText);
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const blob = await response.blob();
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      console.log('[图片压缩] URL 下载完成，大小:', base64Data.length, '字符');

      // 递归调用，对下载的 Base64 图片进行压缩
      return compressBase64Image(base64Data, options);
    } catch (error) {
      console.error('[图片压缩] URL 下载失败，返回原 URL:', error);
      return base64Image; // 下载失败，返回原 URL
    }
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
