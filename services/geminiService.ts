
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { SYSTEM_PROMPT, CAMERA_MOVEMENTS } from "../constants";
import { aiRouter } from "./aiEngineRouter";
import { ModelName, resolveProviderRuntimeConfig } from "./apiConfig";
import { fetchPost } from "./apiClient";
import { safeLog, safeError } from "./errorHandler";

// 剧本分析使用火山AI的doubao-seed-1-6-vision-250815模型
export const analyzeScript = async (script: string) => {
  try {
    const config = resolveProviderRuntimeConfig('volcano');

    const response = await fetchPost(
      `${config.baseURL}/chat/completions`,
      config,
      'volcano',
      {
        model: 'doubao-seed-1-6-vision-250815',
        max_completion_tokens: 65535,
        messages: [
          {
            role: 'system',
            content: SYSTEM_PROMPT + '\n\n你是一个专业的剧本分析助手。请分析剧本，提取角色和场景信息。对于每个角色和场景，尽可能详细地提取以下信息（如果剧本中没有明确说明，请根据设定和剧情合理推测）：\n\nJSON格式要求:\n{\n  "characters": [{\n    "name": "角色名",\n    "identity": "身份（如：学生、CEO、医生等）",\n    "gender": "性别（男/女）",\n    "age": "年龄（具体数字或年龄段）",\n    "height": "身高（如：170cm、中等身材等）",\n    "bodyType": "体型（如：匀称、健壮、纤细等）",\n    "hairstyle": "发型（如：短发、长发、马尾等）",\n    "hairColor": "发色（如：黑色、棕色等）",\n    "faceShape": "脸型（如：鹅蛋脸、方脸等）",\n    "eyes": "眼睛瞳孔（如：黑色、棕色、深邃等）",\n    "skinTone": "肤色（如：白皙、健康的小麦色等）",\n    "clothing": "服装描述",\n    "accessories": "饰品（如：手表、项链、眼镜等）",\n    "personality": "性格描述"\n  }],\n  "scenes": [{\n    "name": "场景名",\n    "time": "时间（如：清晨、黄昏、夜晚等）",\n    "weather": "天气（如：晴朗、阴天、雨天等）",\n    "lightSource": "光源（如：自然光、室内灯光、霓虹灯等）",\n    "spaceType": "空间类型（如：室内、室外、半开放等）",\n    "spaceScale": "空间尺度（如：狭小、开阔、宏大等）",\n    "height": "高度（如：平视、俯瞰、仰视等）",\n    "subject": "主体（场景的主要焦点）",\n    "foreground": "前景（前景元素描述）",\n    "atmosphere": "氛围描述",\n    "type": "场景类型",\n    "elements": "场景元素"\n  }]\n}'
          },
          {
            role: 'user',
            content: `分析以下剧本,提取角色和场景信息:\n\n${script}`
          }
        ],
        reasoning_effort: 'medium',
        response_format: { type: 'json_object' }
      }
    );

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || '{}';

    // 尝试解析JSON
    try {
      return JSON.parse(content);
    } catch (e) {
      console.error('JSON解析失败,原始内容:', content);
      // 如果解析失败,尝试提取JSON部分
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
      return { characters: [], scenes: [] };
    }
  } catch (error) {
    console.error('剧本分析失败:', error);
    throw error;
  }
};


