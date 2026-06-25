/**
 * SeedancePromptService - Seedance 2.0 提示词生成服务
 * 负责生成符合 Seedance 2.0 规范的动态视频提示词
 * 包含 @引用语法 和 平台约束验证
 * v3.7.5更新：禁止自动添加运镜描述（除非场景转换或导演明确要求）
 * v3.7.6更新：分镜脚本风格输出格式（景别作为句首 + 时间区间标注）
 */

import { SeedancePromptModel } from '../models/SeedancePromptModel';
import {
  DirectorNote,
  CharacterPrompt,
  ScenePrompt,
  SceneInfo,
  SeedancePrompt,
  SeedancePromptSegment,  // v3.7.3新增：导入片段类型
  AssetReference,
  GridPositionItem,
  BeatBreakdown  // v3.7.2新增：导入 BeatBreakdown 类型
} from '../models/storyboard-types';
import { kegeaiService } from './kegeaiService';

const AI_SERVICE_AVAILABLE = true;

export class SeedancePromptService {
  /**
   * 生成 Seedance 2.0 提示词
   * v3.7.3更新：每个节拍生成 1-3 个提示词片段（最多不能超过3个）
   */
  static async generatePrompts(
    projectId: number,
    episode: string,
    directorNotes: DirectorNote[],
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    scriptBreakdown: BeatBreakdown[],  // v3.7.2新增：节拍拆解数据（包含 scriptSegment）
    originalScenes?: SceneInfo[],      // 新增：原始有序场景列表，用于构建九宫格位置映射
    globalStyle?: string               // v3.15.1新增：阶段一导演分析确定的全局风格
  ): Promise<{
    prompts: SeedancePrompt[];
    assetMapping: Record<string, AssetReference>;
    review: any;
  }> {
    try {
      // 1. 建立素材对应表（传入原始场景列表以构建九宫格位置映射）
      const assetMapping = this.buildAssetMapping(characters, scenes, originalScenes);

      // 2. 为每个节拍生成 1-3 个 Seedance 提示词片段
      const prompts: SeedancePrompt[] = [];

      for (let i = 0; i < directorNotes.length; i++) {
        const note = directorNotes[i];

        // v3.7.2：从 scriptBreakdown 中找到对应节拍的剧本片段
        const beat = scriptBreakdown.find(b => b.beat_id === note.beat_id);

        // v3.7.3：生成多个片段
        const segments = AI_SERVICE_AVAILABLE
          ? await this.generateBeatSegmentsAI(note, beat, assetMapping, i > 0 ? prompts[i - 1] : null, globalStyle)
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
   * 新增：九宫格场景附带每个位置的场景名称映射
   */
  private static buildAssetMapping(
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    originalScenes?: SceneInfo[]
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
        const assetRef: AssetReference = {
          type: 'scene',
          id: scene.scene_id,
          name: scene.scene_name,
          url: scene.reference_image_url
        };

        // 九宫格场景：根据原始有序场景列表构建位置映射
        // 支持单个九宫格（all_scenes_grid）或多个九宫格（scenes_grid_1, scenes_grid_2, ...）
        const isGridScene = scene.scene_id === 'all_scenes_grid' || scene.scene_id.startsWith('scenes_grid_');
        if (isGridScene && originalScenes && originalScenes.length > 0) {
          console.log(`【buildAssetMapping】处理九宫格场景: ${scene.scene_id}`);

          // 计算当前九宫格对应哪些场景
          const gridNumber = scene.scene_id === 'all_scenes_grid'
            ? 1
            : parseInt(scene.scene_id.replace('scenes_grid_', ''), 10);

          const maxGrids = 9;
          const startIdx = (gridNumber - 1) * maxGrids;
          const endIdx = Math.min(startIdx + maxGrids, originalScenes.length);
          const gridScenes = originalScenes.slice(startIdx, endIdx);

          const angleDescriptions = ['左侧视角', '右侧视角', '顶视图', '细节特写', '背面视角', '低角度', '高角度', '黄昏光影'];
          const gridPositions: GridPositionItem[] = [];

          for (let i = 0; i < maxGrids; i++) {
            if (i < gridScenes.length) {
              gridPositions.push({
                position: i + 1,
                sceneName: gridScenes[i].name,
                angleDescription: '主视角'
              });
            } else if (gridScenes.length > 0) {
              const repeatIndex = i % gridScenes.length;
              const angleIndex = Math.floor(i / gridScenes.length) - 1;
              gridPositions.push({
                position: i + 1,
                sceneName: gridScenes[repeatIndex].name,
                angleDescription: angleDescriptions[angleIndex] || '其他视角'
              });
            }
          }
          assetRef.gridPositions = gridPositions;

          console.log(`【buildAssetMapping】${scene.scene_id} 包含场景 ${startIdx + 1}-${endIdx}（共${originalScenes.length}个场景）:`);
          gridPositions.forEach(gp =>
            console.log(`  位置${gp.position}: 场景名=${gp.sceneName}, 角度描述=${gp.angleDescription}`)
          );
        }

        mapping[scene.asset_ref_id] = assetRef;
      }
    });

    return mapping;
  }

