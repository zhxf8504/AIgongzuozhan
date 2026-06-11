/**
 * SeedancePromptService - Seedance 2.0 提示词生成服务
 * 负责生成符合 Seedance 2.0 规范的动态视频提示词
 * 包含 @引用语法 和 平台约束验证
 */

import { SeedancePromptModel } from '../models/SeedancePromptModel';
import {
  DirectorNote,
  CharacterPrompt,
  ScenePrompt,
  SeedancePrompt,
  SeedancePromptSegment,  // v3.7.3新增：导入片段类型
  AssetReference,
  BeatBreakdown  // v3.7.2新增：导入 BeatBreakdown 类型
} from '../models/storyboard-types';
import { kegeaiService } from './kegeaiService';

const AI_SERVICE_AVAILABLE = true;

export class SeedancePromptService {
  /**
   * 生成 Seedance 2.0 提示词
   * v3.7.3更新：每个节拍生成 3-N 个提示词片段
   */
  static async generatePrompts(
    projectId: number,
    episode: string,
    directorNotes: DirectorNote[],
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    scriptBreakdown: BeatBreakdown[]  // v3.7.2新增：节拍拆解数据（包含 scriptSegment）
  ): Promise<{
    prompts: SeedancePrompt[];
    assetMapping: Record<string, AssetReference>;
    review: any;
  }> {
    try {
      // 1. 建立素材对应表
      const assetMapping = this.buildAssetMapping(characters, scenes);

      // 2. 为每个节拍生成 3-N 个 Seedance 提示词片段
      const prompts: SeedancePrompt[] = [];

      for (let i = 0; i < directorNotes.length; i++) {
        const note = directorNotes[i];

        // v3.7.2：从 scriptBreakdown 中找到对应节拍的剧本片段
        const beat = scriptBreakdown.find(b => b.beat_id === note.beat_id);

        // v3.7.3：生成多个片段
        const segments = AI_SERVICE_AVAILABLE
          ? await this.generateBeatSegmentsAI(note, beat, assetMapping)
          : this.generateBeatSegmentsMock(note, beat, assetMapping);

        // 构建节拍数据结构
        prompts.push({
          beatIndex: i + 1,  // 节拍序号从1开始
          segments
        });
      }

      // 3. 保存到数据库
      await SeedancePromptModel.create(projectId, episode, prompts, assetMapping);

      return {
        prompts,
        assetMapping,
        review: null // 审核在 Controller 中调用
      };
    } catch (error) {
      console.error('Seedance prompt generation error:', error);
      throw error;
    }
  }

  /**
   * 建立素材对应表
   * 人物：@图片1-N
   * 场景：@图片N+1-M
   */
  private static buildAssetMapping(
    characters: CharacterPrompt[],
    scenes: ScenePrompt[]
  ): Record<string, AssetReference> {
    const mapping: Record<string, AssetReference> = {};

    // 人物素材
    characters.forEach(char => {
      if (char.asset_ref_id) {
        mapping[char.asset_ref_id] = {
          type: 'character',
          id: char.character_id,
          name: char.character_name,
          url: char.reference_image_url
        };
      }
    });

    // 场景素材
    scenes.forEach(scene => {
      if (scene.asset_ref_id) {
        mapping[scene.asset_ref_id] = {
          type: 'scene',
          id: scene.scene_id,
          name: scene.scene_name,
          url: scene.reference_image_url
        };
      }
    });

    return mapping;
  }

  /**
   * 调用 AI 生成单个节拍的多个提示词片段
   * v3.7.3新增：智能拆分节拍为 3-N 个片段
   */
  private static async generateBeatSegmentsAI(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    assetMapping: Record<string, AssetReference>
  ): Promise<SeedancePromptSegment[]> {
    const systemPrompt = this.buildSeedanceSystemPrompt(assetMapping);
    const userPrompt = this.buildSeedanceUserPrompt(directorNote, beat);

    // 调用 KegeAI gpt-5.2 生成 Seedance 提示词片段
    const response = await kegeaiService.chat({
      model: 'gpt-5.2',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.7
    });

    return this.parseSeedanceSegments(response);
  }

