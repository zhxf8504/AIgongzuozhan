/**
 * 分镜生成服务
 * v3.3.0: AI对话窗口 - 调用KEGEAI gpt-5.2生成分镜提示词
 * v3.3.1: 动态提示词生成 - 调用KEGEAI gpt-5.2生成动态描述
 * v3.3.2: 全面改用KEGEAI gpt-5.2 - 所有步骤统一使用KEGEAI
 */

import { BeatBreakdown, Beat, BeatBoardPrompt, SequenceBoardPrompt, MotionPromptResult, MotionPrompt } from '../types/storyboard';
import { enqueueKegeaiTask } from './queue';


/**
 * 生成节拍拆解表
 * @param scriptText 剧本文本
 * @param visualStyle 视觉风格
 * @param targetMedium 目标媒介
 * @param aspectRatio 画幅比例
 * @returns 节拍拆解表数据
 */
export async function generateBeatBreakdown(
  scriptText: string,
  visualStyle: string,
  targetMedium: string,
  aspectRatio: string
): Promise<BeatBreakdown> {
  console.log('📋 [StoryboardGen] 开始生成节拍拆解表...');

  // 构建提示词
  const prompt = `你是一名专业的影视分镜师。请根据以下剧本生成节拍拆解表。

## 剧本内容
${scriptText}

## 基本信息
- 视觉风格：${visualStyle}
- 目标媒介：${targetMedium}
- 画幅比例：${aspectRatio}

## 任务要求

请按照以下步骤完成节拍拆解：

### 第一步：识别10个关键节拍（Beat）
从剧本中识别10个关键的叙事节拍，每个节拍代表一个重要的情节转折或情绪变化点。

对于每个节拍，提供：
1. **事件摘要**：用一句话概括这个节拍发生了什么
2. **观众获得**：观众从这个节拍中获得了什么信息或情感体验
3. **强度**：情绪或冲突的强度（低/中/高）

### 第二步：选取9个锚点（Anchor）
从10个节拍中选取9个最关键的节拍作为"锚点"，这9个锚点将用于生成九宫格分镜。

选取原则：
- 优先选择情绪转折点、冲突高潮点、关键信息揭示点
- 确保9个锚点能够完整覆盖故事的起承转合
- 锚点之间要有清晰的逻辑递进关系

### 输出格式

请严格按照以下JSON格式输出（不要包含markdown代码块标记）：

{
  "projectName": "AI分镜师项目",
  "episode": "ep01",
  "visualStyle": "${visualStyle}",
  "targetMedium": "${targetMedium}",
  "aspectRatio": "${aspectRatio}",
  "beats": [
    {
      "id": 1,
      "summary": "事件摘要",
      "audienceGain": "观众获得",
      "intensity": "low",
      "isAnchor": true
    }
  ],
  "anchors": []
}

注意：
1. beats数组必须包含10个节拍
2. anchors数组从beats中筛选出9个isAnchor为true的节拍
3. intensity只能是 "low"、"medium" 或 "high"
4. 输出纯JSON，不要包含任何其他文字说明`;

  try {
    // 调用KEGEAI gpt-5.2 API
    const response = await callKegeAIAPI(prompt, 'gpt-5.2');

    // 解析JSON响应
    const data = parseJSONResponse(response);

    // 验证数据结构
    if (!data.beats || data.beats.length !== 10) {
      throw new Error('节拍数量必须为10个');
    }

    const anchors = data.beats.filter((beat: Beat) => beat.isAnchor);
    if (anchors.length !== 9) {
      throw new Error('锚点数量必须为9个');
    }

    const result: BeatBreakdown = {
      projectName: data.projectName || 'AI分镜师项目',
      episode: data.episode || 'ep01',
      visualStyle: data.visualStyle || visualStyle,
      targetMedium: data.targetMedium || targetMedium,
      aspectRatio: data.aspectRatio || aspectRatio,
      beats: data.beats,
      anchors: anchors
    };

    console.log('✅ [StoryboardGen] 节拍拆解表生成完成');
    return result;
  } catch (error) {
    console.error('❌ [StoryboardGen] 节拍拆解表生成失败:', error);
    throw error;
  }
}

