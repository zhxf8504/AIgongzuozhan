/**
 * 图片处理工具函数
 */

/**
 * 将 base64 图片转换为 Blob URL
 * @param base64String - base64 格式的图片字符串（可以带或不带 data:image/xxx;base64, 前缀）
 * @returns Blob URL 字符串
 */
export function base64ToBlobUrl(base64String: string): string {
  try {
    // 如果已经是 blob URL 或 http(s) URL，直接返回
    if (base64String.startsWith('blob:') || base64String.startsWith('http://') || base64String.startsWith('https://')) {
      return base64String;
    }

    // 如果不是 base64 格式，直接返回
    if (!base64String.startsWith('data:image/')) {
      return base64String;
    }

    // 提取 MIME 类型和 base64 数据
    const [header, data] = base64String.split(',');
    const mimeMatch = header.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';

    // 将 base64 解码为二进制数据
    const binaryString = atob(data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // 创建 Blob 对象
    const blob = new Blob([bytes], { type: mime });

    // 生成 Blob URL
    return URL.createObjectURL(blob);
  } catch (error) {
    console.error('Failed to convert base64 to blob URL:', error);
    // 转换失败时返回原始字符串
    return base64String;
  }
}

/**
 * 释放 Blob URL（避免内存泄漏）
 * @param blobUrl - 要释放的 Blob URL
 */
export function revokeBlobUrl(blobUrl: string): void {
  if (blobUrl.startsWith('blob:')) {
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * 判断字符串是否为 base64 图片
 * @param str - 要检查的字符串
 * @returns 是否为 base64 图片
 */
export function isBase64Image(str: string): boolean {
  return typeof str === 'string' && str.startsWith('data:image/');
}
