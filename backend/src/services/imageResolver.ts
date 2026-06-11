// 后端专用图片解析（base64/url/file → Buffer，含大小/格式校验）

import { MAX_IMAGE_BYTES, URL_FETCH_TIMEOUT_MS, ALLOWED_MIME_TYPES, MAX_REDIRECTS } from '../constants/imageLimits';
import { resolveUrlWithSSRFCheck } from '../utils/ssrfCheck';

export interface ResolvedImage {
  buffer: Buffer;
  mimeType: string;
  originalAssetId: string;
  width?: number;
  height?: number;
}

export async function resolveImageInput(input: {
  kind: 'base64' | 'url' | 'file';
  data?: string;
  mimeType?: string;
  url?: string;
  fileId?: string;
  width?: number;
  height?: number;
  assetId: string;
}): Promise<ResolvedImage> {
  if (input.kind === 'base64') {
    if (!input.data) throw new Error('Base64 数据为空');

    const estimatedBytes = Math.ceil(input.data.length * 0.75);
    if (estimatedBytes > MAX_IMAGE_BYTES) {
      throw new Error(`图片大小 ${estimatedBytes} 超过限制 ${MAX_IMAGE_BYTES}`);
    }

    return {
      buffer: Buffer.from(input.data, 'base64'),
      mimeType: input.mimeType || 'image/png',
      originalAssetId: input.assetId,
      width: input.width,
      height: input.height,
    };
  }

  if (input.kind === 'url') {
    if (!input.url) throw new Error('URL 为空');

    // 只允许 http/https
    if (!input.url.startsWith('http://') && !input.url.startsWith('https://')) {
      throw new Error('只允许 http/https URL');
    }

    // SSRF 防护
    const resolved = await resolveUrlWithSSRFCheck(input.url, MAX_REDIRECTS);

    const response = await fetch(resolved.url, {
      redirect: 'error',  // 禁止自动跟随重定向
      signal: AbortSignal.timeout(URL_FETCH_TIMEOUT_MS),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!ALLOWED_MIME_TYPES.includes(contentType.split(';')[0])) {
      throw new Error(`不支持的图片类型: ${contentType}`);
    }

    // Content-Length 预检
    const contentLength = response.headers.get('content-length');
    if (contentLength && Number(contentLength) > MAX_IMAGE_BYTES) {
      throw new Error('图片大小超过限制');
    }

    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      throw new Error('图片大小超过限制');
    }

    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: contentType.split(';')[0],
      originalAssetId: input.assetId,
      width: input.width,
      height: input.height,
    };
  }

  // file 类型（需配合文件存储系统）
  if (input.kind === 'file') {
    throw new Error('File 类型暂不支持，请使用 base64 或 url');
  }

  throw new Error('未知的图片类型');
}
