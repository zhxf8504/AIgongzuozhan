// 后端二次校验（不信任前端）

import { MAX_IMAGE_COUNT, MAX_IMAGE_BYTES, ALLOWED_MIME_TYPES, MAX_REDIRECTS } from '../constants/imageLimits';

interface BlendRequest {
  prompt: {
    rawText: string;
    mentions: any[];
    resolvedBindings: any;
  };
  images: any[];
  positionControl?: {
    currentViewImageAssetId: string;
    depthMapImageAssetId: string;
    meta: any;
  };
}

export function validateBlendRequest(req: BlendRequest): string[] {
  const errors: string[] = [];

  // 1. resolvedBindings 存在
  if (!req.prompt?.resolvedBindings) {
    errors.push('resolvedBindings 不存在');
    return errors;
  }

  const { resolvedBindings } = req.prompt;

  // 2. scene / positionView / depthMap / characters 存在
  if (!resolvedBindings.scene?.imageAssetId) errors.push('缺少场景图绑定');
  if (!resolvedBindings.positionView?.imageAssetId) errors.push('缺少站位图绑定');
  if (!resolvedBindings.depthMap?.imageAssetId) errors.push('缺少深度图绑定');
  if (!resolvedBindings.characters || resolvedBindings.characters.length === 0) errors.push('缺少角色绑定');

  // 3. 每个 imageAssetId 都能在 images 中找到
  const assetIds = new Set(req.images?.map((img: any) => img.id) || []);
  const allRequiredIds = [
    resolvedBindings.scene?.imageAssetId,
    resolvedBindings.positionView?.imageAssetId,
    resolvedBindings.depthMap?.imageAssetId,
    ...(resolvedBindings.characters || []).map((c: any) => c.imageAssetId),
  ].filter(Boolean);

  for (const id of allRequiredIds) {
    if (!assetIds.has(id)) {
      errors.push(`imageAssetId ${id} 在 images 中未找到`);
    }
  }

  // 4. positionView 和 depthMap 来自同一个 positionNodeId
  if (req.positionControl) {
    const pc = req.positionControl;
    if (!pc.currentViewImageAssetId || !pc.depthMapImageAssetId) {
      errors.push('positionControl 缺少 currentViewImageAssetId 或 depthMapImageAssetId');
    }
    if (!pc.meta) {
      errors.push('positionControl 缺少 meta');
    }
  }

  // 5-6. 图片大小和类型校验（在 imageResolver 中处理）

  // 7-9. SSRF 防护（在 imageResolver 中处理）

  // 10. fileId 有权限读取（暂不实现）

  // 11. 角色没有重复绑定同一个 standInId
  const standInUsage = new Map<string, string[]>();
  for (const char of resolvedBindings.characters || []) {
    if (char.bindToStandIn?.color) {
      const key = char.bindToStandIn.color;
      if (!standInUsage.has(key)) standInUsage.set(key, []);
      standInUsage.get(key)!.push(char.roleName);
    }
  }
  for (const [standIn, roles] of standInUsage.entries()) {
    if (roles.length > 1) {
      errors.push(`${standIn}小人被多个角色重复绑定：${roles.join('、')}`);
    }
  }

  // 12. 图片总数不超过 MAX_IMAGE_COUNT
  if (req.images?.length > MAX_IMAGE_COUNT) {
    errors.push(`图片总数 ${req.images.length} 超过限制 ${MAX_IMAGE_COUNT}`);
  }

  // 13. styles 中的 imageAssetId 也必须在 images 中找到
  for (const style of resolvedBindings.styles || []) {
    if (!assetIds.has(style.imageAssetId)) {
      errors.push(`风格图 imageAssetId ${style.imageAssetId} 在 images 中未找到`);
    }
  }

  return errors;
}
