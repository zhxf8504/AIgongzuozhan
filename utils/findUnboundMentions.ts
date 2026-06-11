// Mention 失效状态计算规则 + 未绑定 @图N 检测

import { PromptImageMention } from '../types/imageAsset';

/**
 * 从 rawText 中提取所有 @图N 标签
 */
export function extractMentionLabels(rawText: string): string[] {
  return Array.from(new Set(rawText.match(/@图\d+/g) ?? []));
}

/**
 * 清理失效 mention：只保留 rawText 中实际出现的 mention
 */
export function cleanupMentions(rawText: string, mentions: PromptImageMention[]): PromptImageMention[] {
  const labels = new Set(extractMentionLabels(rawText));
  return mentions.filter((mention) => labels.has(mention.displayText));
}

/**
 * 检测手打/失效/不属于当前节点的 @图N
 * - missing: 该 @图N 属于当前节点（assetLabelMap 中存在），但 mentions 中没有对应记录
 * - not_belong: 该 @图N 不属于当前节点的任何资产
 */
export function findUnboundMentions(
  rawText: string,
  mentions: PromptImageMention[],
  assetLabelMap: Record<string, string>  // imageAssetId → "图N"
): { label: string; reason: 'missing' | 'not_belong' }[] {
  const labels = extractMentionLabels(rawText);
  const boundLabels = new Set(mentions.map(m => m.displayText));
  // assetLabelMap 中包含的标签 = 当前节点的合法图号
  const validLabels = new Set(Object.values(assetLabelMap));

  return labels
    .filter(l => !boundLabels.has(l))
    .map(label => {
      if (validLabels.has(label)) {
        // 该 @图N 属于当前节点，但 mentions 中没有对应记录 → missing
        return { label, reason: 'missing' as const };
      }
      // 该 @图N 不属于当前节点的任何资产 → not_belong
      return { label, reason: 'not_belong' as const };
    });
}
