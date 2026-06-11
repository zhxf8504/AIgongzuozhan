// 溶图节点 v3 提示词构建工具函数
// 根据结构化配置自动生成完整强约束提示词

import {
  BlendPromptConfig,
  BlendCharacterConfig,
  BlendColorBinding,
  BlendDepthRule,
  BlendLightingRule,
  BlendResolvedImage,
  BlendPositionLockStrength,
} from '../types';

// ============================================================
// 常量与映射
// ============================================================

const colorNameMap: Record<BlendColorBinding, string> = {
  red: '红色人物',
  green: '绿色人物',
  blue: '蓝色人物',
  yellow: '黄色人物',
  purple: '紫色人物',
  orange: '橙色人物',
  white: '白色人物',
  black: '黑色人物',
  cyan: '青色人物',
  pink: '粉色人物',
  none: '不绑定',
};

// 颜色到空间位置的描述映射（用于替代颜色引用，让模型理解实际位置）
const colorPositionHint: Record<BlendColorBinding, string> = {
  red: '站位主图中红色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  green: '站位主图中绿色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  blue: '站位主图中蓝色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  yellow: '站位主图中黄色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  purple: '站位主图中紫色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  orange: '站位主图中橙色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  white: '站位主图中白色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  black: '站位主图中黑色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  cyan: '站位主图中青色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  pink: '站位主图中粉色小人所在的位置（注意其左右、大小比例和朝向；前后距离由深度图决定）',
  none: '自由站位',
};

// ============================================================
// 默认配置生成
// ============================================================

/**
 * 根据当前引用图片列表自动生成默认溶图配置
 * @param imageIds - 引用素材的 ID 列表（如 ['@图1', '@图2', ...]）
 * @param hasPositionControl - 是否存在 POSITION_CONTROL 节点（存在时 @图1=站位主图, @图2=深度图）
 */
export function createDefaultBlendPromptConfig(
  imageIds: string[],
  hasPositionControl: boolean = false
): BlendPromptConfig {
  const safeImage = (index: number) => imageIds[index] || imageIds[0] || '@图1';

  let characterStartIdx = 1;
  let sceneIdx = 4;
  let depthMapIdx = 5;

  if (hasPositionControl) {
    characterStartIdx = 2;
    sceneIdx = 4;
    depthMapIdx = 1;
  }

  const defaultCharacters: BlendCharacterConfig[] = [
    {
      id: 'char_1',
      roleIndex: 1,
      roleName: '角色1',
      imageId: safeImage(characterStartIdx),
      bindTo: 'red',
      action: '',
    },
    {
      id: 'char_2',
      roleIndex: 2,
      roleName: '角色2',
      imageId: safeImage(characterStartIdx + 1),
      bindTo: 'green',
      action: '',
    },
    {
      id: 'char_3',
      roleIndex: 3,
      roleName: '角色3',
      imageId: safeImage(characterStartIdx + 2),
      bindTo: 'blue',
      action: '',
    },
  ];

  return {
    baseImageId: '@图1',
    maskImageId: null,
    primaryImageId: safeImage(characterStartIdx),
    sceneImageId: safeImage(sceneIdx),
    depthMapId: safeImage(depthMapIdx),
    characters: defaultCharacters,
    aspectRatio: '16:9',
    style: '写实电影感',
    depthRule: 'darkNear_lightFar',
    lightingRule: 'nearDark_farBright',
    positionLockStrength: 'strong',
    advancedPromptEnabled: false,
    advancedPromptText: '',
    version: 3,
  };
}

// ============================================================
// 校验规则
// ============================================================

/**
 * 校验溶图配置，返回错误数组
 */