// 提示词生成使用火山AI的doubao-seed-1-6-vision-250815模型
async function generateTextWithVolcano(prompt: string): Promise<string> {
  try {
    const config = resolveProviderRuntimeConfig('volcano');

    const response = await fetchPost(
      `${config.baseURL}/chat/completions`,
      config,
      'volcano',
      {
        model: 'doubao-seed-1-6-vision-250815',
        max_completion_tokens: 4096,
        messages: [
          {
            role: 'system',
            content: SYSTEM_PROMPT
          },
          {
            role: 'user',
            content: prompt
          }
        ]
      }
    );

    const data = await response.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (error) {
    safeError('[Volcano] 文本生成失败:', error);
    return '';
  }
}

export const generateImagePrompt = async (info: string, type: 'character' | 'scene', style: string) => {
  // 风格映射表：中文 -> 英文详细描述
  const styleMap: Record<string, string> = {
    '真人写实': 'photorealistic, realistic photography, high detail, professional photo shoot, natural lighting, real human features, cinematic quality',
    '日漫': 'Japanese anime style, anime art, manga illustration, vibrant colors, expressive eyes, clean lines, 2D animation style',
    '韩漫': 'Korean manhwa style, webtoon art, detailed digital painting, soft shading, beautiful character design, modern illustration',
    '国漫': 'Chinese animation style, donghua art, traditional Chinese aesthetics, elegant design, detailed costume, cultural elements',
    '皮克斯': 'Pixar 3D animation style, Disney Pixar character, cute and expressive, smooth 3D render, warm lighting, family-friendly design',
    '美漫': 'American comic book style, Marvel/DC art, bold lines, dynamic poses, dramatic shadows, vibrant colors, superhero aesthetic',
    '恐怖': 'horror style, dark atmosphere, eerie lighting, unsettling details, creepy aesthetic, gothic elements, dramatic shadows'
  };

  // 获取对应的英文风格描述，如果没有匹配则使用原值
  const styleDescription = styleMap[style] || style;

  // 角色转面设计图模板（仅用于角色类型）
  const characterTurnaroundTemplate = `

ADDITIONAL REQUIREMENTS FOR CHARACTER TURNAROUND DRAWING:
This is a CHARACTER TURNAROUND DRAWING with grid paper background, showing comprehensive character design across 4 sections:

1. COLOR PALETTE (色板): Display core color scheme with color blocks and icons
2. ACCESSORIES (配饰): Show available accessories with icons
3. MAIN VIEWS (主视图): Display character from three angles - front view, side view, back view
4. EXPRESSIONS (表情): Six facial expression portraits showing emotional range:
   - Eyes closed with gentle smile (闭眼微笑-温柔)
   - Blushing shy (脸红害羞-腼腆)
   - Wide-eyed surprise (睁大眼睛惊讶-意外)
   - Blushing excited (脸红激动-情绪强烈)
   - Expressionless (面无表情-冷漠)
   - Smiling (微笑-开心)

Layout: All elements arranged on grid paper background in a clear, organized character design sheet format.`;

  const additionalRequirements = type === 'character' ? characterTurnaroundTemplate : '';

  const promptInstruction = `Based on the following ${type} info, generate a detailed English prompt for image generation.

Style requirements: ${styleDescription}

Key requirements:
- Use the specified style consistently throughout the image
- Ensure high visual quality and professional appearance
- No text or words should appear in the image
- Maintain visual consistency across all elements

${type === 'character' ? 'Character' : 'Scene'} information: ${info}${additionalRequirements}`;

  // 默认提示词（AI生成失败时使用）
  const defaultPrompt = `${type === 'character' ? 'Character' : 'Scene'} design: ${info}. ${styleDescription}. High quality, professional, detailed, 8K resolution, no text.${additionalRequirements}`;

  // ========== 详细日志：提示词生成 ==========
  console.log(`\n✨ ========== ${type === 'character' ? '角色' : '场景'}提示词生成 ==========`);
  console.log('🎨 风格:', style, '→', styleDescription.substring(0, 80) + '...');
  console.log('📝 输入信息长度:', info.length, '字符');
  console.log('🤖 调用 AI 生成英文提示词...');
  // =========================================

  try {
    const aiGeneratedPrompt = await generateTextWithVolcano(promptInstruction);

    if (aiGeneratedPrompt && aiGeneratedPrompt.trim().length > 0) {
      console.log(`✅ [${type === 'character' ? '角色' : '场景'}] AI生成提示词成功, 长度:`, aiGeneratedPrompt.length);
      console.log('========================================\n');
      return aiGeneratedPrompt;
    }

    console.warn(`⚠️  [${type === 'character' ? '角色' : '场景'}] AI生成提示词失败或返回空，使用默认提示词`);
    console.log('========================================\n');
    return defaultPrompt;
  } catch (error) {
    console.error(`❌ [${type === 'character' ? '角色' : '场景'}] 提示词生成异常，使用默认提示词:`, error);
    console.log('========================================\n');
    return defaultPrompt;
  }
};

export const generateImage = async (
  prompt: string,
  aspectRatio: string = "16:9",
  model: ModelName = 'gemini-3-pro-image-preview',
  referenceImages?: string[]
) => {
  try {
    // ========== 详细日志：发送给AI的数据 ==========
    console.log('\n🎨 ========== 图片生成请求 ==========');
    console.log('📌 模型:', model);
    console.log('📐 画幅比例:', aspectRatio);
    console.log('📝 提示词长度:', prompt.length, '字符');
    console.log('📝 完整提示词:\n', prompt);

    if (referenceImages && referenceImages.length > 0) {
      console.log('🖼️  参考图数量:', referenceImages.length);
      referenceImages.forEach((img, idx) => {
        const preview = img.startsWith('data:')
          ? `[Base64] ${img.substring(0, 100)}...`
          : img;
        console.log(`   参考图${idx + 1}:`, preview);
      });
    } else {
      console.log('🖼️  参考图: 无');
    }
    console.log('========================================\n');
    // ============================================

    // 使用统一的API路由器
    const result = await aiRouter.generateImage(model, {
      prompt,
      aspectRatio,
      numberOfImages: 1,
      ...(referenceImages && referenceImages.length > 0 && { referenceImages })
    });

    console.log('✅ 图片生成成功');
    return result;
  } catch (error) {
    console.error('❌ 图片生成失败:', error);
    return null;
  }
};

export const optimizePrompt = async (prompt: string, goal: string) => {
  const optimizeRequest = `Optimize this prompt for ${goal}: ${prompt}`;
  const optimized = await generateTextWithVolcano(optimizeRequest);
  return optimized || prompt;
};

export const generateBlendPrompt = async (
  characterPrompts: string[],
  scenePrompt: string,
  userNote: string = ""
) => {
  const characterPromptsText = characterPrompts.map((p, i) => `角色${i + 1}: ${p}`).join('\n\n');

  const promptInstruction = `根据以下信息,生成用于多图融合的提示词:

角色图提示词:
${characterPromptsText}

场景图提示词:
${scenePrompt}

用户补充说明:${userNote || "无"}

任务:
1. 将角色和场景融合为一张统一图片
2. 确保角色外貌与参考图严格一致
3. 确保场景氛围与参考图一致
4. 构图合理,角色与场景自然融合

要求:
1. 输出英文提示词
2. 提示词结构:
   - 角色描述(完整重复角色外貌特征)
   - 场景描述(完整重复场景氛围)
   - 角色在场景中的位置和姿态
   - 融合指令(确保一致性的关键词,如"consistent character design", "visual continuity")
   - 画质要求
3. 图像中不得包含任何文字

**一致性要求(重要)**:
必须完整重复角色的外貌描述,不能简化或省略。

输出格式:纯文本提示词,无需JSON`;

  // 默认提示词（AI生成失败时使用）
  const defaultPrompt = `Blend characters with scene naturally. Characters: ${characterPromptsText.replace(/角色\d+:\s*/g, '')}. Scene: ${scenePrompt}. ${userNote || ''}. Maintain character appearance and scene atmosphere, create coherent composition, consistent character design, visual continuity, photorealistic style, high quality, 8K resolution, no text.`;

  try {
    const aiGeneratedPrompt = await generateTextWithVolcano(promptInstruction);

    if (aiGeneratedPrompt && aiGeneratedPrompt.trim().length > 0) {
      console.log('[溶图] AI生成提示词成功, 长度:', aiGeneratedPrompt.length);
      return aiGeneratedPrompt;
    }

    console.warn('[溶图] AI生成提示词失败或返回空，使用默认提示词');
    return defaultPrompt;
  } catch (error) {
    console.error('[溶图] 提示词生成异常，使用默认提示词:', error);
    return defaultPrompt;
  }
};

export const generateBlendImage = async (
  prompt: string,
  referenceImages: string[],
  aspectRatio: string = "16:9",
  model: ModelName = 'gemini-3-pro-image-preview'
) => {
  try {
    // 直接调用 generateImage 函数（和人物节点使用同样的代码路径）
    const result = await generateImage(
      prompt,
      aspectRatio,
      model,
      referenceImages // 传递参考图数组
    );

    return result;
  } catch (error) {
    console.error('溶图生成失败:', error);
    return null;
  }
};

// 导演工作台提示词生成 (v1.18重构 - 直接映射模式)
export const generateDirectorPrompt = (
  cameraAngle: string,
  shotSize: string,
  userNote?: string
): string => {
  // 中英文映射表
  const angleMap: Record<string, string> = {
    '平视角度': 'Eye-level angle',
    '低角度': 'Low angle',
    '高角度': 'High angle',
    '俯视/鸟瞰视角': "Bird's-eye view",
    '虫视角': "Worm's-eye view",
    '荷兰角/倾斜角': 'Dutch angle',
    '过肩镜头': 'Over-the-shoulder (OTS)',
    '主观视角': 'POV (Point of view)',
    '自拍角度': 'Selfie angle',
    '地面视角': 'Ground-level view',
  };

  const sizeMap: Record<string, string> = {
    '极远景镜头': 'Extreme wide shot (EWS)',
    '远景镜头/长镜头': 'Wide shot / Long shot',
    '全身镜头': 'Full shot',
    '中远景镜头': 'Medium long shot (MLS)',
    '牛仔镜头': 'Cowboy shot',
    '中景镜头': 'Medium shot (MS)',
    '中近景': 'Medium close-up (MCU)',
    '近景镜头': 'Close-up (CU)',
    '极近景镜头': 'Extreme close-up (ECU)',
    '微距镜头': 'Macro shot',
  };

  // 获取英文关键词
  const angleEN = angleMap[cameraAngle] || cameraAngle;
  const sizeEN = sizeMap[shotSize] || shotSize;

  // 组织最终提示词 (v1.18 优化 - 加入画风一致性和文字禁止约束)
  let prompt = `${angleEN}, ${sizeEN}严格按照参考图生成，保持人物、画风与参考图一致，画面中不得出现任何文字与对话框字幕`;

  if (userNote && userNote.trim()) {
    prompt += `，${userNote.trim()}`;
  }

  console.log('[导演工作台] 提示词生成完成, 长度:', prompt.length);
  console.log('[导演工作台] 提示词:', prompt);

  return prompt;
};

export const generateDirectorImage = async (
  prompt: string,
  referenceImage: string,
  aspectRatio: string = "16:9",
  model: ModelName = 'gemini-3-pro-image-preview'
) => {
  try {
    // 直接调用 generateImage 函数（和人物节点使用同样的代码路径）
    const result = await generateImage(
      prompt,
      aspectRatio,
      model,
      [referenceImage] // 将参考图作为数组传递
    );

    return result;
  } catch (error) {
    console.error('导演工作台图片生成失败:', error);
    return null;
  }
};

export const generateStoryboardPrompt = async (
  upstreamImageDescription: string,
  userPrompt: string = ""
) => {
  // 固定模板 + 用户输入（不再调用AI生成详细描述）
  const finalPrompt = `Based on the reference image, create a story and generate a professional 3x3 storyboard grid with 9 different shots from various angles and shot sizes. Ensure character appearance, clothing, and environment remain consistent across all panels. Maintain consistent color grading throughout. ${userPrompt || ''}`;

  console.log('[分镜] 使用固定模板 + 用户输入, 长度:', finalPrompt.length);
  return finalPrompt;
};

export const generateStoryboardImage = async (
  prompt: string,
  referenceImage: string,
  aspectRatio: string = "16:9",
  model: ModelName = 'gemini-3-pro-image-preview'
) => {
  try {
    // 直接调用 generateImage 函数（和人物节点使用同样的代码路径）
    const result = await generateImage(
      prompt,
      aspectRatio,
      model,
      [referenceImage] // 将参考图作为数组传递
    );

    return result;
  } catch (error) {
    console.error('分镜图片生成失败:', error);
    return null;
  }
};

export const upscaleImage = async (
  imageUrl: string,
  scale: number = 2,
  userNote: string = ""
) => {
  // 超分功能：使用火山引擎的图生图功能
  // 使用 doubao-seedream-4-5-251128 模型
  try {
    const basePrompt = `Upscale this image to ${scale}x resolution while keeping a natural look. Refine subtle details and textures without over-sharpening. Maintain original style and lighting for a clean, high-quality ${scale === 2 ? '2K' : '4K'} output.`;
    const prompt = userNote
      ? `${basePrompt}\n\nAdditional requirements: ${userNote}`
      : basePrompt;

    // ========== 详细日志：超分请求 ==========
    console.log('\n🔍 ========== 超分处理请求 ==========');
    console.log('📌 模型: doubao-seedream-4-5-251128');
    console.log('🔢 超分倍率:', scale + 'x');
    console.log('📝 提示词长度:', prompt.length, '字符');
    console.log('📝 完整提示词:\n', prompt);

    const imagePreview = imageUrl.startsWith('data:')
      ? `[Base64] ${imageUrl.substring(0, 100)}...`
      : imageUrl;
    console.log('🖼️  输入图片:', imagePreview);

    if (userNote) {
      console.log('💬 用户补充说明:', userNote);
    }
    console.log('========================================\n');
    // ========================================

    // 直接调用 generateImage 函数（和人物节点使用同样的代码路径）
    const result = await generateImage(
      prompt,
      '1:1', // 保持原比例
      'doubao-seedream-4-5-251128',
      [imageUrl] // 将参考图作为数组传递
    );

    return result;
  } catch (error) {
    safeError('[超分] 图片超分失败:', error);
    return null;
  }
};

export const generateVideoPrompt = async (
  upstreamImageDescription: string,
  userNote: string = "",
  cameraMovement: string = "静态"  // 新增参数：镜头选择
) => {
  // ========== 保护【】内的内容不翻译不删减 ==========
  const protectedContents: string[] = [];
  let processedUserNote = userNote;

  // 提取所有【】内的内容
  const bracketRegex = /【([^】]+)】/g;
  let match;
  let index = 0;

  while ((match = bracketRegex.exec(userNote)) !== null) {
    const fullMatch = match[0]; // 完整匹配，包括【】
    const placeholder = `__PROTECTED_${index}__`;
    protectedContents.push(fullMatch); // 保存原始内容（包含【】）
    processedUserNote = processedUserNote.replace(fullMatch, placeholder);
    index++;
  }

  if (protectedContents.length > 0) {
    console.log(`🔒 保护了 ${protectedContents.length} 个【】内的内容:`, protectedContents);
  }
  // =============================================

  // ========== 生成镜头提示词（如果用户选了镜头）==========
  let cameraMovementPrompt = "";
  if (cameraMovement && cameraMovement !== "静态") {
    const movementData = CAMERA_MOVEMENTS.find(m => m.value === cameraMovement);
    if (movementData) {
      console.log(`🎥 用户选择了镜头：${cameraMovement}`);

      const movementInstruction = `根据以下镜头类型，生成简洁的英文镜头运动描述（不超过100字符）：

镜头类型：${movementData.label}
英文名称：${movementData.en}
描述：${movementData.desc}

要求：
1. 输出简洁的英文镜头运动描述
2. 长度不超过100字符
3. 描述镜头的运动方式和效果
4. 直接输出文本，无需JSON

输出格式：纯英文描述`;

      try {
        cameraMovementPrompt = await generateTextWithVolcano(movementInstruction);
        if (cameraMovementPrompt) {
          cameraMovementPrompt = cameraMovementPrompt.trim();
          // 限制长度
          if (cameraMovementPrompt.length > 100) {
            cameraMovementPrompt = cameraMovementPrompt.substring(0, 100);
          }
          console.log(`✅ 镜头提示词生成成功：${cameraMovementPrompt}`);
        }
      } catch (error) {
        console.error('❌ 镜头提示词生成失败，使用英文名称:', error);
        cameraMovementPrompt = movementData.en;
      }
    }
  }
  // =============================================

  const promptInstruction = `根据以下信息,生成用于AI视频生成的完整提示词:

上游图片描述:
${upstreamImageDescription}

镜头运动要求:${cameraMovementPrompt || "无特殊要求"}

用户补充说明:${processedUserNote || "无"}

任务:
1. **严格保持图片原有的艺术风格**（如果是动漫风格就保持动漫，如果是写实风格就保持写实，绝不改变风格类型）
2. 保持图片原有的角色外观、服装、发型、面部特征
3. 保持场景的色彩方案、光照氛围
4. 添加合理的动态效果(人物动作、镜头运动、环境变化)
5. 如果有镜头运动要求，必须在提示词中体现该镜头运动方式

要求:
1. 输出英文提示词
2. 如果用户补充说明中包含 __PROTECTED_X__ 这样的占位符,请在输出中原样保留这些占位符,不要删除或修改
3. **提示词开头必须包含风格保持声明**，例如：
   - 如果是动漫风格："anime style, maintain exact art style"
   - 如果是真人写实："cinematic photoreal style, maintain exact visual style"
   - 如果是漫画风格："manga/comic style, maintain exact art style"
4. 提示词结构:
   - 风格声明（必须在开头）
   - 主体动作描述(角色做什么动作)
   - 镜头运动(如果有镜头运动要求，必须包含该运动方式)
   - 环境变化(光影变化、背景动态)
   - 情绪表达
5. 提示词长度控制在50-100词
6. 视频中不得包含任何文字

**严格保持原始艺术风格(极其重要)**:
- 如果参考图是动漫/漫画风格，生成的视频必须保持动漫/漫画风格
- 如果参考图是真人写实风格，生成的视频必须保持真人写实风格
- 绝对不要改变艺术风格类型

**禁止文字规则(极其重要)**:
生成的视频中绝对不能出现任何文字、字幕、标题、标签、水印。

在提示词末尾添加:
"No text, no subtitles, no captions, no watermarks, no labels, clean visuals only."

输出格式:纯文本提示词,无需JSON`;

  // 默认提示词（AI生成失败时使用）
  const defaultPrompt = `${upstreamImageDescription || 'Scene'}. ${processedUserNote || 'Dynamic cinematic video'}. Smooth camera movement, natural lighting changes, emotional performance, cinematic quality, professional video production. No text, no subtitles, no captions, no watermarks, no labels, clean visuals only.`;

  // ========== 详细日志：视频提示词生成 ==========
  console.log('\n🎬 ========== 视频提示词生成 ==========');
  console.log('📝 上游图片描述长度:', upstreamImageDescription?.length || 0, '字符');
  if (userNote) {
    console.log('💬 用户补充说明:', userNote);
    if (processedUserNote !== userNote) {
      console.log('🔄 处理后的说明:', processedUserNote);
    }
  }
  console.log('🤖 调用 AI 生成英文提示词...');
  // =========================================

  try {
    let aiGeneratedPrompt = await generateTextWithVolcano(promptInstruction);

    // ========== 还原【】内容 ==========
    if (aiGeneratedPrompt && protectedContents.length > 0) {
      protectedContents.forEach((originalContent, idx) => {
        const placeholder = `__PROTECTED_${idx}__`;
        aiGeneratedPrompt = aiGeneratedPrompt.replace(placeholder, originalContent);
      });
      console.log('✅ 已还原所有【】内的内容');
    }
    // ================================

    if (aiGeneratedPrompt && aiGeneratedPrompt.trim().length > 0) {
      // ========== 检查提示词长度，超过3500字符则优化 ==========
      if (aiGeneratedPrompt.length > 3500) {
        console.warn(`⚠️  提示词过长 (${aiGeneratedPrompt.length} 字符)，需要优化...`);

        // 提取【】内的内容（用户输入部分，不优化）
        const userProtectedParts: string[] = [];
        let promptWithoutProtected = aiGeneratedPrompt;

        const bracketRegex = /【([^】]+)】/g;
        let match;
        let idx = 0;
        while ((match = bracketRegex.exec(aiGeneratedPrompt)) !== null) {
          const fullMatch = match[0];
          const tempPlaceholder = `___USER_PROTECTED_${idx}___`;
          userProtectedParts.push(fullMatch);
          promptWithoutProtected = promptWithoutProtected.replace(fullMatch, tempPlaceholder);
          idx++;
        }

        console.log(`🔒 保护用户输入的 ${userProtectedParts.length} 个【】部分不被优化`);
        console.log(`📏 除去【】部分的提示词长度: ${promptWithoutProtected.length} 字符`);

        // 优化【】以外的部分
        const optimizeInstruction = `请将以下AI视频生成提示词优化到3500字符以内，但保留所有 ___USER_PROTECTED_X___ 占位符：

提示词:
${promptWithoutProtected}

要求:
1. **必须保留所有 ___USER_PROTECTED_X___ 占位符，不要删除或修改**
2. 优化【】以外的系统生成部分，使总长度不超过3500字符
3. 保留核心信息：风格声明、主体动作、镜头运动、环境变化
4. 删减冗余描述词和重复内容
5. 保持提示词的逻辑性和可读性
6. 输出优化后的完整提示词

输出格式: 纯文本提示词`;

        try {
          let optimizedPrompt = await generateTextWithVolcano(optimizeInstruction);

          if (optimizedPrompt && optimizedPrompt.trim().length > 0) {
            // 还原用户输入的【】部分
            userProtectedParts.forEach((userContent, i) => {
              const tempPlaceholder = `___USER_PROTECTED_${i}___`;
              optimizedPrompt = optimizedPrompt.replace(tempPlaceholder, userContent);
            });

            console.log(`✅ 提示词已优化：${aiGeneratedPrompt.length} → ${optimizedPrompt.length} 字符`);
            aiGeneratedPrompt = optimizedPrompt;
          } else {
            console.warn('⚠️  优化失败，使用原提示词（可能超长）');
          }
        } catch (error) {
          console.error('❌ 提示词优化失败:', error);
          console.warn('⚠️  使用原提示词（可能超长）');
        }
      }
      // =====================================================

      console.log('✅ [视频] AI生成提示词成功, 长度:', aiGeneratedPrompt.length);
      console.log('========================================\n');
      return aiGeneratedPrompt;
    }

    console.warn('⚠️  [视频] AI生成提示词失败或返回空，使用默认提示词');

    // 默认提示词也需要还原【】内容
    let finalDefaultPrompt = defaultPrompt;
    if (protectedContents.length > 0) {
      protectedContents.forEach((originalContent, idx) => {
        const placeholder = `__PROTECTED_${idx}__`;
        finalDefaultPrompt = finalDefaultPrompt.replace(placeholder, originalContent);
      });
    }

    console.log('========================================\n');
    return finalDefaultPrompt;
  } catch (error) {
    console.error('❌ [视频] 提示词生成异常，使用默认提示词:', error);

    // 异常情况下也需要还原【】内容
    let finalDefaultPrompt = defaultPrompt;
    if (protectedContents.length > 0) {
      protectedContents.forEach((originalContent, idx) => {
        const placeholder = `__PROTECTED_${idx}__`;
        finalDefaultPrompt = finalDefaultPrompt.replace(placeholder, originalContent);
      });
    }

    console.log('========================================\n');
    return finalDefaultPrompt;
  }
};

export const uploadImage = async (
  imageUrl: string,
  onProgress?: (progress: number) => void
): Promise<string> => {
  // 将Base64图片上传到服务器，转换为HTTPS URL
  // 上传到腾讯云服务器：https://juxian12345.cn

  try {
    // 检查是否已经是HTTPS URL
    if (imageUrl.startsWith('https://') || imageUrl.startsWith('http://')) {
      console.log('图片已经是URL格式，无需上传:', imageUrl);
      if (onProgress) onProgress(100); // 立即完成
      return imageUrl; // 直接返回原URL
    }

    // 检查是否是有效的Base64格式
    if (!imageUrl.includes('data:') || !imageUrl.includes('base64,')) {
      throw new Error('无效的图片格式，必须是Base64或HTTPS URL');
    }

    // 将Base64转换为Blob
    const base64Data = imageUrl.split(',')[1];
    const mimeType = imageUrl.split(';')[0].split(':')[1];
    const byteCharacters = atob(base64Data);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: mimeType });

    // 创建FormData
    const formData = new FormData();
    const filename = `image_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.png`;
    formData.append('image', blob, filename); // 改为 'image'

    // 上传到腾讯云服务器
    const uploadUrl = 'https://juxian12345.cn/api/upload/image'; // 完整路径

    const xhr = new XMLHttpRequest();

    return new Promise((resolve, reject) => {
      const handleProgress = (e: ProgressEvent) => {
        if (e.lengthComputable && onProgress) {
          const progress = Math.round((e.loaded / e.total) * 100);
          onProgress(progress);
        }
      };

      const handleLoad = () => {
        cleanup();
        if (xhr.status === 200) {
          try {
            const response = JSON.parse(xhr.responseText);
            // 服务器返回格式: { success: true, data: { url: 'https://...' } }
            if (response.success && response.data?.url) {
              resolve(response.data.url);
            } else {
              reject(new Error(response.message || '上传失败'));
            }
          } catch (err) {
            reject(new Error('上传响应解析失败'));
          }
        } else {
          reject(new Error(`上传失败: ${xhr.status}`));
        }
      };

      const handleError = () => {
        cleanup();
        reject(new Error('网络错误，请检查服务器连接'));
      };

      const handleTimeout = () => {
        cleanup();
        reject(new Error('上传超时'));
      };

      const cleanup = () => {
        xhr.upload.removeEventListener('progress', handleProgress);
        xhr.removeEventListener('load', handleLoad);
        xhr.removeEventListener('error', handleError);
        xhr.removeEventListener('timeout', handleTimeout);
      };

      xhr.upload.addEventListener('progress', handleProgress);
      xhr.addEventListener('load', handleLoad);
      xhr.addEventListener('error', handleError);
      xhr.addEventListener('timeout', handleTimeout);

      xhr.open('POST', uploadUrl);
      xhr.timeout = 60000; // 60秒超时
      xhr.send(formData);
    });
  } catch (err) {
    throw new Error(`图片上传失败: ${err}`);
  }
};

