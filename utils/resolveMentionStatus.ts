// Mention 失效状态计算规则

import { PromptImageMention, ImageAsset } from '../types/imageAsset';

export function resolveMentionStatus(
  mention: PromptImageMention,
  assets: ImageAsset[]
): 'valid' | 'missing' | 'stale' {
  const asset = assets.find(a => a.id === mention.imageAssetId);

  if (!asset) return 'missing';

  if (asset.image.hash && mention.snapshotHash && asset.image.hash !== mention.snapshotHash) {
    return 'stale';
  }

  return 'valid';
}
