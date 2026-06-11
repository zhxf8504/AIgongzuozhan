// 安全剥离 data:image/png;base64, 前缀

const MAX_BASE64_LENGTH = 10 * 1024 * 1024; // 10MB

export interface NormalizedDataUrl {
  prefix: string;
  mimeType: string;
  pureBase64: string;
}

export function normalizeDataUrl(dataUrl: string): NormalizedDataUrl {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('无效的 dataURL 格式');
  }

  const mimeType = match[1];
  const pureBase64 = match[2];

  if (pureBase64.length > MAX_BASE64_LENGTH) {
    throw new Error(`Base64 数据长度超过限制 (${MAX_BASE64_LENGTH} 字符)`);
  }

  return {
    prefix: `data:${mimeType};base64,`,
    mimeType,
    pureBase64,
  };
}

export function stripDataUrlPrefix(dataUrl: string): string {
  const match = dataUrl.match(/^data:[^;]+;base64,(.+)$/);
  return match ? match[1] : dataUrl;
}