/**
 * 解析JSON响应（处理可能包含markdown代码块的情况）
 * @param text API响应文本
 * @returns 解析后的JSON对象
 */
function parseJSONResponse(text: string): any {
  // 移除可能的markdown代码块标记
  let cleanText = text.trim();

  // 移除 ```json 和 ``` 标记
  if (cleanText.startsWith('```json')) {
    cleanText = cleanText.substring(7);
  } else if (cleanText.startsWith('```')) {
    cleanText = cleanText.substring(3);
  }

  if (cleanText.endsWith('```')) {
    cleanText = cleanText.substring(0, cleanText.length - 3);
  }

  cleanText = cleanText.trim();

  try {
    return JSON.parse(cleanText);
  } catch (error) {
    console.error('JSON解析失败，原始文本:', text);
    throw new Error('无法解析API返回的JSON数据');
  }
}

/**
 * 生成Beat Board九宫格提示词
 * @param beatBreakdown 节拍拆解数据
 * @param scriptText 原始剧本文本
 * @returns Beat Board提示词数据
 */
export async function generateBeatBoardPrompt(
  beatBreakdown: BeatBreakdown,
  scriptText: string
): Promise<BeatBoardPrompt> {
  console.log('🎬 [StoryboardGen] 开始生成Beat Board九宫格提示词...');

  // 构建锚点列表文本
  const anchorsText = beatBreakdown.anchors.map((beat, index) =>
    `格${index + 1}（Beat #${beat.id}）：${beat.summary}`
  ).join('\n');

  const prompt = `你是一名专业的影视分镜师。请根据节拍拆解表生成Beat Board九宫格提示词。

## 基本信息
- 项目名称：${beatBreakdown.projectName}
- 集数/章节：${beatBreakdown.episode}
- 视觉风格：${beatBreakdown.visualStyle}
- 目标媒介：${beatBreakdown.targetMedium}
- 画幅比例：${beatBreakdown.aspectRatio}

## 原始剧本
${scriptText}

## 节拍拆解（9个锚点）
${anchorsText}

## 任务要求

请为这9个锚点生成详细的分镜提示词，每个锚点对应九宫格中的一格。

### 输出要求

1. **剧情概述**：用2-3句话概括整个故事
2. **角色一致性**：列出主要角色的外观描述（服饰、发型、特征等）
3. **视觉规范**：描述整体风格、色彩基调、光影特点、镜头语言
4. **9个场景详细描述**：

对于每个场景（格1-格9），提供：
- **标题**：场景的简短标题
- **视角**：景别（远景/全景/中景/近景/特写）+ 角度 + 构图描述
- **重点**：这一格的叙事重点或情绪核心

### 输出格式

请严格按照以下JSON格式输出：

{
  "projectName": "${beatBreakdown.projectName}",
  "episode": "${beatBreakdown.episode}",
  "visualStyle": "${beatBreakdown.visualStyle}",
  "targetMedium": "${beatBreakdown.targetMedium}",
  "aspectRatio": "${beatBreakdown.aspectRatio}",
  "plotSummary": "剧情概述文本",
  "characterConsistency": "角色一致性描述",
  "visualGuidelines": "视觉规范描述",
  "scenes": [
    {
      "gridIndex": 1,
      "beatId": ${beatBreakdown.anchors[0].id},
      "title": "场景标题",
      "viewpoint": "视角描述（详细）",
      "keyPoint": "重点说明",
      "fullPrompt": "完整的AI图像生成提示词（包含所有细节）"
    }
  ]
}

注意：
1. scenes数组必须包含9个场景
2. fullPrompt要非常详细，包含角色外观、场景细节、光影、氛围等所有信息
3. 输出纯JSON，不要包含markdown代码块标记`;

  try {
    const response = await callKegeAIAPI(prompt, 'gpt-5.2');
    const data = parseJSONResponse(response);

    if (!data.scenes || data.scenes.length !== 9) {
      throw new Error('场景数量必须为9个');
    }

    // 生成完整文本（用于复制）
    const fullText = generateBeatBoardFullText(data);

    const result: BeatBoardPrompt = {
      ...data,
      fullText
    };

    console.log('✅ [StoryboardGen] Beat Board九宫格提示词生成完成');
    return result;
  } catch (error) {
    console.error('❌ [StoryboardGen] Beat Board生成失败:', error);
    throw error;
  }
}

