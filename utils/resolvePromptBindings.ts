// 自然语言解析：解析用户 @提及 中的绑定关系

import { PromptImageMention, BlendResolvedBindings, ImageAsset } from '../types/imageAsset';
import { PositionControlExport } from '../types/positionControl';

// 颜色映射
const COLOR_MAP: Record<string, BlendResolvedBindings['characters'][number]['bindToStandIn']['color']> = {
  '红色': 'red', '红': 'red',
  '绿色': 'green', '绿': 'green',
  '蓝色': 'blue', '蓝': 'blue',
  '黄色': 'yellow', '黄': 'yellow',
  '紫色': 'purple', '紫': 'purple',
};

const POSE_MAP: Record<string, BlendResolvedBindings['characters'][number]['bindToStandIn']['pose']> = {
  '站立': 'standing', '站姿': 'standing', '站着': 'standing',
  '坐姿': 'sitting', '坐着': 'sitting', '坐下': 'sitting', '坐': 'sitting',
  '行走': 'walking', '走路': 'walking',
};

/**
 * 解析用户自然语言中的绑定关系
 */
export function resolvePromptBindings(
  rawText: string,
  mentions: PromptImageMention[],
  assets: ImageAsset[],
  positionMeta?: PositionControlExport
): BlendResolvedBindings {
  const result: BlendResolvedBindings = {
    characters: [],
  };

  // 基础句式：@图N 是 角色N
  const characterRolePatterns = [
    /(@图\d+)\s*是\s*(角色\d+)/g,
    /(@图\d+)\s*(作为|设为|对应|用作)\s*(角色\d+)/g,
    /(角色\d+)\s*(使用|采用|参考|绑定)\s*(@图\d+)/g,
  ];

  // 场景图
  const scenePatterns = [
    /(@图\d+)\s*是\s*(场景图|背景图|环境图)/g,
    /(@图\d+)\s*(作为|设为|用作)?\s*(场景|背景|环境)/g,
  ];

  // 站位图
  const positionPatterns = [
    /(@图\d+)\s*是\s*(站位图|3D站位图|当前视角图|位置图)/g,
    /(@图\d+)\s*(作为|设为|用作)?\s*(站位控制|构图控制|位置控制|空间控制)/g,
  ];

  // 深度图
  const depthPatterns = [
    /(@图\d+)\s*是\s*(深度图|3D深度图|空间深度图)/g,
    /(@图\d+)\s*(作为|设为|用作)?\s*(深度控制|深度参考|空间深度控制)/g,
  ];

  // 小人绑定：@图N 角色N 绑定 站立的 红色小人
  const standInPatterns = [
    /(@图\d+)\s*(角色\d+)?\s*绑定\s*(站立|站姿|坐姿|坐着)?的?\s*(红色|绿色|蓝色|黄色|紫色)?小人/g,
    /(红色|绿色|蓝色|黄色|紫色)小人\s*(使用|绑定|对应)\s*(@图\d+)/g,
  ];

  // strict depth 判断
  const strictKeywords = ['严格按照', '必须按照', '强制按照', '严格遵守', '严格依据'];
  const isStrictDepth = strictKeywords.some(kw => rawText.includes(kw)) &&
    (rawText.includes('深度图') || /@图\d+.*深度/.test(rawText));

  // 解析角色绑定
  for (const pattern of characterRolePatterns) {
    let match;
    while ((match = pattern.exec(rawText)) !== null) {
      const mentionText = match[1] || match[3] || '';
      const roleName = match[2] || match[1] || '';

      // 找到对应的 mention
      const mention = mentions.find(m => m.displayText === mentionText);
      if (mention) {
        const existingChar = result.characters.find(c => c.roleName === roleName);
        if (existingChar) {
          existingChar.imageAssetId = mention.imageAssetId;
          existingChar.mentionText = mentionText;
        } else {
          result.characters.push({
            roleName,
            imageAssetId: mention.imageAssetId,
            mentionText,
          });
        }
      }
    }
  }

  // 解析场景图
  for (const pattern of scenePatterns) {
    let match;
    while ((match = pattern.exec(rawText)) !== null) {
      const mentionText = match[1] || '';
      const mention = mentions.find(m => m.displayText === mentionText);
      if (mention && !result.scene) {
        result.scene = { imageAssetId: mention.imageAssetId };
      }
    }
  }

  // 解析站位图
  for (const pattern of positionPatterns) {
    let match;
    while ((match = pattern.exec(rawText)) !== null) {
      const mentionText = match[1] || '';
      const mention = mentions.find(m => m.displayText === mentionText);
      if (mention && !result.positionView) {
        result.positionView = { imageAssetId: mention.imageAssetId };
      }
    }
  }

  // 解析深度图
  for (const pattern of depthPatterns) {
    let match;
    while ((match = pattern.exec(rawText)) !== null) {
      const mentionText = match[1] || '';
      const mention = mentions.find(m => m.displayText === mentionText);
      if (mention && !result.depthMap) {
        result.depthMap = { imageAssetId: mention.imageAssetId, strict: isStrictDepth };
      }
    }
  }

  // 解析小人绑定
  for (const pattern of standInPatterns) {
    let match;
    while ((match = pattern.exec(rawText)) !== null) {
      let mentionText: string;
      let roleName: string | undefined;
      let poseStr: string | undefined;
      let colorStr: string | undefined;

      // 模式1：@图N 角色N 绑定 站立的 红色小人
      if (match[1]?.startsWith('@图')) {
        mentionText = match[1];
        roleName = match[2] || undefined;
        poseStr = match[3];
        colorStr = match[4];
      } else {
        // 模式2：红色小人 使用 @图N
        colorStr = match[1];
        mentionText = match[2];
      }

      const mention = mentions.find(m => m.displayText === mentionText);
      if (mention) {
        const bindToStandIn = {
          color: colorStr ? COLOR_MAP[colorStr] : undefined,
          pose: poseStr ? POSE_MAP[poseStr] : undefined,
        };

        // 如果指定了角色名，绑定到对应角色
        if (roleName) {
          const existingChar = result.characters.find(c => c.roleName === roleName);
          if (existingChar) {
            existingChar.imageAssetId = mention.imageAssetId;
            existingChar.mentionText = mentionText;
            existingChar.bindToStandIn = bindToStandIn;
          } else {
            result.characters.push({
              roleName,
              imageAssetId: mention.imageAssetId,
              mentionText,
              bindToStandIn,
            });
          }
        } else {
          // 未指定角色名，尝试匹配已有角色
          for (const char of result.characters) {
            if (char.imageAssetId === mention.imageAssetId) {
              char.bindToStandIn = bindToStandIn;
              break;
            }
          }
        }

        // 解析小人信息（从 positionMeta）
        if (bindToStandIn.color && bindToStandIn.pose && positionMeta) {
          const standIn = positionMeta.characters.find(
            c => c.color === bindToStandIn!.color && c.pose === bindToStandIn!.pose
          );
          if (standIn) {
            const charRef = result.characters.find(c =>
              c.imageAssetId === mention.imageAssetId || c.roleName === roleName
            );
            if (charRef) {
              charRef.resolvedStandIn = {
                standInId: standIn.id,
                standInLabel: standIn.standInLabel,
                screenBox: standIn.screenBox,
                depthRank: standIn.depthRank,
                depthValue: standIn.depthValue,
                facing: standIn.facing,
              };
            }
          }
        }
      }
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

  return result;
}