  /**
   * 模拟生成单个节拍的多个提示词片段
   * v3.7.3新增：Mock模式，生成3个固定片段
   */
  private static generateBeatSegmentsMock(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    assetMapping: Record<string, AssetReference>
  ): SeedancePromptSegment[] {
    // 查找可用的人物和场景素材
    const characterRefs = Object.entries(assetMapping)
      .filter(([_, asset]) => asset.type === 'character')
      .map(([ref]) => ref);
    const sceneRefs = Object.entries(assetMapping)
      .filter(([_, asset]) => asset.type === 'scene')
      .map(([ref]) => ref);

    // Mock模式：固定生成3个片段
    const segments: SeedancePromptSegment[] = [];

    // 片段1：建立镜头
    let prompt1 = '';
    if (characterRefs.length > 0) {
      prompt1 += `${characterRefs[0]} 作为首帧。`;
    }
    prompt1 += directorNote.vision_description.substring(0, 100);
    if (sceneRefs.length > 0) {
      prompt1 += ` 场景参考 ${sceneRefs[0]}。`;
    }

    segments.push({
      segmentIndex: 1,
      prompt: prompt1
    });

    // 片段2：动作发展
    let prompt2 = directorNote.character_action || '人物动作展开';
    if (beat?.script_segment) {
      // 提取第一条对白
      const dialogueMatch = beat.script_segment.match(/([^：:\n]+)[：:]\s*(.+)/);
      if (dialogueMatch) {
        prompt2 += `，${dialogueMatch[1]}说："${dialogueMatch[2]}"`;
      }
    }

    segments.push({
      segmentIndex: 2,
      prompt: prompt2
    });

    // 片段3：收尾
    let prompt3 = `镜头${directorNote.camera_movement || '平移'}`;
    if (directorNote.atmosphere) {
      prompt3 += `，营造${directorNote.atmosphere}的氛围。`;
    }

    segments.push({
      segmentIndex: 3,
      prompt: prompt3
    });

    console.log(`[Mock模式] 节拍 ${directorNote.beat_id} 生成了 ${segments.length} 个片段`);
    return segments;
  }

  /**
   * 构建 Seedance 提示词系统提示
   * v3.7.3更新：要求AI将节拍拆分为3-N个片段
   */
  private static buildSeedanceSystemPrompt(
    assetMapping: Record<string, AssetReference>
  ): string {
    // 构建素材清单
    const assetList = Object.entries(assetMapping)
      .map(([ref, asset]) => {
        if (asset.type === 'scene' && asset.name.includes('九宫格')) {
          return `  - ${ref}: 场景九宫格 - ${asset.name}（⚠️ 这是一个3×3九宫格图片，包含9个场景）`;
        }
        return `  - ${ref}: ${asset.type === 'character' ? '人物' : '场景'} - ${asset.name}`;
      })
      .join('\n');

    return `你是一名专业的分镜师，擅长将导演的视觉构想转化为可执行的 Seedance 2.0 动态视频提示词。

# 核心任务（v3.7.3更新）

**你需要将每个节拍拆分为 3-N 个连续的提示词片段**（N 由你根据内容复杂度智能决定）：
- **最少 3 段**，最多不限
- 根据剧情密度、动作数量、情绪转折自动决定分段数量
- 每段是一个独立的视频生成单元，最终拼接成完整节拍

# 拆分原则

1. **连续性**：片段之间必须连贯，镜头衔接流畅
2. **智能拆分**：
   - 简单节拍（单一动作）：拆3段
   - 中等节拍（2-3个动作/对白）：拆4段
   - 复杂节拍（多个动作/情绪转折）：拆5段或更多
3. **对白智能嵌入**：
   - 读取节拍的剧本片段（script_segment）
   - 自动判断每句对白应该出现在哪个片段
   - 格式："{角色名}说：\\"{台词}\\""
4. **镜头衔接设计**：
   - 自动设计每段的镜头类型（远景/中景/特写）
   - 确保片段间镜头切换合理（不要突兀跳切）

# 可用素材清单

${assetList}

# @ 引用语法规范

**使用方式**：
- \`@图片1 作为首帧\` - 将图片设为视频第一帧
- \`参考 @图片1 的人物形象\` - 引用人物造型
- \`场景参考 @图片3\` - 引用场景环境

**场景九宫格引用规则**：
如果素材清单中有"场景九宫格"，引用时需要说明使用九宫格中的哪个位置：
- 九宫格顺序（从左到右，从上到下）：
  \`\`\`
  位置1（左上） 位置2（中上） 位置3（右上）
  位置4（左中） 位置5（中间） 位置6（右中）
  位置7（左下） 位置8（中下） 位置9（右下）
  \`\`\`
- 引用示例：\`场景参考 @图片5（使用九宫格中的位置2，即中上位置的XX场景）\`

# 输出格式

每个节拍返回一个数组，包含 3-N 个片段，每个片段格式如下：
\`\`\`json
{
  "segmentIndex": 1,
  "prompt": "完整的分镜提示词（包含 @引用、对白、镜头描述）"
}
\`\`\`

**完整示例（拆分为3段）**：
\`\`\`json
[
  {
    "segmentIndex": 1,
    "prompt": "@图片1 作为首帧。清晨的阳光透过窗帘缝隙洒进来，小明从睡梦中缓缓睁开眼睛，瞳孔中倒映着窗外飘落的雪花。场景参考 @图片3。画面色调温暖柔和。"
  },
  {
    "segmentIndex": 2,
    "prompt": "镜头从面部特写慢慢推向窗户，小明坐起身，伸了个懒腰，眼神中流露出对新一天的期待。雪花飘落节奏舒缓。"
  },
  {
    "segmentIndex": 3,
    "prompt": "镜头推向窗外，展现银装素裹的世界，树枝上挂满冰晶，营造宁静美好的氛围。"
  }
]
\`\`\`

现在请将导演的讲戏内容转化为 3-N 个 Seedance 2.0 提示词片段。`;
  }

