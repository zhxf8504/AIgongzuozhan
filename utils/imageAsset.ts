// 前端图片资产管理（dataURL拆分、previewUrl、imageAssetId绑定）

import { ImageAsset, ImageInput } from '../types/imageAsset';

let assetCounter = 0;

export function generateAssetId(): string {
  return `asset_${Date.now()}_${++assetCounter}`;
}

// 计算图片 hash（用于 stale 检测）
export async function computeImageHash(input: ImageInput): Promise<string | undefined> {
  if (input.kind === 'base64') {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(input.data.substring(0, 1000));
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('')
        .substring(0, 16);
    } catch {
      return undefined;
    }
  }
  // URL 和 file 类型前端无法可靠计算内容 hash
  return undefined;
}

// 生成 previewUrl
export function createPreviewUrl(input: ImageInput): string {
  if (input.kind === 'base64') {
    return `data:${input.mimeType};base64,${input.data}`;
  }
  if (input.kind === 'url') {
    return input.url;
  }
  // file 类型暂不处理
  return '';
}

// 创建 ImageAsset
export function createImageAsset(
  label: string,
  sourceNodeId: string,
  image: ImageInput,
  kind: ImageAsset['kind'] = 'reference',
  meta?: ImageAsset['meta']
): ImageAsset {
  const id = generateAssetId();
  return {
    id,
    label,
    sourceNodeId,
    image,
    kind,
    meta,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