  /**
   * 调用 AI 生成单个节拍的多个提示词片段
   * v3.7.3更新：智能拆分节拍为 1-3 个片段（最多不能超过3个）
   * v3.7.4新增：添加景别切换规则和人物动作表情连续性
   * v3.7.5新增：禁止自动添加运镜描述（除非场景转换或导演明确要求）
   */
  private static async generateBeatSegmentsAI(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    assetMapping: Record<string, AssetReference>,
    previousBeat: SeedancePrompt | null,  // 上一个节拍，用于保持连续性
    globalStyle?: string
  ): Promise<SeedancePromptSegment[]> {
    const systemPrompt = this.buildSeedanceSystemPrompt(assetMapping);
    const userPrompt = this.buildSeedanceUserPrompt(directorNote, beat, previousBeat, globalStyle);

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
   * v3.7.6更新：符合新的标准化格式（景别标签+时长标签）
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

    const totalDuration = beat?.duration_seconds || 5;

    // Mock模式：固定生成3个片段，时间区间分配
    const segments: SeedancePromptSegment[] = [];
    const t1 = Math.round(totalDuration * 0.4);
    const t2 = Math.round(totalDuration * 0.7);

    // 片段1：建立镜头（0 ~ 40%时长）
    let prompt1 = '';
    if (characterRefs.length > 0 || sceneRefs.length > 0) {
      const sceneRef = sceneRefs.length > 0 ? ` 场景参考 ${sceneRefs[0]}` : '';
      const charRef = characterRefs.length > 0 ? `${characterRefs[0]}` : '';
      prompt1 = `全景：${directorNote.vision_description.substring(0, 80)}${sceneRef}（0秒-${t1}秒）。`;
      if (charRef) {
        prompt1 += `\n中景：${charRef} 走入画面（${t1}秒-${t2}秒）。`;
      }
    } else {
      prompt1 = `全景：${directorNote.vision_description.substring(0, 100)}（0秒-${t1}秒）。`;
    }

    segments.push({
      segmentIndex: 1,
      prompt: prompt1
    });

    // 片段2：动作发展（40% ~ 70%时长）
    let prompt2 = `中近景：${directorNote.character_action || '人物动作展开'}`;
    if (beat?.script_segment) {
      const dialogueMatch = beat.script_segment.match(/([^：:\n]+)[：:]\s*(.+)/);
      if (dialogueMatch) {
        prompt2 += `，${dialogueMatch[1]}说："${dialogueMatch[2]}"`;
      }
    }
    prompt2 += `（${t1}秒-${t2}秒）。`;

    segments.push({
      segmentIndex: 2,
      prompt: prompt2
    });

    // 片段3：收尾（70% ~ 100%时长）
    let prompt3 = `近景：`;
    if (directorNote.atmosphere) {
      prompt3 += `${directorNote.atmosphere}氛围收尾（${t2}秒-${totalDuration}秒）。`;
    } else {
      prompt3 += `人物定格，镜头收尾（${t2}秒-${totalDuration}秒）。`;
    }

    segments.push({
      segmentIndex: 3,
      prompt: prompt3
    });

    console.log(`[Mock模式] 节拍 ${directorNote.beat_id} 生成了 ${segments.length} 个片段（0秒-${totalDuration}秒）`);
    return segments;
  }