export const downloadAndCompressImage = async (
  imageUrls: string[],
  onProgress?: (progress: number) => void
): Promise<string[]> => {
  // 将HTTPS URL下载并压缩转换为Base64图片(<1MB, JPG格式)
  // 通过后端代理下载,避免CORS限制

  const compressedImages: string[] = [];
  const totalImages = imageUrls.length;

  for (let i = 0; i < imageUrls.length; i++) {
    const url = imageUrls[i];

    try {
      // 更新进度
      if (onProgress) {
        onProgress(Math.round((i / totalImages) * 100));
      }

      console.log(`[下载压缩] 正在处理第${i + 1}/${totalImages}张图片: ${url}`);

      // 1. 通过后端API下载图片
      const downloadUrl = 'https://juxian12345.cn/api/download/image';
      const downloadResponse = await fetch(downloadUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ imageUrl: url })
      });

      if (!downloadResponse.ok) {
        throw new Error(`后端下载失败: ${downloadResponse.status}`);
      }

      const downloadData = await downloadResponse.json();

      // 后端返回格式: { success: true, data: { base64: 'data:image/jpeg;base64,...' } }
      if (!downloadData.success || !downloadData.data?.base64) {
        throw new Error(downloadData.message || '后端返回数据格式错误');
      }

      const base64Image = downloadData.data.base64;

      // 计算原始Base64大小
      const base64Data = base64Image.split(',')[1];
      const originalSizeBytes = atob(base64Data).length;
      console.log(`[下载压缩] 原始图片大小: ${(originalSizeBytes / 1024 / 1024).toFixed(2)}MB`);

      // 2. 将 Base64 转换为 Image 对象
      const img = new Image();

      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
        img.src = base64Image;
      });

      // 3. 创建 Canvas 并绘制图片
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('无法创建Canvas上下文');
      }
      ctx.drawImage(img, 0, 0);

      // 4. 压缩逻辑
      let quality = 0.9; // 初始质量
      let compressedBase64 = '';
      const targetSizeBytes = 1024 * 1024; // 1MB

      // 如果原图 >1MB，进行压缩
      if (originalSizeBytes > targetSizeBytes) {
        console.log(`[下载压缩] 图片超过1MB，开始压缩...`);

        // 逐步降低质量直到 <1MB
        while (quality > 0.1) {
          compressedBase64 = canvas.toDataURL('image/jpeg', quality);

          // 计算 Base64 大小（去除 data:image/jpeg;base64, 前缀）
          const compressedData = compressedBase64.split(',')[1];
          const sizeBytes = atob(compressedData).length;

          console.log(`[下载压缩] 质量${quality.toFixed(2)}, 大小: ${(sizeBytes / 1024 / 1024).toFixed(2)}MB`);

          if (sizeBytes < targetSizeBytes) {
            break; // 已满足 <1MB 要求
          }

          quality -= 0.1; // 降低质量
        }
      } else {
        // 原图 <=1MB，直接转换为 JPG 格式
        console.log(`[下载压缩] 图片未超过1MB，直接转换为JPG格式`);
        compressedBase64 = canvas.toDataURL('image/jpeg', 0.9);
      }

      // 5. 验证最终大小
      const finalBase64Data = compressedBase64.split(',')[1];
      const finalSizeBytes = atob(finalBase64Data).length;
      console.log(`[下载压缩] 最终大小: ${(finalSizeBytes / 1024 / 1024).toFixed(2)}MB`);

      if (finalSizeBytes >= targetSizeBytes) {
        console.warn(`[下载压缩] 警告: 压缩后仍然 >1MB，可能需要进一步降低质量`);
      }

      compressedImages.push(compressedBase64);

    } catch (error) {
      console.error(`[下载压缩] 处理图片失败 (${url}):`, error);
      throw new Error(`图片下载压缩失败: ${error}`);
    }
  }

  // 完成
  if (onProgress) {
    onProgress(100);
  }

  console.log(`[下载压缩] 成功处理${compressedImages.length}张图片`);
  return compressedImages;
};

