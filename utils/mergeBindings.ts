// 手动绑定与自动解析的字段级合并策略

import { BlendResolvedBindings } from '../types/imageAsset';

export function mergeBindings(params: {
  autoBindings: BlendResolvedBindings;
  manualBindings?: BlendResolvedBindings;
}): BlendResolvedBindings {
  const { autoBindings, manualBindings } = params;
  if (!manualBindings) return autoBindings;

  const result = structuredClone(autoBindings);

  // 字段级覆盖：只覆盖手动设置的非空字段
  if (manualBindings.scene?.imageAssetId) {
    result.scene = manualBindings.scene;
  }
  if (manualBindings.positionView?.imageAssetId) {
    result.positionView = manualBindings.positionView;
  }
  if (manualBindings.depthMap?.imageAssetId) {
    result.depthMap = manualBindings.depthMap;
  }
  // 道具/参考图
  if (manualBindings.props?.length) {
    result.props = manualBindings.props;
  }
  if (manualBindings.references?.length) {
    result.references = manualBindings.references;
  }
  // 风格图
  if (manualBindings.styles?.length) {
    result.styles = manualBindings.styles;
  }
  // 角色逐个覆盖/新增
  if (manualBindings.characters?.length) {
    for (const mc of manualBindings.characters) {
      const target = result.characters.find(c => c.roleName === mc.roleName);
      if (target) {
        if (mc.imageAssetId) target.imageAssetId = mc.imageAssetId;
        if (mc.bindToStandIn) target.bindToStandIn = mc.bindToStandIn;
        if (mc.mentionText) target.mentionText = mc.mentionText;
        if (mc.resolvedStandIn) target.resolvedStandIn = mc.resolvedStandIn;
      } else {
        result.characters.push(mc);
      }
    }
    // 按角色编号排序
    const getSortNum = (name: string) => {
      const num = parseInt(name.replace(/\D/g, ''), 10);
      return isNaN(num) ? Infinity : num;
    };
    result.characters.sort((a, b) => {
      const numA = getSortNum(a.roleName);
      const numB = getSortNum(b.roleName);
      if (numA !== numB) return numA - numB;
      return a.roleName.localeCompare(b.roleName);
    });
  }

  return result;
}