/**
 * 生成Beat Board完整文本（用于复制）
 */
function generateBeatBoardFullText(data: any): string {
  let text = `# Beat Board 九宫格提示词 - ${data.episode}\n\n`;

  text += `## 基本信息\n`;
  text += `- 项目名称：${data.projectName}\n`;
  text += `- 集数/章节：${data.episode}\n`;
  text += `- 视觉风格：${data.visualStyle}\n`;
  text += `- 目标媒介：${data.targetMedium}\n`;
  text += `- 画幅比例：${data.aspectRatio}\n\n`;

  text += `## 剧情概述\n${data.plotSummary}\n\n`;
  text += `## 角色一致性\n${data.characterConsistency}\n\n`;
  text += `## 视觉规范\n${data.visualGuidelines}\n\n`;

  text += `## Panel Breakdown（九格关键帧拆解）\n\n`;

  data.scenes.forEach((scene: any) => {
    text += `### ${scene.gridIndex}（第${Math.ceil(scene.gridIndex / 3)}行${['左', '中', '右'][(scene.gridIndex - 1) % 3]}）——【${scene.title}】\n\n`;
    text += `**视角**：${scene.viewpoint}\n\n`;
    text += `**重点**：${scene.keyPoint}\n\n`;
    text += `**完整提示词**：\n${scene.fullPrompt}\n\n`;
    text += `---\n\n`;
  });

  return text;
}

/**
 * 生成Sequence Board四宫格提示词（9组×4格=36个场景）
 * @param beatBoardPrompt Beat Board数据
 * @param scriptText 原始剧本文本
 * @returns Sequence Board提示词数据
 */