export function validateBlendPromptConfig(config: BlendPromptConfig): string[] {
  const errors: string[] = [];

  if (config.baseImageId !== '@图1') {
    errors.push('站位主图 / 编辑底图必须是 @图1');
  }

  if (!config.sceneImageId) errors.push('必须选择场景参考图');
  if (!config.depthMapId) errors.push('必须选择深度图');

  if (!config.characters || config.characters.length < 1) {
    errors.push('至少需要 1 个角色');
  }

  if (config.characters && config.characters.length > 6) {
    errors.push('最多只支持 6 个角色');
  }

  config.characters?.forEach((char, index) => {
    if (!char.imageId) {
      errors.push(`角色${index + 1}必须选择参考图`);
    }
    if (char.imageId === '@图1') {
      errors.push(`${char.roleName} 的参考图不能使用 @图1（@图1 固定为站位主图）`);
    }
  });

  if (config.sceneImageId === '@图1') {
    errors.push('场景参考图不能使用 @图1（@图1 固定为站位主图）');
  }

  if (config.depthMapId === '@图1') {
    errors.push('深度图不能使用 @图1（@图1 固定为站位主图）');
  }

  const specialImages = [config.sceneImageId, config.depthMapId];
  const uniqueSpecialImages = new Set(specialImages);

  if (uniqueSpecialImages.size !== specialImages.length) {
    errors.push('场景图、深度图不能使用同一张图片');
  }

  config.characters?.forEach((char) => {
    if (char.imageId === config.sceneImageId) {
      errors.push(`${char.roleName} 的参考图不能同时作为场景图`);
    }
    if (char.imageId === config.depthMapId) {
      errors.push(`${char.roleName} 的参考图不能同时作为深度图`);
    }
  });

  // mask 校验（格式、大小、尺寸由实际文件校验逻辑补充）
  if (config.maskImageId) {
    // 预留：校验 mask 格式、大小、尺寸
  }

  return errors;
}

/**
 * 获取溶图配置警告，返回警告数组
 */
export function getBlendPromptWarnings(config: BlendPromptConfig): string[] {
  const warnings: string[] = [];

  if (config.characters.length >= 5) {
    warnings.push(
      '当前为复杂多人场景，生成稳定性可能下降，建议控制在 4 个角色以内。'
    );
  }

  const bindCount = new Map<string, number>();

  config.characters.forEach((char) => {
    if (char.bindTo !== 'none') {
      bindCount.set(char.bindTo, (bindCount.get(char.bindTo) || 0) + 1);
    }
  });

  bindCount.forEach((count, color) => {
    if (count > 1) {
      warnings.push(
        `检测到多个角色绑定到同一个位置人物：${colorNameMap[color as BlendColorBinding] || color}，可能导致角色重叠或身份混淆。`
      );
    }
  });

  config.characters.forEach((char) => {
    if (char.bindTo === 'none') {
      warnings.push(`${char.roleName} 未绑定位置人物，站位可能不稳定。`);
    }

    if (!char.action?.trim()) {
      warnings.push(`${char.roleName} 未填写动作描述，将使用默认自然动作。`);
    }
  });

  return warnings;
}

// ============================================================
// 提示词构建
// ============================================================

function buildDepthRuleText(depthRule: BlendDepthRule): string {
  const commonStrong =
    `- 深度图是人物前后距离（Z 轴）的唯一依据\n` +
    `- 必须严格按照深度图灰度的相对差值决定人物之间的前后间距，灰度差越大，间距越大\n` +
    `- 灰度相同的人物必须处于同一深度层\n` +
    `- 不得仅凭主观判断改变深度图给出的前后顺序`;

  if (depthRule === 'lightNear_darkFar') {
    return `- 浅色区域 = 更靠近镜头\n- 深色区域 = 更远离镜头\n${commonStrong}`;
  }

  if (depthRule === 'spatialOnly') {
    return (
      `- 深度图是前后距离、遮挡关系、透视层次和景深分布的唯一依据\n` +
      `- 必须严格按照深度图灰度的相对差值决定人物之间的前后间距\n` +
      `- 不强制根据深浅改变整体明暗方向`
    );
  }

  return `- 深色区域 = 更靠近镜头\n- 浅色区域 = 更远离镜头\n${commonStrong}`;
}

