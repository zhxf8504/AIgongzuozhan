/**
 * SeedancePromptService - Seedance 2.0 提示词生成服务
 * 负责生成符合 Seedance 2.0 规范的动态视频提示词
 * 包含 @引用语法 和 平台约束验证
 * v3.7.5更新：禁止自动添加运镜描述（除非场景转换或导演明确要求）
 * v3.7.6更新：分镜脚本风格输出格式（景别作为句首 + 时间区间标注）
 * v3.14.1更新：基于实际视频生成效果对比，调整提示词规则：
 *   - 5槽位→6槽位（新增时间标注）
 *   - 镜头运动必须包含明确机位方向（侧面/正面/俯视等）
 *   - 主体动作必须包含完整画面描述（姿态+环境+物理效果）
 *   - 情绪动作必须绑定可见面部表情或肢体语言
 *   - 一镜一动作放宽：视觉细节补充不算并列动作
 *   - 新增正反样例对比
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
  BeatBreakdown  // v3.7.2新增：导入 BeatBreakdown 类型
} from '../models/storyboard-types';
import { kegeaiService } from './kegeaiService';

const AI_SERVICE_AVAILABLE = true;

export class SeedancePromptService {
  /**
   * 生成 Seedance 2.0 提示词
   * v3.7.3更新：每个节拍生成 1-3 个提示词片段（最多不能超过3个）
   * v3.12.0更新：
   *   - 入参新增 globalStyle（阶段一产出的全集统一全局风格段）
   *   - 写库前显式 DELETE 旧记录，实现全量覆盖
   *   - 解析后跑 validateSegmentPrompt 二次校验，命中禁词重试最多 2 次，失败降级剥离
   */
  static async generatePrompts(
    projectId: number,
    episode: string,
    directorNotes: DirectorNote[],
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    scriptBreakdown: BeatBreakdown[],  // v3.7.2新增：节拍拆解数据（包含 scriptSegment）
    globalStyle?: string                // v3.12.0新增：全集统一全局风格段
  ): Promise<{
    prompts: SeedancePrompt[];
    assetMapping: Record<string, AssetReference>;
    review: any;
  }> {
    try {
      // 1. 建立素材对应表
      const assetMapping = this.buildAssetMapping(characters, scenes);

      // 2. 为每个节拍生成 1-3 个 Seedance 提示词片段
      const prompts: SeedancePrompt[] = [];

      for (let i = 0; i < directorNotes.length; i++) {
        const note = directorNotes[i];

        // v3.7.2：从 scriptBreakdown 中找到对应节拍的剧本片段
        const beat = scriptBreakdown.find(b => b.beat_id === note.beat_id);

        // v3.7.3：生成多个片段
        const segments = AI_SERVICE_AVAILABLE
          ? await this.generateBeatSegmentsAI(note, beat, assetMapping, i > 0 ? prompts[i - 1] : null, globalStyle)
          : this.generateBeatSegmentsMock(note, beat, assetMapping, globalStyle);

        // 构建节拍数据结构
        prompts.push({
          beatIndex: i + 1,  // 节拍序号从1开始
          segments
        });
      }

      // 3. v3.12.0：写库前显式删除旧记录，实现全量覆盖
      const deleted = await SeedancePromptModel.deleteByEpisode(projectId, episode);
      if (deleted > 0) {
        console.log(`[v3.12.0] 已删除旧 seedance_prompts 记录：projectId=${projectId}, episode=${episode}, rows=${deleted}`);
      }

      // 4. 保存到数据库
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
   * v3.12.0：
   *   - system prompt 切换为「三层结构 + 5 槽位 + 4 类禁词 + 一镜一动作」
   *   - user prompt 注入 globalStyle，剥离 lighting/color_tone
   *   - 命中禁词最多重试 2 次，仍失败则剥离禁词降级保留
   */
  private static async generateBeatSegmentsAI(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    assetMapping: Record<string, AssetReference>,
    previousBeat: SeedancePrompt | null,
    globalStyle?: string  // v3.12.0
  ): Promise<SeedancePromptSegment[]> {
    const systemPrompt = this.buildSeedanceSystemPrompt(assetMapping);
    const userPrompt = this.buildSeedanceUserPrompt(directorNote, beat, previousBeat, globalStyle);

    const MAX_RETRY = 2;
    let lastSegments: SeedancePromptSegment[] = [];

    for (let attempt = 0; attempt <= MAX_RETRY; attempt++) {
      const response = await kegeaiService.chat({
        model: 'gpt-5.2',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt + (attempt > 0
            ? `\n\n⚠️ 第 ${attempt} 次重试：上次输出命中禁词（${this.lastBannedHits.join('、')}）。请严格规避 4 类禁词，保证每个 △ 只有一个核心动作，同时确保：镜头运动包含明确机位方向、主体动作有完整画面描述、情绪绑定可见表情/肢体、每个 △ 末尾有时间标注。`
            : '') }
        ],
        temperature: 0.7
      });

      const segments = this.parseSeedanceSegments(response);
      lastSegments = segments;

      // 跑校验
      const allHits: string[] = [];
      for (const seg of segments) {
        const result = this.validateSegmentPrompt(seg.prompt);
        if (!result.valid) {
          allHits.push(...result.hits);
        }
      }

      if (allHits.length === 0) {
        if (attempt > 0) {
          console.log(`[v3.12.0 校验] beat ${directorNote.beat_id} 第 ${attempt} 次重试后通过`);
        }
        return segments;
      }

      this.lastBannedHits = Array.from(new Set(allHits));
      console.warn(
        `[v3.12.0 校验] beat ${directorNote.beat_id} 第 ${attempt}/${MAX_RETRY} 次输出命中禁词:`,
        this.lastBannedHits
      );

      if (attempt === MAX_RETRY) {
        // 降级：剥离禁词后保留
        console.warn(`[v3.12.0 校验] 已达最大重试次数 ${MAX_RETRY}，降级剥离禁词`);
        return segments.map(seg => ({
          segmentIndex: seg.segmentIndex,
          prompt: this.stripBannedWords(seg.prompt)
        }));
      }
    }

    // 理论上不可达
    return lastSegments;
  }

  /** v3.12.0：保存最后一次命中的禁词，供下一轮重试的提示词使用 */
  private static lastBannedHits: string[] = [];

  /**
   * v3.12.0：4 类禁词清单
   * A. 灯光文学 / B. 材质文学 / C. 影视修辞 / D. 模糊空间词
   */
  private static readonly BANNED_WORDS = {
    lighting: [
      '丁达尔', '可见光束', '浮尘', '悬浮微尘', '漂浮颗粒', '高光',
      '表带高光', '光束穿透空气', '玻璃反射', '玻璃拉丝反射',
      '伦勃朗侧光', '空气浮尘'
    ],
    material: [
      '纸纤维', '纸纤维压痕', '指腹纹理', '玻璃拉丝',
      '面料反光', '西装面料反光', '袖口干净利落'
    ],
    rhetoric: [
      '暗流涌动', '带刺感', '压迫式暖调', '冷峻氛围', '剑拔弩张'
    ],
    vagueSpace: [
      '向右移动', '向左移动', '转过去', '跑开', '走开'
    ]
  };

  /**
   * v3.12.0：一镜一动作 — 连接词触发并列动作判定
   * 需在单 △ 镜头主体动作描述中检测
   */
  private static readonly MULTI_ACTION_CONNECTORS = ['且', '同时', '又', '一边'];

  /**
   * v3.12.0：服务端二次校验 — 单个 segment.prompt 的禁词与并列动作检测
   */
  static validateSegmentPrompt(prompt: string): { valid: boolean; hits: string[] } {
    const hits: string[] = [];

    // 1. 禁词扫描
    const allBanned = [
      ...this.BANNED_WORDS.lighting,
      ...this.BANNED_WORDS.material,
      ...this.BANNED_WORDS.rhetoric,
      ...this.BANNED_WORDS.vagueSpace
    ];
    for (const w of allBanned) {
      if (prompt.includes(w)) {
        hits.push(w);
      }
    }

    // 2. 一镜一动作连接词扫描（仅在 △ 镜头层做检测）
    //    粗粒度：扫描整条 prompt 中的连接词命中
    //    "一边…一边…" 需要成对出现才算并列动作
    const triangleLines = prompt.split(/△/).slice(1);
    for (const line of triangleLines) {
      const segment = line.split(/\n/)[0]; // 取 △ 当行
      for (const conn of this.MULTI_ACTION_CONNECTORS) {
        if (conn === '一边') {
          // 必须出现 ≥2 次才算"一边…一边…"
          const matches = segment.match(/一边/g);
          if (matches && matches.length >= 2) {
            hits.push('一边…一边…');
          }
        } else if (segment.includes(conn)) {
          hits.push(`连接词:${conn}`);
        }
      }
    }

    // v3.13.0：第一层完整性检测
    const requiredHeaders = [
      '参考@分镜图生成完整视频',
      '根据以下分镜头脚本生成视频'
    ];
    for (const header of requiredHeaders) {
      if (!prompt.includes(header)) {
        hits.push(`缺失第一层固定段:${header}`);
      }
    }

    return {
      valid: hits.length === 0,
      hits: Array.from(new Set(hits))
    };
  }

  /**
   * v3.12.0：降级策略 — 直接从 prompt 中剥离禁词
   * 连接词不剥离（剥离后语义可能更糟），只在 console 留警告由人工复核
   */
  private static stripBannedWords(prompt: string): string {
    let result = prompt;
    const allBanned = [
      ...this.BANNED_WORDS.lighting,
      ...this.BANNED_WORDS.material,
      ...this.BANNED_WORDS.rhetoric,
      ...this.BANNED_WORDS.vagueSpace
    ];
    // 按长度倒序，避免短词先匹配毁了长词
    const sorted = [...allBanned].sort((a, b) => b.length - a.length);
    for (const w of sorted) {
      result = result.split(w).join('');
    }
    // 清理掉因剥离产生的多余标点、空白
    result = result.replace(/、+/g, '、').replace(/\s{2,}/g, ' ').trim();
    return result;
  }

  /**
   * 模拟生成单个节拍的多个提示词片段
   * v3.12.0：按三层结构 + 5 槽位重写
   */
  private static generateBeatSegmentsMock(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    assetMapping: Record<string, AssetReference>,
    globalStyle?: string
  ): SeedancePromptSegment[] {
    const characterEntries = Object.entries(assetMapping)
      .filter(([_, asset]) => asset.type === 'character');
    const sceneEntries = Object.entries(assetMapping)
      .filter(([_, asset]) => asset.type === 'scene');

    const charBindingLines = characterEntries
      .map(([ref, asset]) => `${ref} = ${asset.name}`)
      .join('\n');
    const sceneBindingLines = sceneEntries
      .map(([ref, asset]) => `${ref} = ${asset.name}`)
      .join('\n');

    // v3.13.0：第一层固定子段（与 buildSeedanceUserPrompt 保持一致）
    const DIRECTOR_INTENT = '参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。\n保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。';
    const GENERATION_DECLARATION = '根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：';

    const styleSection = (globalStyle && globalStyle.trim().length > 0)
      ? globalStyle.trim()
      : '写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光，整体色调克制。\n所有镜头保持统一色温与统一光影结构。';

    const globalSection = `${DIRECTOR_INTENT}\n\n${styleSection}\n\n${GENERATION_DECLARATION}`;

    const mainChar = characterEntries[0]?.[1].name || '主角';
    const action = directorNote.character_action || '保持当前姿态';
    const atmosphere = directorNote.atmosphere || '克制稳定';

    // v3.14.1：Mock 模式第二个 segment 示例对白
    const buildSegment = (segIdx: number, framing: string, lens: string, spaceLine: string, timeRange: string, dialogue?: string): SeedancePromptSegment => {
      const dialogueLine = dialogue ? `\n${dialogue}` : '';
      const text =
`${globalSection}
【角色绑定】
${charBindingLines || '（无角色素材）'}
【场景绑定】
${sceneBindingLines || '（无场景素材）'}
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ ${framing}，${lens}。
@${mainChar} ${action}。
${spaceLine}。
${atmosphere}。${dialogueLine}${timeRange}`;
      return { segmentIndex: segIdx, prompt: text };
    };

    return [
      buildSegment(1, '全景', '正面机位，24mm镜头，静止', '向画面深处', '（0秒-2秒）'),
      buildSegment(2, '中景', '侧面机位，50mm镜头，静止', '远离摄影机', '（2秒-4秒）', `【${mainChar}】（低沉，字字咬重）这件事… 必须今天了结。`),
      buildSegment(3, '近景', '正面机位，85mm镜头，静止', '正对镜头', '（4秒-5秒）')
    ];
  }

  /**
   * 构建 Seedance 提示词系统提示
   * v3.12.0：整段重写为「三层结构 + 5 槽位 + 4 类禁词 + 一镜一动作」
   */
  private static buildSeedanceSystemPrompt(
    assetMapping: Record<string, AssetReference>
  ): string {
    // 构建素材清单
    const assetList = Object.entries(assetMapping)
      .map(([ref, asset]) => {
        if (asset.type === 'scene') {
          return `  - ${ref}: 场景 - ${asset.name}`;
        }
        return `  - ${ref}: 人物 - ${asset.name}`;
      })
      .join('\n');

    return `你是一名专业的影视分镜师和导演助手，擅长将导演的视觉构想转化为符合 AI 视频模型（Seedance 2.0）解析逻辑的「动作驱动结构」分镜提示词。

# 核心任务

将每个节拍生成 1-3 个提示词片段（最少 1 个，最多 3 个）。每个片段是一个完整的视频生成单元，**必须严格分三层书写**。

---

# 三层结构（强约束，三层之间不得相互渗透）

## 【第一层】全局风格（每个 segment 严格按 3 个固定子段书写，缺一不可）

### 子段 1.1：导演意图声明（模板写死，不得改写）
固定文本（必须原样复制）：
\`\`\`
参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。
\`\`\`

### 子段 1.2：全集风格段（原样复制 user prompt 中的 globalStyle，不得改写）

### 子段 1.3：生成声明（模板写死，不得改写）
固定文本（必须原样复制）：
\`\`\`
根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
\`\`\`

**子段间分隔规则**：
- 1.1 与 1.2 之间空一行
- 1.2 与 1.3 之间空一行
- 1.3 与第二层【角色绑定】紧贴（无空行）

## 【第二层】角色/场景绑定（每个 segment 只写一次）
固定格式：
\`\`\`
【角色绑定】
@图片N = 角色名
【场景绑定】
@图片N = 场景名
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。
\`\`\`

## 【第三层】镜头层（每个 △ 包含 6 大核心槽位 + 可选对白槽位）

1. **景别**：全景 / 中景 / 近景 / 特写
2. **镜头运动**：机位方向 + 焦距 + 运镜方式（例："侧面机位，85mm镜头，静止"、"俯视镜头，35mm镜头，缓慢推进"、"侧面机位，摄像机跟随人物移动"）。**必须明确摄影机的物理位置**（侧面/正面/俯视/仰视/背后跟随等），不能只写"主观"，要让视频模型知道"摄影机在哪"。
3. **主体动作**：@角色 + 核心动作 + **可见的视觉细节**。不能只写两个字的抽象动作（如"下坠""伸手"），必须补充：姿态（仰面/侧身/弯腰）、背景环境（周围有什么）、物理效果（头发被风吹起、衣角飘动、水花溅起等）。视频模型需要的是完整的画面描述，不是简短的动作标签。
4. **空间方向**：向画面深处 / 远离摄影机 / 始终背对镜头 / 正对镜头 ...（必须是可见物理方向，不写"转过去/跑开"）
5. **情绪动作**：必须绑定到**可见的面部表情或肢体语言**（如"表情恐惧，嘴唇颤抖"、"眉头紧锁，双手攥拳"），不能只写抽象情绪词（如"克制稳定"），视频模型无法渲染看不见的情绪。
6. **时间标注**：每个 △ 末尾标注该镜头的时间区间（如"（0秒-2秒）""（2秒-4秒）"），用于控制视频节奏。一个 segment 内的所有 △ 时间区间必须连续且不重叠。
7. **对白（可选）**：当剧本片段包含台词时，必须将对白归入对应的 △ 镜头中。对白必须按以下公式进行语气标注：

   **对白语气公式 = 发声方式 + 节奏描述 + 音调变化 + 标点符号**

   ### 发声方式（决定"怎么说"）
   - **情绪标签**：在台词前用圆括号标注，如（颤抖）（沙哑）（温柔）（坚定）（气音）（低沉）（嘶吼）
   - **发声状态**：气息/共鸣描述，如（气音）（胸腔共鸣）（轻声呢喃）（咬牙切齿）

   ### 节奏描述（控制"快慢与停顿"）
   - **语速关键词**：（急促）（拖沓）（渐快）（渐慢）（字字咬重）
   - **停顿**：通过标点符号位置控制（见下方标点规则）

   ### 音调变化（塑造"高低起伏"）
   - **音高关键词**：（尾音上扬）（下沉）（拖长）（颤抖）
   - **情感符号**：～ 表示尾音上扬，—— 表示拉音

   ### 标点符号（细化停顿与语气）
   - \`…\` ：声断气连，表现犹豫/害怕。例："我… 我做不到。"
   - \`～\` ：尾音上扬，带疑问/撒娇。例："你喜欢吗～"
   - \`——\`：拉音，强调情绪延续。例："等等 ——"
   - \`！\` ：急促、强烈。例："快跑！"
   - \`？\` ：疑问、试探。例："是这样吗？"

   ### 对白书写格式
   \`\`\`
   【角色名】对着【目标角色】（发声方式+节奏）台词内容（含标点符号控制）
   \`\`\`
   **说明**：必须明确标注说话对象，格式为"【角色名】对着【目标角色】"。如果没有明确对话对象，使用"对着空气/众人/镜头"等描述。
   示例：
   - 恐惧场景：\`【Elle】对着【Jack】（颤抖气音）那… 那是什么声音？——\`
   - 愤怒场景：\`【沈惟舟】对着【林知夏】（咬牙切齿，字字咬重）你… 到底在隐瞒什么！\`
   - 温柔场景：\`【林知夏】对着【沈惟舟】（轻声呢喃，尾音上扬）你想不想知道～\`
   - 紧迫场景：\`【男主】对着【众人】（急促）快！来不及了 ——\`
   - 独白场景：\`【Elle】对着空气（颤抖气音）那… 那是什么声音？——\`

   ### 注意事项
   - 标点符号适度使用，不要过度堆砌
   - 发声方式必须与台词内容和当前情绪动作匹配
   - 没有对白的 △ 不需要写此槽位

镜头层书写规范：
- 每个 △ 独占一段，△ 与 △ 之间空行分隔
- 一个 segment 内可有 1~N 个 △，由节拍密度决定
- 禁止在镜头层重复写第一层的风格/光照/约束/音效
- **关键原则**：视频模型需要"画面级"描述，而非"填表级"标签。每个槽位都要写出摄影机能拍到的具体画面

---

# 4 类禁词（绝对不得出现）

A. **灯光文学**：丁达尔、可见光束、浮尘、悬浮微尘、漂浮颗粒、高光、表带高光、光束穿透空气、玻璃反射、玻璃拉丝反射、伦勃朗侧光、空气浮尘
B. **材质文学**：纸纤维、纸纤维压痕、指腹纹理、玻璃拉丝、面料反光、西装面料反光、袖口干净利落
C. **影视修辞**：暗流涌动、带刺感、压迫式暖调、冷峻氛围、剑拔弩张
D. **模糊空间词**：向右移动、向左移动、转过去、跑开、走开
E. **第一层连续性词收编**（镜头层禁止重复书写）：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率

---

# 一镜一动作（硬约束）

单 △ 镜头只允许**一个核心动作**，**禁止**出现以下并列连接词：
- 且
- 同时
- 又
- 一边…一边…

如需表达多个**不同动作**，必须拆成多个 △。

**但是**：对同一个核心动作的视觉细节补充**不算并列动作**。例如：
- ✅ "@Elle 从楼顶边缘仰面飞速下坠。头发和衣服受重力作用被风吹起来。" — 核心动作是"下坠"，后面是物理效果描述
- ❌ "@Elle 从楼顶跳下且转身挥手。" — 两个不同动作"跳下"和"转身挥手"

---

# 编写法则

## 法则一：词汇脱敏与动作几何化
- 严禁使用职业词汇或影视 IP 名称，转化为具体服饰/质感/面貌
- 动作只写"姿势"不写"行为"

## 法则二：空间实体化锚定
- 永远不要用"背对镜头""侧身站立""回头"等模糊空间词
- 必须罗列摄像机在当前角度能拍到的具体零件/方向

---

# 可用素材清单

${assetList || '（暂无素材）'}

# @ 引用语法

- 人物：在【角色绑定】中绑定后，正文中用 @角色名 引用
- 场景：在【场景绑定】中绑定后，正文中用 @图片N 引用

---

# 输出格式

每个节拍返回一个 JSON 数组，包含 1-3 个 segment：
\`\`\`json
[
  {
    "segmentIndex": 1,
    "prompt": "[第一层 globalStyle 原样复制]\\n\\n【角色绑定】\\n@图片1 = 角色名\\n【场景绑定】\\n@图片N = 场景名\\n所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。\\n\\n△ [景别]，[机位方向]，[焦距+运镜]。\\n@角色 [核心动作+姿态+环境+物理效果]。\\n[空间方向]。\\n[可见的面部表情/肢体语言]。\\n【角色名】对着【目标角色】（发声方式+节奏）台词内容。（Xs-Ys）"
  }
]
\`\`\`

> 注意：对白行（【角色名】对着【目标角色】...）仅在该 △ 有台词时才写，无台词的 △ 不写对白行。时间标注始终放在每个 △ 的最后。**必须明确标注对话对象**。

---

# 标准样例（必须参照此结构，禁止偏离）

\`\`\`
参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

写实真人影视剧风格。现代现实主义电影镜头语言。
暖白自然光 + 柔和室内补光。整体色调克制压抑。
所有镜头保持统一色温与统一光影结构。
环境音以室内空调低频与远处隐约水声为底。

根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
【角色绑定】
@图片1 = 沈惟舟
@图片2 = 林知夏
【场景绑定】
@图片3 = 私人会所雪茄房
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ 中景，正面机位，85mm镜头，静止。
@沈惟舟 坐在深色真皮沙发中，右手端起白瓷茶杯抿了一口，左手自然搭在扶手上。背景是雪茄房的深色木质书架和暖黄壁灯。
向画面深处。
眉头微蹙，嘴角紧抿。
【沈惟舟】对着【林知夏】（低沉，字字咬重）这件事… 必须今天了结。（0秒-3秒）

△ 近景，侧面机位偏右45度，50mm镜头，静止。
@林知夏 站在沙发侧后方，微低下颌，目光落在手中的文件夹上。黑色西装外套肩线笔挺，短发整齐贴耳。
始终背对镜头。
嘴唇轻抿，表情平静但下颌微收。
【林知夏】对着【沈惟舟】（轻声呢喃，尾音上扬）你确定… 要这样做吗～（3秒-5秒）
\`\`\`

## 错误样例（禁止出现这种过于简短的描写）

\`\`\`
❌ 以下是反面教材——视频模型无法生成正确画面：

△ 全景，18mm镜头，主观自由落体高速下坠。
@Elle 下坠。        ← 错误：只有两个字，没有姿态、环境、物理效果
远离摄影机。
恐惧绝望。          ← 错误：没有绑定到可见的面部/肢体表现
                    ← 错误：没有时间标注
                    ← 错误：镜头运动没有说明摄影机在哪

✅ 正确写法应该是：

△ 全景，侧面机位，18mm镜头，摄像机跟随自由落体高速下坠。
@Elle 从楼顶边缘仰面飞速下坠。背景是周围的高楼大厦和地面的车流，头发和衣服受重力作用被风吹起来。
恐惧绝望，双眼圆睁，嘴巴张开。（0秒-2秒）
\`\`\`

---

# 输出前自检清单（任意一项不通过必须重写）

1. ✅ 每个 segment 都严格分三层（全局风格 / 绑定 / 镜头层）
2. ✅ 每个 △ 包含 6 大核心槽位（景别/镜头运动/主体动作/空间方向/情绪动作/时间标注）+ 可选对白槽位
3. ✅ 镜头运动必须包含明确的机位方向（侧面/正面/俯视/仰视/背后跟随等）
4. ✅ 主体动作不能只写两三个字，必须有姿态、环境或物理效果描述
5. ✅ 情绪动作必须绑定到可见的面部表情或肢体语言
6. ✅ 每个 △ 末尾有时间标注，且时间区间连续不重叠
7. ✅ 无 4 类禁词
8. ✅ 每个 △ 只有一个核心动作，无并列连接词（视觉细节补充不算并列）
9. ✅ 人物用 @角色名，场景用 @图片N
10. ✅ 第一层 globalStyle 与 user prompt 提供的版本字符一致，未被改写
11. ✅ 第一层包含完整 3 子段（导演意图声明 / 全集风格段 / 生成声明），且分隔规则正确
12. ✅ 镜头层未重复书写连续性词（动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率）
13. ✅ 含对白的 △：对白格式为【角色名】对着【目标角色】（发声方式+节奏）台词内容，**必须明确标注对话对象**，语气标注与情绪动作匹配，标点符号用于控制停顿和语气（…犹豫 / ～上扬 / ——拉音 / ！急促 / ？试探）

现在请将导演的讲戏内容转化为 1-3 个 Seedance 2.0 提示词片段（严格限制最多 3 个，输出 JSON 数组）。`;
  }

  /**
   * 构建 Seedance 提示词用户提示
   * v3.12.0：
   *   - 新增 globalStyle 注入（第一层原样使用）
   *   - 剥离 lighting / color_tone 注入（避免污染镜头层）
   *   - 保留：vision_description、camera_movement、character_action、atmosphere（仅取动作情绪）、script_segment、previousBeat
   *   - 强化"空间方向连续性"提示，替代旧版"景别衔接"单一逻辑
   */
  private static buildSeedanceUserPrompt(
    directorNote: DirectorNote,
    beat: BeatBreakdown | undefined,
    previousBeat: SeedancePrompt | null,
    globalStyle?: string
  ): string {
    // v3.13.0：第一层固定子段
    const DIRECTOR_INTENT = '参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。\n保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。';
    const GENERATION_DECLARATION = '根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：';

    const styleSection = (globalStyle && globalStyle.trim().length > 0)
      ? globalStyle.trim()
      : '【⚠️ 阶段一未产出 global_style，请基于导演讲戏自行总结 1 段全集统一风格段并固定使用】';

    // v3.13.0：第一层 = 子段 1.1 + 空行 + 子段 1.2 + 空行 + 子段 1.3
    const globalSection = `${DIRECTOR_INTENT}\n\n${styleSection}\n\n${GENERATION_DECLARATION}`;

    let scriptSegmentText = '';
    if (beat?.script_segment) {
      scriptSegmentText = `\n\n**剧本片段原文**：\n${beat.script_segment}\n\n⚠️ 如有对白，请将其归入合适的 △ 镜头中，并按对白语气公式标注：【角色名】对着【目标角色】（发声方式+节奏）台词内容。\n对白语气公式 = 【角色名】对着【目标角色】+（发声方式+节奏描述+音调变化）+ 台词内容 + 标点符号控制（…犹豫 / ～上扬 / ——拉音 / ！急促 / ？试探）。\n发声方式必须与角色当前情绪和场景气氛匹配。\n必须明确标注谁对谁说话，不可省略对话对象。`;
    }

    let previousBeatInfo = '';
    if (previousBeat && previousBeat.segments.length > 0) {
      const lastSegment = previousBeat.segments[previousBeat.segments.length - 1];
      previousBeatInfo = `\n\n**上一节拍的最后一个 segment**：\n${lastSegment.prompt}\n\n⚠️ 本节拍的第一个 segment 在「空间方向」与「情绪动作」上必须与上文连续，不得突然反向。`;
    }

    // v3.12.0：仅保留 atmosphere 的"动作情绪"部分提示，剥离 lighting / color_tone
    return `请将以下导演讲戏内容转化为 1-3 个 Seedance 2.0 提示词片段（严格限制最多 3 个，输出 JSON 数组）。

---

## 第一层：globalStyle（每个 segment 第一行原样复制，禁止改写）

${globalSection}

---

## 节拍信息

- 剧情点 ID：${directorNote.beat_id}
- 情节要点：${beat?.plot_point || '未提供'}
- 情绪弧线：${beat?.emotional_arc || '未提供'}

## 导演视觉描述（参考用，不要原样塞进镜头层）

${directorNote.vision_description}

## 镜头运动（用于第三层「镜头运动」槽位，必须包含机位方向）
${directorNote.camera_movement || '静止'}

## 人物动作（用于第三层「主体动作」槽位，请写出完整画面：姿态+环境+物理效果，禁止只写两三个字）
${directorNote.character_action || '保持当前姿态'}

## 情绪动作（用于第三层「情绪动作」槽位，必须绑定到可见的面部表情或肢体语言）
${directorNote.atmosphere || '克制稳定'}${scriptSegmentText}${previousBeatInfo}

---

## 严格输出规则

1. 严格分三层（全局风格 / 角色场景绑定 / 镜头层）
2. 每个 △ 包含 6 大核心槽位（景别 / 镜头运动 / 主体动作 / 空间方向 / 情绪动作 / 时间标注）+ 可选对白槽位
3. 镜头运动必须包含明确的机位方向（侧面机位/正面机位/俯视镜头/仰视镜头/背后跟随等），不能只写"主观"
4. 主体动作必须写出完整的画面描述（姿态 + 环境 + 物理效果），禁止只写两三个字的抽象动作
5. 情绪动作必须绑定到可见的面部表情或肢体语言（如"表情恐惧，嘴唇颤抖"），禁止只写抽象情绪词
6. 每个 △ 末尾标注时间区间（如"（0秒-2秒）"），区间连续不重叠
7. 禁止 4 类禁词（灯光文学 / 材质文学 / 影视修辞 / 模糊空间词）
8. 一镜一动作：每个 △ 只有一个核心动作，禁止使用「且 / 同时 / 又 / 一边…一边…」（对核心动作的视觉细节补充不算并列）
9. 含对白的 △ 必须按语气公式标注：【角色名】对着【目标角色】（发声方式+节奏）台词内容，用标点符号控制停顿和语气（…犹豫 / ～上扬 / ——拉音 / ！急促 / ？试探），对白行放在情绪动作之后、时间标注之前。**必须明确标注对话对象**。
10. 第一层 globalStyle 必须与上文提供的版本字符一致
11. 输出为 JSON 数组，每个元素 \`{ segmentIndex, prompt }\`
12. 第一层必须包含完整 3 子段（导演意图声明 / 全集风格段 / 生成声明），按分隔规则书写
13. 子段 1.1 与 1.3 必须原样复制（模板写死，禁止改写一字）
14. 镜头层禁止重复书写第一层的连续性词（动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率）

请直接输出 JSON 数组，不要包含任何额外文字、Markdown 标记或思考过程。`;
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