export async function generateSequenceBoardPrompt(
  beatBoardPrompt: BeatBoardPrompt,
  scriptText: string,
  selectedGridIndices?: number[]
): Promise<SequenceBoardPrompt> {
  const selectedSet = selectedGridIndices && selectedGridIndices.length > 0
    ? new Set(selectedGridIndices)
    : null;
  const selectedScenes = selectedSet
    ? beatBoardPrompt.scenes.filter(scene => selectedSet.has(scene.gridIndex))
    : beatBoardPrompt.scenes;

  console.log(`🎞️ [StoryboardGen] 开始生成Sequence Board四宫格提示词（${selectedScenes.length}组）...`);

  const groups: any[] = [];

  // 为每个Beat Board场景生成对应的四宫格
  for (let i = 0; i < selectedScenes.length; i++) {
    const scene = selectedScenes[i];
    console.log(`   生成第${i + 1}/${selectedScenes.length}组四宫格（来源：格${scene.gridIndex}）...`);


    const prompt = `你是一名专业的影视分镜师。请为Beat Board九宫格中的第${scene.gridIndex}格生成四宫格展开提示词。

## 基本信息
- 项目名称：${beatBoardPrompt.projectName}
- 集数/章节：${beatBoardPrompt.episode}
- 视觉风格：${beatBoardPrompt.visualStyle}
- 目标媒介：${beatBoardPrompt.targetMedium}
- 画幅比例：${beatBoardPrompt.aspectRatio}

## 原始剧本
${scriptText}

## 角色一致性
${beatBoardPrompt.characterConsistency}

## 视觉规范
${beatBoardPrompt.visualGuidelines}

## 来源场景（Beat Board 格${scene.gridIndex}）
**标题**：${scene.title}
**视角**：${scene.viewpoint}
**重点**：${scene.keyPoint}
**完整描述**：${scene.fullPrompt}

## 任务要求

请将这个场景展开为四宫格（2×2布局），采用"起—承—转—合"结构，展现一段连续的动作/情绪序列。

### 四宫格结构
- **格1（左上）- 起**：序列的开始状态
- **格2（右上）- 承**：动作/情绪的发展
- **格3（左下）- 转**：关键转折点
- **格4（右下）- 合**：序列的结束状态

### 一致性要求
- 继承Beat Board格${scene.gridIndex}的角色外观、场景风格、光影基调
- 只描述动作/情绪/镜头的细微变化
- 保持视觉连贯性

### 输出格式

请严格按照以下JSON格式输出：

{
  "sourceGridIndex": ${scene.gridIndex},
  "sourceTitle": "${scene.title}",
  "referenceImageNote": "垫图来源：九宫格格${scene.gridIndex}【${scene.title}】",
  "narrativeStructure": "起（描述）— 承（描述）— 转（描述）— 合（描述）",
  "cells": [
    {
      "cellIndex": 1,
      "position": "left-top",
      "title": "格子标题",
      "viewpoint": "视角描述（详细）",
      "keyPoint": "重点说明",
      "fullPrompt": "完整的AI图像生成提示词"
    }
  ],
  "continuityCheck": "连贯性检查说明"
}

注意：
1. cells数组必须包含4个格子
2. fullPrompt要继承Beat Board的视觉元素，只描述变化
3. 输出纯JSON，不要包含markdown代码块标记`;

    try {
      const response = await callKegeAIAPI(prompt, 'gpt-5.2');
      const groupData = parseJSONResponse(response);

      if (!groupData.cells || groupData.cells.length !== 4) {
        throw new Error(`第${i + 1}组四宫格格子数量必须为4个`);
      }

      groups.push(groupData);
      console.log(`   ✅ 第${i + 1}/${selectedScenes.length}组完成`);

    } catch (error) {
      console.error(`   ❌ 第${i + 1}/9组失败:`, error);
      throw error;
    }
  }

  // 生成完整文本
  const fullText = generateSequenceBoardFullText({
    projectName: beatBoardPrompt.projectName,
    episode: beatBoardPrompt.episode,
    visualStyle: beatBoardPrompt.visualStyle,
    targetMedium: beatBoardPrompt.targetMedium,
    aspectRatio: beatBoardPrompt.aspectRatio,
    groups
  });

  const result: SequenceBoardPrompt = {
    projectName: beatBoardPrompt.projectName,
    episode: beatBoardPrompt.episode,
    visualStyle: beatBoardPrompt.visualStyle,
    targetMedium: beatBoardPrompt.targetMedium,
    aspectRatio: beatBoardPrompt.aspectRatio,
    groups,
    fullText
  };

  console.log(`✅ [StoryboardGen] Sequence Board四宫格提示词生成完成（${groups.length}组×4=${groups.length * 4}格）`);

  return result;
}

/**
 * 生成Sequence Board完整文本（用于复制）
 */