function buildLightingRuleText(lightingRule: BlendLightingRule): string {
  if (lightingRule === 'nearBright_farDark') {
    return `最终画面必须遵循"近处亮，远处暗"的规则：
- 镜头近处区域整体更亮、更清晰、更突出
- 镜头远处区域整体更暗、更压光、更有空间氛围
- 明暗过渡要自然，并与场景光线逻辑保持一致`;
  }

  if (lightingRule === 'natural') {
    return `最终画面必须遵循自然场景光影：
- 根据场景参考图的真实光源方向、色温和强弱建立明暗关系
- 深度图只控制空间远近，不强制改变明暗方向
- 明暗过渡要自然，并与场景光线逻辑保持一致`;
  }

  return `最终画面必须遵循"近处暗，远处亮"的规则：
- 镜头近处区域整体更暗、更压光、更有阴影氛围
- 镜头远处区域整体更亮、更通透、更有空气感
- 明暗过渡要自然，并与场景光线逻辑保持一致
- 同时保留电影感和空间纵深感`;
}

/**
 * V4 新增：根据角色绑定和颜色生成 POSITION COORDINATE LOCK 文本
 * 为每个角色输出具体位置描述，不再依赖"严格参考位置图"这种模糊表述。
 */
function buildPositionCoordinateLocks(
  sortedCharacters: BlendCharacterConfig[],
  baseImage: string
): string {
  const boundChars = sortedCharacters.filter((c) => c.bindTo !== 'none');
  if (boundChars.length === 0) return '';

  const lines: string[] = [];
  lines.push('每个角色的画面位置必须锁定在以下坐标范围，不可偏移到其他区域：');
  lines.push('');

  boundChars.forEach((char, idx) => {
    const safeRoleName = char.roleName || `角色${char.roleIndex}`;
    const colorDesc = colorNameMap[char.bindTo];
    lines.push(`[角色 ${idx + 1}] ${safeRoleName}（${char.imageId}）：`);
    lines.push(`  - 绑定${colorDesc}的位置`);
    lines.push(`  - 画面位置：必须出现在站位主图${baseImage}中${colorDesc}所在的左右区域`);
    lines.push(`  - 不允许移动到站位主图中其他颜色的区域`);
    lines.push(`  - 大小比例：对应站位主图中${colorDesc}的体型大小`);
    lines.push(`  - 朝向：与站位主图中${colorDesc}小人一致`);
    lines.push('');
  });

  return lines.join('\n');
}

/**
 * V4 新增：根据角色绑定和深度规则生成 DEPTH ORDER LOCK 文本
 * 明确每个角色的前后顺序，谁最近、谁中景、谁最远。
 */
function buildDepthOrderLocks(
  sortedCharacters: BlendCharacterConfig[],
  depthMap: string,
  depthRule: BlendDepthRule
): string {
  const boundChars = sortedCharacters.filter((c) => c.bindTo !== 'none');
  if (boundChars.length === 0) return '';

  const lines: string[] = [];
  lines.push('每个角色的前后距离顺序必须严格按照深度图决定，不可交换或改变：');
  lines.push('');

  boundChars.forEach((char, idx) => {
    const safeRoleName = char.roleName || `角色${char.roleIndex}`;
    const colorDesc = colorNameMap[char.bindTo];
    lines.push(`[角色 ${idx + 1}] ${safeRoleName}（${char.imageId}）：`);
    lines.push(`  - 对应站位主图中${colorDesc}的前后距离`);
    lines.push(`  - 前后关系：由${depthMap}深度图中对应${colorDesc}位置的灰度值决定`);
    if (depthRule === 'lightNear_darkFar') {
      lines.push(`  - 深度图灰度越浅 = 越近；灰度越深 = 越远`);
    } else if (depthRule === 'darkNear_lightFar') {
      lines.push(`  - 深度图灰度越深 = 越近；灰度越浅 = 越远`);
    } else {
      lines.push(`  - 深度图灰度的相对差值决定前后间距，灰度差越大间距越大`);
    }
    lines.push(`  - 不允许改变${safeRoleName}在画面中的前后顺序`);
    lines.push('');
  });

  lines.push('全局规则：');
  lines.push('- 深度图灰度最近的角色必须画成近景最大，深度图灰度最远的角色必须画成远景最小');
  lines.push('- 不允许最近的角色被画远，不允许最远的角色被画近');
  lines.push('- 任何与深度图冲突的空间判断都必须让位于深度图');
  lines.push('');

  return lines.join('\n');
}