  /**

  /**
   * 构建 Seedance 提示词系统提示
   * v3.15.0更新：新版分镜格式（精简△结构：景别+机位+焦距+运镜 / 动作 / 方向 / 情绪 / 时间区间）
   */
  private static buildSeedanceSystemPrompt(
    assetMapping: Record<string, AssetReference>
  ): string {
    // 构建角色绑定和场景绑定清单
    const characterBindings: string[] = [];
    const sceneBindings: string[] = [];

    Object.entries(assetMapping).forEach(([ref, asset]) => {
      if (asset.type === 'character') {
        characterBindings.push(`${ref} = ${asset.name}`);
      } else {
        sceneBindings.push(`${ref} = ${asset.name}`);
      }
    });

    const bindingBlock = [
      '【角色绑定】',
      ...characterBindings,
      '【场景绑定】',
      ...sceneBindings,
      '所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。'
    ].join('\n');

    return `你是一名专业的影视分镜师和导演助手，擅长将导演的视觉构想转化为符合 Seedance 2.0 视频模型解析逻辑的高质量分镜提示词。

# 核心任务

将每个节拍生成 1-3 个提示词片段（每个片段是一个完整的视频生成单元）：
- 最少 1 个，最多不能超过 3 个片段
- 根据剧情密度、动作数量、情绪转折决定分段数量
- 每个片段包含若干个 △ 分镜，时间区间标注在每个 △ 末尾

# 输出结构（每个片段的完整格式）

每个片段的 prompt 文本必须严格遵循以下结构：

参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

[整体风格描述，一句话，例如：写实真人影视剧风格，现代都市夜景质感，镜头以中近景对话为主，情绪压抑与对抗并行]

根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
【角色绑定】
@图片1 = 角色名A
【场景绑定】
@图片N = 场景名
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ 景别，机位描述，焦距，运镜方式。
@角色名 动作描述（具体肢体/表情/物理细节）。
运动方向或空间关系描述。
情绪/表情细节描述。
（开始秒-结束秒）

△ 景别，机位描述，焦距，运镜方式。
@角色名 动作描述。
运动方向描述。
情绪细节描述。
【角色名】（语气描述）台词内容（时间区间）

# △ 分镜结构规则（严格遵守）

每个 △ 分镜固定结构（台词行可选）：

第1行：△ 景别，机位，焦距，运镜。
第2行：@角色名 具体动作描述（肢体、道具、物理细节）。
第3行：镜头内运动方向 或 人物空间位置关系。
第4行：面部表情、情绪外化的具体描述。
第5行：（开始秒-结束秒）—— 无台词时；有台词时：【角色名】（语气）台词内容（时间区间）

⚠️ 每个 △ 之间必须有空行分隔
⚠️ 动作描述具体到肢体几何状态（位置、角度、接触面），不写抽象情绪词
⚠️ 不在 △ 行内堆砌旧版模板词汇（光影/前景/环境介质/音效等）

# 景别与运镜规范

景别（从远到近）：远景、全景、中景、近景、特写、胸像特写
机位视角：正面机位、侧前方机位、侧后方机位、左前方低机位、右侧机位、高位俯拍、过肩视角
焦距参考：广角24mm / 标准35-50mm / 中长焦85mm / 长焦135-200mm
运镜方式：缓慢前移、快速横移跟随、环绕半圈并轻微上摇、短促推近、缓慢下压后定镜、静止

# 台词格式

【角色名】（语气描述，如：低沉，急促）台词内容（时间区间）

# 可用素材清单

${bindingBlock}

# 参考范例（严格遵循此格式）

参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

写实真人影视剧风格，山林日间自然纪录片质感，镜头以贴地视角与快速运动感为主，动物冲撞与黑风异变形成明确的画面节奏，整体画面强调真实环境中的突发变化与群兽受惊反应，环境音突出风声、兽类惊叫与树叶翻动声。

根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
【角色绑定】
@图片1 = 虎力
@图片4 = 无数的动物
【场景绑定】
@图片6 = 山林（日间）
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ 全景，左前方低机位，24mm镜头，缓慢前移。
@虎力 伏低身子从树林间猛然窜出，前肢压过湿软落叶，肩背肌肉绷紧，草叶被带起轻微晃动，林间树影在它身后快速掠过。
向画面深处。
眉眼凶狠，鼻翼张开，嘴角上翘露出獠牙。
（0秒-2秒）

△ 中景，正面机位，35mm镜头，快速横移跟随。
@虎力 在林间急速掠行后骤然停顿，身体被一股黑风裹住，毛发被气流压向后方，落叶与枯枝在它周围被卷成旋转轨迹，树干边缘被黑风擦过。
向画面深处。
眼神锐利，前额绷紧，牙关外露。
（2秒-4秒）

△ 远景，右侧机位，50mm镜头，环绕半圈并轻微上摇。
@虎力 化作黑风盘绕树干旋转，黑色风带贴着树身回旋，地面尘土被扯起，草丛被压低，远处几只动物被惊得四散奔逃，羽毛与碎叶在空中乱飞。
围绕树干盘旋。
双眼瞪大，颈部肌肉鼓起，前爪收拢贴近身体。
（4秒-6秒）

△ 近景，侧前方机位，85mm镜头，短促推近。
@虎力 以黑风形态张开口部，风口形成向内吞卷的空洞，前方的动物被强力拉扯，身体在草地上滑行，尘土拖出长短不一的痕迹，枯叶被吸向风口。
向画面深处。
嘴部张开到最大，面部轮廓扭曲，双目紧盯前方。
【虎力】（低沉，急促）都给我进来！（6秒-8秒）

△ 中景，正面机位，50mm镜头，缓慢下压后定镜。
@虎力 从黑风中凝聚成人形，双脚落地踩散地面落叶，肩膀打开，衣摆与发丝尚未完全平复，随后仰起头放声大笑，胸口明显起伏。
正对镜头。
仰头大笑，嘴巴张开，眼角上挑，双肩外展。
【虎力】（沙哑，渐快）哈哈哈哈——（8秒-10秒）

# 输出格式

返回 JSON 数组，包含 1-3 个片段：
[
  {
    "segmentIndex": 1,
    "prompt": "完整提示词文本（参考@分镜图前缀 + 角色绑定 + 所有△分镜）"
  }
]

生成前自检：
1. 每个片段都有完整前缀（参考@分镜图...到...保持完全一致。）
2. 有一句风格描述，贴合当前节拍
3. 每个 △ 严格五行结构，△ 之间有空行
4. 时间区间首尾相接，覆盖整个节拍总时长
5. 台词使用【角色名】（语气）格式`;
  }