function generateSequenceBoardFullText(data: any): string {
  let text = `# Sequence Board 四宫格提示词 - ${data.episode}\n\n`;

  text += `## 基本信息\n`;
  text += `- 项目名称：${data.projectName}\n`;
  text += `- 集数/章节：${data.episode}\n`;
  text += `- 视觉风格：${data.visualStyle}\n`;
  text += `- 目标媒介：${data.targetMedium}\n`;
  text += `- 画幅比例：${data.aspectRatio}\n\n`;

  text += `## 说明\n`;
  text += `本文档为九宫格中每一格的四宫格展开提示词。每组四宫格展开一段连续的动作/情绪序列，采用"起—承—转—合"结构。\n\n`;
  text += `**一致性保障**：\n`;
  text += `- 四宫格生成时，使用九宫格对应格作为参考图片（垫图）输入\n`;
  text += `- 继承九宫格的角色外观、场景风格、光影基调\n`;
  text += `- 只描述动作/情绪/镜头的细微变化\n\n`;

  text += `---\n\n`;

  data.groups.forEach((group: any, groupIndex: number) => {
    text += `## 格${group.sourceGridIndex}展开——【${group.sourceTitle}】\n\n`;
    text += `**${group.referenceImageNote}**\n\n`;
    text += `**叙事结构**：${group.narrativeStructure}\n\n`;
    text += `---\n\n`;

    group.cells.forEach((cell: any) => {
      const positionMap: Record<string, string> = {
        'left-top': '左上',
        'right-top': '右上',
        'left-bottom': '左下',
        'right-bottom': '右下'
      };
      const positionText = positionMap[cell.position] || cell.position;

      text += `### ${cell.cellIndex}（${positionText}）——【${cell.title}】\n\n`;
      text += `**视角**：${cell.viewpoint}\n\n`;
      text += `**重点**：${cell.keyPoint}\n\n`;
      text += `**完整提示词**：\n${cell.fullPrompt}\n\n`;
      text += `---\n\n`;
    });

    text += `**四宫格连贯性检查**：\n${group.continuityCheck}\n\n`;
    text += `---\n\n`;
  });

  return text;
}

// 速率限制状态
let consecutiveRateLimitErrors = 0;
let currentDelay = 2000; // 初始延迟2秒

/**
 * 调用KEGEAI gpt-5.2 API（通过后端代理 - 令牌池）
 * @param prompt 提示词
 * @param model 模型名称
 * @returns API响应文本
 */
async function callKegeAIAPI(prompt: string, model: string = 'gpt-5.2'): Promise<string> {
  return enqueueKegeaiTask({
    type: 'text',
    priority: 'normal',
    metadata: {
      engine: 'kegeai',
      model,
      prompt
    },
    execute: async () => {
      // 使用后端代理（令牌池）
      const url = '/api/proxy/kegeai/text';

      const requestBody = {
        model: model,
        messages: [
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0.7,
        max_tokens: 8000  // 增加 token 限制以支持复杂分镜生成
      };

      const controller = new AbortController();
      const timeoutMs = 300000;
      const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal
        });

        if (!response.ok) {
          const errorText = await response.text();

          // 检测429速率限制错误
          if (response.status === 429) {
            consecutiveRateLimitErrors++;
            // 动态增加延迟：每次429错误延迟翻倍，最高10秒
            currentDelay = Math.min(currentDelay * 2, 10000);
            console.warn(`⚠️ [StoryboardGen] 触发速率限制，延迟已增加至 ${currentDelay/1000}秒`);
          }

          throw new Error(`KEGEAI API 调用失败: ${response.status} ${errorText}`);
        }

        const data = await response.json();

        if (!data.choices || data.choices.length === 0) {
          throw new Error('KEGEAI API 返回空结果');
        }

        const text = data.choices[0].message.content;

        // 成功时逐步降低延迟
        if (consecutiveRateLimitErrors > 0) {
          consecutiveRateLimitErrors = Math.max(0, consecutiveRateLimitErrors - 1);
          currentDelay = Math.max(2000, currentDelay * 0.8); // 逐步恢复到2秒
          console.log(`✅ [StoryboardGen] 请求成功，延迟恢复至 ${currentDelay/1000}秒`);
        }

        return text;
      } catch (error: any) {
        if (error?.name === 'AbortError') {
          throw new Error(`KEGEAI API 调用超时（${timeoutMs / 1000}秒）`);
        }
        throw error;
      } finally {
        window.clearTimeout(timeoutId);
      }
    }
  });
}


/**
 * 生成动态提示词（Motion Prompts）- 九宫格 + 四宫格
 * @param beatBoardPrompt Beat Board数据
 * @param sequenceBoardPrompt Sequence Board数据
 * @param scriptText 原始剧本文本
 * @returns 动态提示词结果
 */