/**
 * 根据结构化配置自动生成完整强约束提示词（V4 升级：增加坐标锁定和深度顺序锁定）
 */
export function buildBlendPrompt(config: BlendPromptConfig): string {
  if (config.advancedPromptEnabled && config.advancedPromptText?.trim()) {
    return config.advancedPromptText.trim();
  }

  const baseImage = config.baseImageId; // @图1，固定站位主图
  const sceneImage = config.sceneImageId;
  const depthMap = config.depthMapId;
  const lockStrength = config.positionLockStrength || 'strong';

  const sortedCharacters = [...config.characters].sort(
    (a, b) => a.roleIndex - b.roleIndex
  );

  const referenceMapText = [
    `${baseImage} = 站位主图 / 编辑底图（只用于控制人物站位、朝向、左右关系(XY轴)、人物大小比例和镜头视角；前后距离(Z轴)由深度图决定）`,
    ...sortedCharacters.map((char) => {
      const safeRoleName = char.roleName || `角色${char.roleIndex}`;
      return `${char.imageId} = ${safeRoleName}参考图`;
    }),
    `${sceneImage} = 场景参考图`,
    `${depthMap} = 深度图（人物前后距离Z轴、遮挡关系、透视层次的唯一依据）`,
  ].join('\n');

  const bindingText = sortedCharacters
    .filter((char) => char.bindTo !== 'none')
    .map((char) => {
      const safeRoleName = char.roleName || `角色${char.roleIndex}`;
      return `- ${safeRoleName}（${char.imageId}的人物）必须放在${colorPositionHint[char.bindTo]}`;
    })
    .join('\n');

  const unboundText = sortedCharacters
    .filter((char) => char.bindTo === 'none')
    .map((char) => {
      const safeRoleName = char.roleName || `角色${char.roleIndex}`;
      return `- ${safeRoleName}（${char.imageId}的人物）未绑定具体位置，请根据画面逻辑自然安排`;
    })
    .join('\n');

  const actionText = sortedCharacters
    .map((char) => {
      const safeRoleName = char.roleName || `角色${char.roleIndex}`;
      const action =
        char.action?.trim() ||
        '保持自然动作，并符合站位主图中的姿态和朝向';
      return `- ${safeRoleName}：{${action}}`;
    })
    .join('\n');

  const identityText = sortedCharacters
    .map((char) => {
      const safeRoleName = char.roleName || `角色${char.roleIndex}`;
      return `- ${safeRoleName}：严格保留 ${char.imageId} 中的人物身份、五官、脸型、发型、服装、体型、年龄感和气质。`;
    })
    .join('\n');

  const depthRuleText = buildDepthRuleText(config.depthRule);
  const lightingRuleText = buildLightingRuleText(config.lightingRule);

  // V4 新增：位置坐标锁定
  const positionCoordinateLocks = buildPositionCoordinateLocks(sortedCharacters, baseImage);
  // V4 新增：深度顺序锁定
  const depthOrderLocks = buildDepthOrderLocks(sortedCharacters, depthMap, config.depthRule);

  // V4 新增：锁定强度强化表述
  let lockStrengthText = '';
  if (lockStrength === 'veryStrong') {
    lockStrengthText = `\n[POSITION PRIORITY OVERRIDE]\n位置优先级高于画面美观，角色必须优先服从站位图和深度图。位置正确是第一优先级，构图美感是第二优先级。\n`;
  } else if (lockStrength === 'strong') {
    lockStrengthText = `\n[POSITION PRIORITY - STRONG]\n角色位置和前后关系是强约束条件，不可为了构图美感而偏移角色位置。\n`;
  }

  const complexSceneText =
    sortedCharacters.length >= 5
      ? `
[COMPLEX MULTI-CHARACTER CONTROL]
当前为复杂多人场景，请优先保证：
- 不遗漏任何已绑定角色
- 不混淆角色身份
- 不交换角色站位
- 不让多名角色重叠或融合成一个人
- 每个角色都必须拥有清晰独立的身体轮廓和合理遮挡关系
`
      : '';

  return `
[REFERENCE MAP]
${referenceMapText}

[PRIMARY GOAL]
请生成一张最终融合图，画面中必须同时出现 ${sortedCharacters.length} 个角色，一个都不能少。
将所有角色自然融入${sceneImage}场景中，严格按${baseImage}确定左右位置与朝向，严格按${depthMap}确定前后距离与遮挡关系。
最终画面必须同时满足：人物身份一致、场景统一、站位准确、空间前后关系清晰、镜头视角合理、明暗层次自然。

[MANDATORY CHARACTER COUNT = ${sortedCharacters.length}]
最终画面中必须出现以下全部 ${sortedCharacters.length} 个角色，缺少任何一个都算失败：
${sortedCharacters.map((char) => {
  const safeRoleName = char.roleName || `角色${char.roleIndex}`;
  const posDesc = char.bindTo !== 'none' ? `→ 放在站位主图中${colorNameMap[char.bindTo]}的位置` : '→ 自由站位';
  return `- ${safeRoleName}（参考${char.imageId}的外貌）${posDesc}`;
}).join('\n')}

[HARD IDENTITY LOCK]
严格保留所有角色参考图中人物各自的身份特征，不可混淆，不可替换，不可重设计。
所有角色参考图的权重相同，每个角色的身份特征同等重要。

${identityText}

[POSITION BINDING]
${baseImage}（站位主图）中有不同颜色的小人，每个颜色代表一个角色应该站的位置。
请仔细观察${baseImage}中每个彩色小人的：左右位置、身体朝向、面向方向、大致大小比例。
注意：前后距离（Z 轴远近）不由站位主图决定，而由深度图${depthMap}决定。
然后将对应角色精确放在该位置：

${bindingText || '- 当前未设置具体绑定，请根据角色顺序和站位主图中小人的位置合理安排。'}
${unboundText ? `\n${unboundText}` : ''}

关键规则：
- 每个角色的位置、大小、朝向必须严格对应站位主图中该颜色小人的位置、大小、朝向
- 不同角色之间不能交换位置
- 角色A绑定了某颜色，就必须在那个颜色小人的位置，不能跑到别的颜色的位置
- 站位主图只用于确定位置关系，最终画面中不要出现彩色小人、网格、文字或辅助标记

[POSITION COORDINATE LOCK]
${positionCoordinateLocks}

[DEPTH CONTROL - HIGHEST PRIORITY FOR Z-AXIS]
${depthMap}（深度图）是整张画面前后空间关系的最高权威来源。必须严格遵守：
${depthRuleText}

深度图唯一且强制地决定：
- 人物之间的前后距离（Z 轴）
- 人物与场景的空间层次与遮挡关系
- 透视关系与远近比例
- 景深分布

任何与深度图冲突的空间判断都必须让位于深度图。
深度图不能直接出现在最终画面中。

[DEPTH ORDER LOCK]
${depthOrderLocks}

[LIGHTING RULE]
${lightingRuleText}

${lockStrengthText}
[SCENE INTEGRATION]
所有角色必须自然融入${sceneImage}场景中，要求：
- 透视统一
- 比例统一
- 光线方向统一
- 色温统一
- 阴影统一
- 清晰度统一
- 氛围统一
- 人物与地面接触真实
- 人物不能悬浮
- 不得出现拼贴感
- 不得出现错误遮挡
- 不得出现比例异常
- 不得出现人物变形或严重变脸

[ACTION]
${actionText}
${complexSceneText}
[STRICT CONSTRAINTS]
画面中必须出现全部 ${sortedCharacters.length} 个角色，少一个就是错误
不要增加无关人物
不要遗漏已设置角色（必须全部出现）
不要改变角色身份
不要交换角色站位
不要将两个角色合并成一个人
不要忽略站位主图
必须严格按深度图${depthMap}的灰度关系决定人物前后距离，任何偏离都是错误
不要把站位主图的彩色小人、网格、文字或辅助标记生成出来
不要把深度图生成出来
不要文字
不要水印
不要Logo
不要分屏
不要输出参考图排版
不要输出角色设定图布局

[OUTPUT]
输出 1 张最终融合图，${config.aspectRatio || '16:9'}，画面风格与角色参考图保持一致，高细节，统一光影，空间层次清晰。
`.trim();
}