export const generateVideo = async (
  imageUrlOrUrls: string | string[], // 支持单图或多图（序列帧），或首帧URL
  prompt: string,
  aspectRatio: string = "16:9",
  model: ModelName = 'veo-3.1-fast-generate-preview',
  lastFrameImageUrl?: string // 首尾帧模式：尾帧URL（可选）
) => {
  try {
    // 调试日志：检查传入的参数
    console.log('🔍 [generateVideo] 传入参数:');
    console.log('  - imageUrlOrUrls 类型:', Array.isArray(imageUrlOrUrls) ? '数组' : '字符串');
    console.log('  - lastFrameImageUrl:', lastFrameImageUrl ? '有值' : 'undefined');
    console.log('  - model:', model);

    // 增加风格与人物一致性要求（放在末尾补充强调）
    const consistencyRequirements = "Maintain exact visual style and character consistency from reference image(s). No text, no subtitles, clean visuals only.";
    const finalPrompt = prompt + " " + consistencyRequirements;

    // 判断生成模式
    const isFrameSequence = Array.isArray(imageUrlOrUrls);
    const isFirstLastFrame = !isFrameSequence && lastFrameImageUrl !== undefined;
    const imageCount = isFrameSequence ? imageUrlOrUrls.length : (isFirstLastFrame ? 2 : 1);

    console.log('🔍 [generateVideo] 判断结果:');
    console.log('  - isFrameSequence:', isFrameSequence);
    console.log('  - isFirstLastFrame:', isFirstLastFrame);
    console.log('  - imageCount:', imageCount);

    // ========== 详细日志：视频生成请求 ==========
    console.log('\n🎬 ========== 视频生成请求 ==========');
    console.log('📌 模型:', model);
    console.log('📐 画幅比例:', aspectRatio);
    console.log('⏱️  分辨率: 1080p, 时长: 6秒');
    console.log('📝 提示词长度:', finalPrompt.length, '字符');
    console.log('📝 完整提示词:\n', finalPrompt);

    if (isFrameSequence) {
      console.log(`🎞️  序列帧模式: ${imageCount} 张图片`);
      (imageUrlOrUrls as string[]).forEach((url, idx) => {
        const preview = url.startsWith('data:')
          ? `[Base64] ${url.substring(0, 50)}...`
          : url;
        console.log(`  图片${idx + 1}:`, preview);
      });
    } else if (isFirstLastFrame) {
      console.log('🎬 首尾帧模式: 2 张图片');
      const firstPreview = (imageUrlOrUrls as string).startsWith('data:')
        ? `[Base64] ${(imageUrlOrUrls as string).substring(0, 50)}...`
        : imageUrlOrUrls;
      const lastPreview = lastFrameImageUrl!.startsWith('data:')
        ? `[Base64] ${lastFrameImageUrl!.substring(0, 50)}...`
        : lastFrameImageUrl;
      console.log('  首帧:', firstPreview);
      console.log('  尾帧:', lastPreview);
    } else {
      const imagePreview = (imageUrlOrUrls as string).startsWith('data:')
        ? `[Base64] ${(imageUrlOrUrls as string).substring(0, 100)}...`
        : imageUrlOrUrls;
      console.log('🖼️  单图模式:', imagePreview);
    }
    console.log('========================================\n');
    // =========================================

    // 使用统一的API路由器
    const result = await aiRouter.generateVideo(model, {
      prompt: finalPrompt,
      imageUrl: isFrameSequence ? undefined : (imageUrlOrUrls as string), // 首帧图片
      imageUrls: isFrameSequence ? (imageUrlOrUrls as string[]) : undefined, // 序列帧模式
      lastFrameImageUrl: isFirstLastFrame ? lastFrameImageUrl : undefined, // 尾帧图片
      aspectRatio,
      resolution: '1080p', // MiniMax 支持 768P/1080P，其他模型也支持1080p
      duration: 6 // MiniMax 支持 6s 或 10s，其他模型也支持6s
    });

    console.log('✅ 视频生成成功');
    return result;
  } catch (error) {
    console.error('❌ 视频生成失败:', error);
    return null;
  }
};
