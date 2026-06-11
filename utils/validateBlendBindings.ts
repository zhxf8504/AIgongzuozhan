// 校验绑定关系，返回 error/warning 列表

import { BlendResolvedBindings, ImageAsset } from '../types/imageAsset';
import { PositionControlExport } from '../types/positionControl';

export type ValidationIssue = {
  level: 'error' | 'warning';
  code: string;
  message: string;
};

export function validateBlendBindings(
  bindings: BlendResolvedBindings,
  assets: ImageAsset[],
  positionMeta?: PositionControlExport
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // 1. 至少一个角色图绑定
  if (!bindings.characters || bindings.characters.length === 0) {
    issues.push({
      level: 'error',
      code: 'NO_CHARACTER',
      message: '缺少角色图绑定，请在提示词中写：@图N 是 角色N，或在手动面板中选择',
    });
  }

  // 2. 场景图绑定
  if (!bindings.scene?.imageAssetId) {
    issues.push({
      level: 'error',
      code: 'NO_SCENE',
      message: '缺少场景图绑定，请在提示词中写：@图N 是场景图，或在手动面板中选择',
    });
  }

  // 3. 站位图绑定
  if (!bindings.positionView?.imageAssetId) {
    issues.push({
      level: 'error',
      code: 'NO_POSITION_VIEW',
      message: '缺少站位图绑定，请连接 3D站位控制节点 或在提示词中写：@图N 是站位图',
    });
  }

  // 4. 深度图绑定
  if (!bindings.depthMap?.imageAssetId) {
    issues.push({
      level: 'error',
      code: 'NO_DEPTH_MAP',
      message: '缺少深度图绑定，请连接 3D站位控制节点 或在提示词中写：@图N 是深度图',
    });
  }

  // 5. 每个角色绑定了小人颜色
  for (const char of bindings.characters) {
    if (!char.bindToStandIn?.color) {
      issues.push({
        level: 'error',
        code: 'CHAR_NO_STANDIN_COLOR',
        message: `${char.roleName} 未绑定小人颜色，请在提示词中写：${char.mentionText} 绑定 [红色/绿色/蓝色/黄色/紫色]小人`,
      });
    }
  }

  // 6. 绑定的小人存在于 positionMeta
  if (positionMeta) {
    for (const char of bindings.characters) {
      if (char.bindToStandIn?.color) {
        const standIn = positionMeta.characters.find(c => c.color === char.bindToStandIn!.color);
        if (!standIn) {
          issues.push({
            level: 'error',
            code: 'STANDIN_NOT_FOUND',
            message: `${char.roleName} 绑定的小人在站位图中不存在`,
          });
        }
      }
    }
  }

  // 7. 多个角色未绑定同一小人
  const standInUsage = new Map<string, string[]>();
  for (const char of bindings.characters) {
    if (char.bindToStandIn?.color) {
      const key = char.bindToStandIn.color;
      if (!standInUsage.has(key)) standInUsage.set(key, []);
      standInUsage.get(key)!.push(char.roleName);
    }
  }
  for (const [standIn, roles] of standInUsage.entries()) {
    if (roles.length > 1) {
      issues.push({
        level: 'error',
        code: 'DUPLICATE_STANDIN',
        message: `${standIn}小人被多个角色重复绑定：${roles.join('、')}，每个小人只能绑定一个角色`,
      });
    }
  }

  // 9. 图像数据不为空
  const assetIds = new Set(bindings.characters.map(c => c.imageAssetId)
    .concat([bindings.scene?.imageAssetId, bindings.positionView?.imageAssetId, bindings.depthMap?.imageAssetId].filter(Boolean) as string[]));
  for (const id of assetIds) {
    const asset = assets.find(a => a.id === id);
    if (!asset || !asset.image) {
      issues.push({
        level: 'error',
        code: 'EMPTY_IMAGE',
        message: `资产 ${id} 图像数据为空`,
      });
    }
  }

  // 10. 尺寸一致性：currentView 与 depthMap
  if (bindings.positionView && bindings.depthMap && positionMeta) {
    const viewAsset = assets.find(a => a.id === bindings.positionView!.imageAssetId);
    const depthAsset = assets.find(a => a.id === bindings.depthMap!.imageAssetId);
    if (viewAsset?.image && depthAsset?.image) {
      if (viewAsset.image.width !== depthAsset.image.width ||
          viewAsset.image.height !== depthAsset.image.height) {
        issues.push({
          level: 'error',
          code: 'SIZE_MISMATCH',
          message: '站位图、深度图尺寸不一致，请重新导出控制图',
        });
      }
    }
  }

  // 13. 未绑定 @图N 检测（由外部 findUnboundMentions 处理，此处省略）

  // 14. 角色数 vs 小人数
  if (positionMeta && bindings.characters.length > 0) {
    if (bindings.characters.length > positionMeta.characters.length) {
      issues.push({
        level: 'error',
        code: 'CHAR_MORE_THAN_STANDINS',
        message: `站位图里有 ${positionMeta.characters.length} 个小人，但绑定了 ${bindings.characters.length} 个角色`,
      });
    } else if (bindings.characters.length < positionMeta.characters.length) {
      issues.push({
        level: 'warning',
        code: 'CHAR_LESS_THAN_STANDINS',
        message: `站位图里有 ${positionMeta.characters.length} 个小人，但只绑定了 ${bindings.characters.length} 个角色`,
      });
    }
  }

  return issues;
}
