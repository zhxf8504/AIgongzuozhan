// 增强 Prompt 构建（唯一权威 Prompt 模板来源）

interface BindingCharacter {
  roleName: string;
  mentionText: string;
  standInLabel?: string;
  standInColor?: string;
  standInPose?: string;
  screenBox?: { x: number; y: number; width: number; height: number };
  depthRank?: number;
  depthValue?: number;
  facing?: string;
}

interface BlendPromptParams {
  characters: BindingCharacter[];
  sceneImageIndex: number;
  positionViewImageIndex: number;
  depthMapImageIndex: number;
  otherImageIndices: number[];
  userRawText: string;
  depthMode: 'near_white' | 'near_black';
  strictDepth: boolean;
}

export function buildBlendPrompt(params: BlendPromptParams): string {
  const {
    characters,
    sceneImageIndex,
    positionViewImageIndex,
    depthMapImageIndex,
    otherImageIndices,
    userRawText,
    depthMode,
    strictDepth: _strictDepth,
  } = params;

  let prompt = `你将收到多张输入图像。请严格按照以下绑定关系进行图像融合，不要自行猜测图片用途。

【图片绑定】
- 输入图1 = 场景/背景参考图（输入图${sceneImageIndex + 1}）。用于环境、光照、空间氛围。
`;

  characters.forEach((char, idx) => {
    prompt += `- 输入图${idx + 2} = ${char.mentionText} ${char.roleName}参考图。用于人物身份、面部、服饰。`;
    if (char.standInLabel) {
      prompt += ` 绑定到站位图中的${char.standInLabel}。`;
    }
    prompt += `\n`;
  });

  prompt += `- 输入图${positionViewImageIndex + 1} = 3D站位控制图。它只用于控制角色的左右位置、朝向、大致大小和镜头构图，不作为最终画风参考，也不用于决定前后距离。
- 输入图${depthMapImageIndex + 1} = 3D空间深度图。专用于且唯一用于决定人物前后距离（Z轴）、遮挡关系和透视关系，优先级高于站位图中的远近暗示。`;

  if (otherImageIndices.length > 0) {
    prompt += `\n- 输入图${otherImageIndices.map(i => i + 1).join('、输入图')} = 其他参考图。只作为辅助参考，不得覆盖角色身份、站位图和深度图约束。`;
  }

  prompt += `\n\n【角色站位绑定】\n`;
  characters.forEach((char, idx) => {
    prompt += `- ${char.roleName}使用 ${char.mentionText} 的人物身份`;
    if (char.standInLabel) {
      prompt += `，绑定到站位图中的${char.standInLabel}`;
      if (char.screenBox) {
        prompt += `（screenBox: x=${Math.round(char.screenBox.x)}, y=${Math.round(char.screenBox.y)}, w=${Math.round(char.screenBox.width)}, h=${Math.round(char.screenBox.height)}）`;
      }
      if (char.depthRank) {
        prompt += `，depthRank=${char.depthRank}`;
      }
      if (char.facing) {
        prompt += `，facing=${char.facing}`;
      }
    }
    prompt += `\n`;
  });

  const depthRule = depthMode === 'near_white'
    ? '越亮越靠近镜头，越暗越远离镜头'
    : '越暗越靠近镜头，越亮越远离镜头';

  prompt += `
【空间控制规则】
- 严格按照3D站位控制图中的角色左右位置、朝向和画面构图生成。
- 必须严格按照3D深度图中的灰度关系处理前后距离和遮挡关系，深度图是Z轴距离的唯一依据。
- 深度图规则：${depthRule}
- 灰度差越大，前后间距越大；灰度相同则处于同一深度层。
- 当站位图的"近大远小"暗示与深度图冲突时，必须以深度图为准。
- 站位图只提供左右结构与朝向，不提供最终角色外观，也不决定前后距离。
- 不要生成红色、绿色、蓝色占位小人。
- 不要保留3D占位模型的圆头、胶囊身体或简化几何体。
- 不要让场景覆盖主体角色。
- 不要新增人物，不要删除人物，不要交换角色。
- 保持每个角色的身份、服饰、面部特征、体型和轮廓一致。

【图片优先级】
角色身份一致性和角色数量 > 深度图前后关系(Z轴) > 站位图左右与朝向(XY轴) > 场景图环境 > 道具图辅助 > 风格图画风 > 用户补充描述

【用户原始需求】
${userRawText}`;

  return prompt;
}