export async function generateMotionPrompts(
  beatBoardPrompt: BeatBoardPrompt,
  sequenceBoardPrompt: SequenceBoardPrompt,
  scriptText: string
): Promise<MotionPromptResult> {

  console.log('🎬 [StoryboardGen] 开始生成动态提示词（九宫格 + 四宫格）...');

  const allPrompts: MotionPrompt[] = [];
  let globalIndex = 1;

  for (let sceneIndex = 0; sceneIndex < beatBoardPrompt.scenes.length; sceneIndex++) {
    const scene = beatBoardPrompt.scenes[sceneIndex];
    console.log(`   生成第${sceneIndex + 1}/9个九宫格动态提示词（来源：格${scene.gridIndex}）...`);

    const prompt = `你是一名专业的视频动画师（Animator）。请根据分镜场景描述生成简洁的动态提示词。

## 基本信息
- 项目名称：${beatBoardPrompt.projectName}
- 集数/章节：${beatBoardPrompt.episode}
- 视觉风格：${beatBoardPrompt.visualStyle}
- 目标媒介：${beatBoardPrompt.targetMedium}
- 画幅比例：${beatBoardPrompt.aspectRatio}

## 场景信息
**来源**：Beat Board 格${scene.gridIndex}
**标题**：${scene.title}
**视角**：${scene.viewpoint}
**重点**：${scene.keyPoint}
**完整描述**：${scene.fullPrompt}

## 动态提示词方法论

### 第一性原则
1. **图片已见原则**：图片中已有的元素不描述，只描述变化
2. **简洁优先**：20-80字符最佳，最多不超过150字符
3. **具体动作原则**：用具体的物理动作词汇，不用抽象概念
4. **运动限制原则**：最多1-2个镜头运动，1-2个主体动作

### 动态提示词结构
**基本公式**：镜头运动 + 主体动作 + 速度/节奏 + 氛围/风格

## 任务要求
1. **只描述动作和变化**，不描述图片中已有的静态元素
2. **字符限制**：20-80字符最佳
3. **结构清晰**：镜头运动（如果有）+ 主体动作 + 速度/节奏（如果需要）+ 氛围（如果需要）
4. **避免冗余**：不重复场景描述中已有的信息

## 输出格式
直接输出动态提示词文本，不要包含任何其他说明或标记。`;

    try {
      let motionText: string;
      let retryCount = 0;
      const maxRetries = 3;

      while (retryCount < maxRetries) {
        try {
          motionText = await callKegeAIAPI(prompt, 'gpt-5.2');
          break;
        } catch (apiError: any) {
          const errorMessage = apiError.message || '';
          if (errorMessage.includes('429') && retryCount < maxRetries - 1) {
            retryCount++;
            const waitTime = 30000;
            console.warn(`   ⚠️ Beat Board 第${scene.gridIndex}格触发速率限制，等待${waitTime / 1000}秒后重试 (${retryCount}/${maxRetries})...`);
            await new Promise(resolve => setTimeout(resolve, waitTime));
          } else {
            throw apiError;
          }
        }
      }

      const cleanMotionText = motionText!.trim().replace(/\n+/g, ' ').substring(0, 150);

      allPrompts.push({
        sourceType: 'beatBoard',
        sourceGridIndex: scene.gridIndex,
        globalIndex,
        motionDescription: cleanMotionText
      });

      console.log(`   ✅ Beat Board 第${scene.gridIndex}格完成`);
      globalIndex++;

      if (globalIndex <= beatBoardPrompt.scenes.length + sequenceBoardPrompt.groups.length * 4) {
        console.log(`   ⏳ 延迟${currentDelay/1000}秒，避免速率限制...`);
        await new Promise(resolve => setTimeout(resolve, currentDelay));
      }
    } catch (error) {
      console.error(`   ❌ Beat Board 第${scene.gridIndex}格失败:`, error);
      throw error;
    }
  }

  // 为每个Sequence Board组生成动态提示词（已生成的四宫格）
  for (let groupIndex = 0; groupIndex < sequenceBoardPrompt.groups.length; groupIndex++) {
    const group = sequenceBoardPrompt.groups[groupIndex];
    console.log(`   生成第${groupIndex + 1}/${sequenceBoardPrompt.groups.length}组四宫格动态提示词（来源：格${group.sourceGridIndex}）...`);

    // 为该组的4个格子生成动态提示词
    for (let cellIndex = 0; cellIndex < group.cells.length; cellIndex++) {
      const cell = group.cells[cellIndex];


      const prompt = `你是一名专业的视频动画师（Animator）。请根据分镜场景描述生成简洁的动态提示词。

## 基本信息
- 项目名称：${sequenceBoardPrompt.projectName}
- 集数/章节：${sequenceBoardPrompt.episode}
- 视觉风格：${sequenceBoardPrompt.visualStyle}
- 目标媒介：${sequenceBoardPrompt.targetMedium}
- 画幅比例：${sequenceBoardPrompt.aspectRatio}

## 场景信息
**来源**：格${group.sourceGridIndex}展开 → 第${cell.cellIndex}格（${cell.position}）
**标题**：${cell.title}
**视角**：${cell.viewpoint}
**重点**：${cell.keyPoint}
**完整描述**：${cell.fullPrompt}

## 动态提示词方法论

### 第一性原则
1. **图片已见原则**：图片中已有的元素不描述，只描述变化
2. **简洁优先**：20-80字符最佳，最多不超过150字符
3. **具体动作原则**：用具体的物理动作词汇，不用抽象概念
4. **运动限制原则**：最多1-2个镜头运动，1-2个主体动作

### 动态提示词结构
**基本公式**：镜头运动 + 主体动作 + 速度/节奏 + 氛围/风格

### 词汇库参考

**镜头运动**：
- 推进镜头 (Push in)
- 拉远镜头 (Pull out)
- 横摇镜头 (Pan left/right)
- 跟随镜头 (Follow shot)
- 固定镜头 (Static shot)

**主体动作**：
- 转身 (Turn around)
- 抬头/低头 (Look up/down)
- 走近/走远 (Walk toward/away)
- 伸手/挥手 (Reach out/Wave)
- 坐下/起立 (Sit down/Stand up)

**速度/节奏**：
- 缓慢 (Slowly)
- 匀速 (Steadily)
- 快速 (Quickly)
- 突然 (Suddenly)
- 逐渐 (Gradually)

**氛围/风格**：
- 紧张 (Tense)
- 平静 (Calm)
- 神秘 (Mysterious)
- 温馨 (Warm)

## 任务要求

请为这个场景生成一个简洁的动态提示词，要求：

1. **只描述动作和变化**，不描述图片中已有的静态元素
2. **字符限制**：20-80字符最佳
3. **结构清晰**：镜头运动（如果有）+ 主体动作 + 速度/节奏（如果需要）+ 氛围（如果需要）
4. **避免冗余**：不重复场景描述中已有的信息

## 输出格式

直接输出动态提示词文本，不要包含任何其他说明或标记。

示例输出：
- "镜头缓慢推进，角色转身抬头，表情逐渐凝重"
- "固定镜头，角色快速走近，伸手指向前方"
- "横摇镜头跟随，角色低头沉思，氛围平静"`;

      try {
        let motionText: string;
        let retryCount = 0;
        const maxRetries = 3;

        // 重试机制：检测到429错误时等待后重试
        while (retryCount < maxRetries) {
          try {
            motionText = await callKegeAIAPI(prompt, 'gpt-5.2');
            break; // 成功，跳出重试循环
          } catch (apiError: any) {
            const errorMessage = apiError.message || '';

            // 检测429速率限制错误
            if (errorMessage.includes('429') && retryCount < maxRetries - 1) {
              retryCount++;
              const waitTime = 30000; // 等待30秒
              console.warn(`   ⚠️ 第${globalIndex}/36个触发速率限制，等待${waitTime/1000}秒后重试 (${retryCount}/${maxRetries})...`);
              await new Promise(resolve => setTimeout(resolve, waitTime));
            } else {
              throw apiError; // 非429错误或重试次数用尽，抛出异常
            }
          }
        }

        // 去除可能的多余空格和换行
        const cleanMotionText = motionText!.trim().replace(/\n+/g, ' ').substring(0, 150);

        allPrompts.push({
          sourceType: 'sequenceBoard',
          sourceGridIndex: group.sourceGridIndex,
          cellIndex: cell.cellIndex,
          globalIndex: globalIndex,
          motionDescription: cleanMotionText
        });

        console.log(`   ✅ 第${globalIndex}个完成: ${cleanMotionText.substring(0, 30)}...`);
        globalIndex++;

        if (globalIndex <= beatBoardPrompt.scenes.length + sequenceBoardPrompt.groups.length * 4) {
          console.log(`   ⏳ 延迟${currentDelay/1000}秒，避免速率限制...`);
          await new Promise(resolve => setTimeout(resolve, currentDelay));
        }

      } catch (error) {
        console.error(`   ❌ 第${globalIndex}/36个失败:`, error);
        throw error;
      }
    }
  }

  // 生成完整文本
  const fullText = generateMotionPromptsFullText({
    projectName: sequenceBoardPrompt.projectName,
    episode: sequenceBoardPrompt.episode,
    visualStyle: sequenceBoardPrompt.visualStyle,
    targetMedium: sequenceBoardPrompt.targetMedium,
    aspectRatio: sequenceBoardPrompt.aspectRatio,
    prompts: allPrompts
  });

  const result: MotionPromptResult = {
    projectName: sequenceBoardPrompt.projectName,
    episode: sequenceBoardPrompt.episode,
    visualStyle: sequenceBoardPrompt.visualStyle,
    targetMedium: sequenceBoardPrompt.targetMedium,
    aspectRatio: sequenceBoardPrompt.aspectRatio,
    prompts: allPrompts,
    fullText
  };

  console.log(`✅ [StoryboardGen] 动态提示词生成完成（${allPrompts.length}个）`);
  return result;
}