// ============================================================
// 图片收集与排序
// ============================================================

/**
 * 从图片编号字符串中提取数字
 */
function getImageNumber(imageId: string): number {
  const match = imageId.match(/@图(\d+)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

/**
 * 根据配置收集需要发送给模型的图片，保证 @图1 永远排第一
 */
export function collectBlendImages(
  config: BlendPromptConfig,
  allImages: BlendResolvedImage[]
): BlendResolvedImage[] {
  const usedImageIds = new Set<string>();

  // @图1 永远强制第一
  usedImageIds.add(config.baseImageId);

  config.characters.forEach((char) => {
    usedImageIds.add(char.imageId);
  });

  usedImageIds.add(config.sceneImageId);
  usedImageIds.add(config.depthMapId);

  // 如果有遮罩图，也加入
  if (config.maskImageId) {
    usedImageIds.add(config.maskImageId);
  }

  const result = allImages
    .filter((img) => usedImageIds.has(img.imageId))
    .sort((a, b) => {
      // @图1 永远强制第一
      if (a.imageId === config.baseImageId) return -1;
      if (b.imageId === config.baseImageId) return 1;
      return getImageNumber(a.imageId) - getImageNumber(b.imageId);
    });

  return result;
}

/**
 * 旧数据兼容迁移：将 v2 旧配置迁移为 v3 配置
 * @param oldConfig - 旧版配置
 * @param imageIds - 引用素材的 ID 列表
 * @param hasPositionControl - 是否存在 POSITION_CONTROL 节点
 */
export function migrateBlendConfigFromV2(
  oldConfig: any,
  imageIds: string[],
  hasPositionControl: boolean = false
): { config: BlendPromptConfig; needsUserAction: boolean; warning?: string } {
  let needsUserAction = false;
  let warning: string | undefined;

  // 检测旧配置中 @图1 是否被用作角色图
  if (oldConfig.characters?.some((c: any) => c.imageId === '@图1')) {
    needsUserAction = true;
    warning =
      '旧配置中 @图1 被用作角色图。v3 版本要求 @图1 固定为站位主图 / 编辑底图，请重新配置角色图。';
  }

  // 基于现有图片生成默认配置
  const config = createDefaultBlendPromptConfig(imageIds, hasPositionControl);

  // 保留旧 prompt 到高级模式
  if (oldConfig.prompt || oldConfig.userNote) {
    config.advancedPromptEnabled = true;
    config.advancedPromptText = oldConfig.prompt || oldConfig.userNote || '';
  }

  // 如果旧配置存在 positionMapId，迁移为 baseImageId（固定为 @图1）
  if (oldConfig.positionMapId) {
    config.baseImageId = '@图1';
  }

  return { config, needsUserAction, warning };
}