  /**
   * 构建 Seedance 提示词用户提示
   * v3.7.3更新：传递完整的节拍信息，让AI智能拆分和嵌入对白
   */
  private static buildSeedanceUserPrompt(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined
  ): string {
    // 构建剧本片段文本
    let scriptSegmentText = '';
    if (beat?.script_segment) {
      scriptSegmentText = `\n\n**剧本片段原文**：\n${beat.script_segment}\n\n⚠️ 请根据剧本片段，智能判断对白应该嵌入在哪个片段中。`;
    }

    return `请将以下导演讲戏内容转化为 3-N 个连续的 Seedance 2.0 提示词片段：

**剧情点 ID**：${directorNote.beat_id}

**节拍信息**：
- 情节要点：${beat?.plot_point || '未提供'}
- 情绪弧线：${beat?.emotional_arc || '未提供'}
- 时长：${beat?.duration_seconds || 5}秒

**导演视觉描述**：
${directorNote.vision_description}

**镜头运动**：${directorNote.camera_movement || '未指定'}
**人物动作**：${directorNote.character_action || '未指定'}
**光影氛围**：${directorNote.lighting || '未指定'}
**色彩基调**：${directorNote.color_tone || '未指定'}
**整体氛围**：${directorNote.atmosphere || '未指定'}${scriptSegmentText}

---

请输出 3-N 个 Seedance 2.0 提示词片段（JSON 数组格式），必须包含 @引用语法，并智能决定如何拆分和嵌入对白。`;
  }

  /**
   * 解析 AI 返回的 Seedance 提示词片段数组
   * v3.7.3新增：解析多个片段
   */
  private static parseSeedanceSegments(aiResponse: string): SeedancePromptSegment[] {
    try {
      // 清理可能的 markdown 代码块标记
      let cleanedResponse = aiResponse.trim();

      // 去除开头的 ```json 或 ```
      if (cleanedResponse.startsWith('```json')) {
        cleanedResponse = cleanedResponse.replace(/^```json\n?/, '');
      } else if (cleanedResponse.startsWith('```')) {
        cleanedResponse = cleanedResponse.replace(/^```\n?/, '');
      }

      // 去除结尾的 ```
      cleanedResponse = cleanedResponse.replace(/\n?```$/, '').trim();

      const parsed = JSON.parse(cleanedResponse);

      // 验证是否为数组
      if (!Array.isArray(parsed)) {
        throw new Error('AI 返回的数据不是数组格式');
      }

      // 验证每个片段的格式
      const segments: SeedancePromptSegment[] = parsed.map((item, index) => {
        if (typeof item.prompt !== 'string') {
          throw new Error(`片段 ${index + 1} 缺少 prompt 字段或格式不正确`);
        }

        return {
          segmentIndex: item.segmentIndex || index + 1,
          prompt: item.prompt
        };
      });

      // 验证至少有3个片段
      if (segments.length < 3) {
        console.warn(`[警告] AI 只返回了 ${segments.length} 个片段，少于最小要求3个，将补充为3个`);
        // 如果少于3个，复制最后一个片段直到满足3个
        while (segments.length < 3) {
          segments.push({
            segmentIndex: segments.length + 1,
            prompt: segments[segments.length - 1].prompt
          });
        }
      }

      console.log(`[片段解析] 成功解析了 ${segments.length} 个提示词片段`);
      return segments;
    } catch (error) {
      console.error('Failed to parse Seedance segments:', error);
      console.error('Original AI response:', aiResponse);
      throw new Error('AI 返回的 Seedance 提示词片段格式不正确');
    }
  }
}