/**
 * 生成动态提示词完整文本（用于复制）
 */
function generateMotionPromptsFullText(data: Omit<MotionPromptResult, 'fullText'>): string {
  let text = `# 动态提示词 (Motion Prompts) - ${data.episode}\n\n`;

  text += `## 基本信息\n`;
  text += `- 项目名称：${data.projectName}\n`;
  text += `- 集数/章节：${data.episode}\n`;
  text += `- 视觉风格：${data.visualStyle}\n`;
  text += `- 目标媒介：${data.targetMedium}\n`;
  text += `- 画幅比例：${data.aspectRatio}\n\n`;

  text += `## 说明\n`;
  text += `本文档包含九宫格与四宫格的动态提示词，用于视频生成。\n`;
  text += `每个提示词遵循\"图片已见原则\"，只描述动作和变化，不重复静态元素。\n\n`;


  text += `---\n\n`;

  let currentBeatGrid = -1;
  data.prompts
    .filter(prompt => prompt.sourceType === 'beatBoard')
    .forEach((prompt) => {
      if (prompt.sourceGridIndex !== currentBeatGrid) {
        currentBeatGrid = prompt.sourceGridIndex;
        text += `## 九宫格格${prompt.sourceGridIndex}动态提示词\n\n`;
      }

      text += `### ${prompt.globalIndex}. 九宫格\n`;
      text += `${prompt.motionDescription}\n\n`;
    });

  text += `---\n\n`;

  let currentSequenceGrid = -1;
  data.prompts
    .filter(prompt => prompt.sourceType === 'sequenceBoard')
    .forEach((prompt) => {
      if (prompt.sourceGridIndex !== currentSequenceGrid) {
        currentSequenceGrid = prompt.sourceGridIndex;
        text += `## 四宫格格${prompt.sourceGridIndex}动态提示词\n\n`;
      }

      text += `### ${prompt.globalIndex}. 第${prompt.cellIndex}格\n`;
      text += `${prompt.motionDescription}\n\n`;
    });


  return text;
}