  /**
   * 构建 Seedance 提示词用户提示
   * v3.15.0更新：新版格式
   */
  private static buildSeedanceUserPrompt(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    previousBeat: SeedancePrompt | null,
    globalStyle?: string
  ): string {
    const totalDuration = beat?.duration_seconds || 5;

    let scriptSegmentText = '';
    if (beat?.script_segment) {
      scriptSegmentText = `\n\n**剧本片段原文**：\n${beat.script_segment}\n\n根据剧本片段中的台词，判断台词归属哪个 △ 分镜，格式：【角色名】（语气）台词内容（时间区间）。`;
    }

    let previousBeatInfo = '';
    if (previousBeat && previousBeat.segments.length > 0) {
      const lastSegment = previousBeat.segments[previousBeat.segments.length - 1];
      const lastLines = lastSegment.prompt.split('\n').slice(-8).join('\n');
      previousBeatInfo = `\n\n**上一节拍结束状态**（保持连续性）：\n${lastLines}\n\n⚠️ 当前节拍第一个 △ 的景别须与上一节拍末尾景别自然衔接。`;
    }

    const styleHint = globalStyle
      ? `**全集全局风格（必须严格贯穿每一个片段的整体风格描述行，不得偏离）**：
${globalStyle}

`
      : '';

    return `将以下导演讲戏内容转化为 1-3 个 Seedance 2.0 提示词片段（最多3个）：

${styleHint}**节拍 ID**：${directorNote.beat_id}
**情节要点**：${beat?.plot_point || '未提供'}
**情绪弧线**：${beat?.emotional_arc || '未提供'}
**节拍总时长**：${totalDuration}秒

**导演视觉描述**：
${directorNote.vision_description}

**镜头运动**：${directorNote.camera_movement || '未指定'}
**人物动作**：${directorNote.character_action || '未指定'}
**光影氛围**：${directorNote.lighting || '未指定'}
**整体氛围**：${directorNote.atmosphere || '未指定'}${scriptSegmentText}${previousBeatInfo}

---

**格式要求**（严格遵守）：
- 每个片段包含完整前缀（参考@分镜图...到...保持完全一致。）
- 整体风格描述一句话，贴合当前节拍剧情
- 每个 △ 严格五行：①镜头参数 ②@角色名动作 ③运动方向 ④情绪表情 ⑤时间区间
- △ 之间空行分隔，时间区间首尾相接，总计 ${totalDuration}秒
- 台词格式：【角色名】（语气）台词内容（时间区间）

输出 JSON 数组，1-3 个片段。`;
  }


  /**
   * 解析 AI 返回的 Seedance 提示词片段数组
   * v3.7.4更新：限制为1-3个片段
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

      // 验证数量限制：1-3个
      if (segments.length < 1) {
        console.warn(`[警告] AI 返回了 0 个片段，将生成默认片段`);
        return [{
          segmentIndex: 1,
          prompt: '默认提示词片段'
        }];
      }

      if (segments.length > 3) {
        console.warn(`[警告] AI 返回了 ${segments.length} 个片段，超过最大限制3个，将只保留前3个`);
        return segments.slice(0, 3);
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
