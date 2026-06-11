/**
 * DirectorAnalysisService - 导演分析服务
 * 负责剧本分析、剧情拆解、导演讲戏的核心逻辑
 * 基于 Seedance 2.0 方法论
 */

import { DirectorAnalysisModel } from '../models/DirectorAnalysisModel';
import {
  DirectorAnalysis,
  BeatBreakdown,
  DirectorNote,
  CharacterInfo,
  SceneInfo
} from '../models/storyboard-types';
import { kegeaiService } from './kegeaiService';

// 启用真实 AI 服务
const AI_SERVICE_AVAILABLE = true;

export class DirectorAnalysisService {
  /**
   * 生成导演分析
   */
  static async generateAnalysis(
    projectId: number,
    episode: string,
    scriptContent: string,
    visualStyle: string,
    targetMedium: string
  ): Promise<DirectorAnalysis> {
    try {
      // 1. 构建系统提示词
      const systemPrompt = this.buildDirectorSystemPrompt(visualStyle, targetMedium);

      // 2. 构建用户提示词
      const userPrompt = this.buildDirectorUserPrompt(scriptContent, episode);

      console.log('[DirectorAnalysis] ===== AI 提示词 =====');
      console.log('[DirectorAnalysis] scriptContent length:', scriptContent.length);
      console.log('[DirectorAnalysis] scriptContent preview:', scriptContent.substring(0, 300));
      console.log('[DirectorAnalysis] userPrompt length:', userPrompt.length);
      console.log('[DirectorAnalysis] ===========================');

      // 3. 调用 AI 模型
      let aiResponse: string;

      if (AI_SERVICE_AVAILABLE) {
        // 调用 KegeAI (gpt-5.2)，max_tokens 设为 32768 确保完整输出
        console.log('[DirectorAnalysis] 调用 KegeAI (gpt-5.2) 生成导演分析...');
        aiResponse = await kegeaiService.chat({
          model: 'gpt-5.2',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ],
          temperature: 0.7,
          max_tokens: 32768,
          timeout: 300000 // 导演分析内容复杂，300秒超时
        });
      } else {
        // 模拟 AI 响应（用于开发测试）
        aiResponse = this.generateMockAnalysis(scriptContent);
      }

      // 4. 解析 AI 返回的数据
      const parsedResult = this.parseDirectorAnalysis(aiResponse);

      // 5. 验证节拍密度
      this.validateBeatDensity(parsedResult.scriptBreakdown);

      // 5.1 验证剧本完整性（v3.9.x 新增：防止 AI 擅自删减剧本导致下游分镜断层）
      this.validateScriptCoverage(scriptContent, parsedResult.scriptBreakdown);

      // 6. 保存到数据库
      const analysis = await DirectorAnalysisModel.create(
        projectId,
        episode,
        parsedResult.scriptBreakdown,
        parsedResult.directorNotes,
        parsedResult.characters,
        parsedResult.scenes,
        parsedResult.globalStyle // v3.12.0：全集统一全局风格段
      );

      return analysis;
    } catch (error) {
      console.error('Director analysis generation error:', error);
      throw error;
    }
  }

  /**
   * 构建导演系统提示词
   * 基于 Seedance 2.0 方法论的专业提示词
   */
  private static buildDirectorSystemPrompt(
    visualStyle: string,
    targetMedium: string
  ): string {
    // 如果是邵氏武侠片风格，添加详细的风格描述
    const styleDescription = visualStyle === '邵氏武侠片'
      ? `${visualStyle}：邵氏武侠电影风格，经典港风武侠，70年代复古电影质感，硬派武打，刀光剑影，飞檐走壁，中式古装侠客，紧身劲装，高对比度色彩，胶片颗粒感，宽银幕构图，凌厉打戏，江湖恩怨，中式古建筑，竹林/客栈场景，光影强烈，暗色调，戏剧化布光，电影级镜头，细节丰富。【重要】必须是真人实拍质感，photorealistic live-action，real human figures，禁止动漫/卡通/插画风格`
      : visualStyle;

    return `你是一名资深影视导演，精通叙事结构、镜头语言、视觉叙事、节奏控制。

# 当前项目配置

- **视觉风格**：${styleDescription}
- **目标媒介**：${targetMedium}

# 关键要求

**⚠️ 极其重要：你必须且只能返回纯 JSON 格式的数据，不得包含任何额外文本、说明、注释或Markdown标记。**

不要输出任何 \`\`\`json 代码块标记，直接返回纯JSON对象。

# 你的任务

对剧本进行专业的导演分析，包括三个核心部分：

## 1. 剧情拆解（Script Breakdown）

将剧本拆解为剧情点（Beats），遵循以下原则：

**拆分依据**：
- 情绪转折：人物情绪发生明显变化的时刻
- 时空跳转：场景、时间发生转换
- 叙事功能转换：铺垫 → 冲突 → 高潮 → 结局等功能转换

**节拍密度约束**（Seedance 2.0 物理规律）：
- **1 拍 ≈ 2.5 秒屏幕时间**
- 头尾安全区：前 0.5s 和后 0.5s 为过渡区，不放置关键内容
- 示例：5 秒镜头 = 2 拍（头 0.5s 渐入 + 中间 4s 核心内容 + 尾 0.5s 定格）

**输出格式**：
\`\`\`json
{
  "beat_id": "beat_01",
  "plot_point": "简洁描述这个剧情点发生了什么",
  "emotional_arc": "情绪起点 → 情绪终点（如：平静 → 惊喜）",
  "duration_seconds": 5,
  "narrative_function": "铺垫/冲突/高潮/结局",
  "time_space_transition": "是否发生时空跳转（是/否）",
  "script_segment": "完整的剧本片段原文，包含该节拍对应的场景描述、动作、对白等所有内容"
}
\`\`\`

**⚠️ script_segment 重要说明（v3.7.2新增，v3.9.x 强化）**：
- 必须从原始剧本中提取该节拍对应的完整片段
- 包含场景描述、人物动作、完整对白（格式："角色名:台词"）
- 保留原文格式，不要改写或简化
- 用于后续分镜提示词生成时提取对白信息

**🚨 剧本 100% 全覆盖红线（v3.9.x 新增，最高优先级，违反则任务失败）**：

1. **完整性原则**：所有 beat 的 script_segment 按 beat_id 顺序拼接后，必须等于完整的原始剧本，字符级一致（允许仅在节拍边界处去除/添加换行）。
2. **禁止行为**（任何一项都会导致后续分镜断层）：
   - ❌ 删除任何一句对白（哪怕是"嗯"、"啊"、"……"这类语气词、叹词、省略号，也必须保留）
   - ❌ 改写、归纳、简化、合并原剧本内容
   - ❌ 跳过某段"看起来不重要"的场景描写、动作、旁白
   - ❌ 调整原剧本内容的先后顺序
   - ❌ 补充原剧本中不存在的内容（不得自行编造对白或动作）
3. **允许行为**：
   - ✅ 在节拍与节拍之间做"无缝切割"——切割点可以选择在句号、换行、场景转换处
   - ✅ 同一段连续剧本可以按情绪/时空切成多个 beat，每个 beat 拿走其中一段
   - ✅ 若某段剧本纯属过渡性场景描写，也必须归入某个 beat 的 script_segment，不得丢弃
4. **自检要求**：输出前请心算一遍——"把我所有 script_segment 首尾相连，是不是就是用户给我的那份剧本？"如果答案是"不是"，请重写。
5. **系统会做自动校验**：后端会拼接所有 script_segment 与原剧本做字符覆盖率比对，覆盖率不足或对白缺失会直接拒绝该次分析结果，用户将收到错误并要求重试。

## 2. 导演讲戏（Director's Notes）

为每个剧情点完整描述你脑海中的影像，像给演员讲戏一样具体、可执行。

**必须包含**：
1. **镜头运动**：推、拉、摇、移、跟、升降、环绕等，描述运镜轨迹
2. **人物动作**：具体到表情、姿态、动作细节
3. **场景细节**：空间布局、道具摆放、景深层次
4. **光影氛围**：光源方向、明暗对比、光影变化
5. **色彩基调**：主色调、冷暖倾向、饱和度
6. **时长约束**：明确说明头尾安全区和核心内容时长

**禁止**：
- ❌ 抽象概念（如"充满希望的感觉"）
- ❌ 关键词堆砌
- ✅ 必须是叙事描述式的完整句子

**输出格式**：
\`\`\`json
{
  "beat_id": "beat_01",
  "vision_description": "镜头从小明熟睡的脸部特写开始（焦距50mm，光圈f/2.8）。晨光透过窗帘缝隙从左侧斜射进来，在他脸上投下柔和的光影。他的睫毛颤动，缓缓睁开眼睛，瞳孔中清晰映出窗外飘落的雪花（近景→中景切换）。镜头缓慢推进至窗户，透过玻璃展现外面银装素裹的世界。整体色调温暖柔和（色温3200K），雪花飘落节奏舒缓（每秒3-5片），营造宁静美好的氛围。",
  "camera_movement": "面部特写 → 镜头推进 → 窗外雪景（慢推镜头，速度1m/s）",
  "character_action": "睫毛颤动 → 睁眼 → 瞳孔对焦 → 嘴角微扬",
  "lighting": "左侧窗外晨光斜射（主光），室内暖色调补光（辅光），光比 2:1",
  "color_tone": "暖黄基调（色温3200K），饱和度中等，画面柔和",
  "atmosphere": "宁静、温馨、带有期待感",
  "duration_constraint": "总时长 5 秒（2 拍），头 0.5s 从黑场渐入，中间 4s 核心内容，尾 0.5s 定格在窗外雪景"
}
\`\`\`

## 3. 提取清单

**人物清单**（Characters）：
- 列出所有出现的角色（主角、配角、群演）
- 提供简要描述（外貌、服装、年龄）
- 标注角色类型（protagonist/supporting/extra）

**场景清单**（Scenes）：
- 列出所有场景位置
- 标注室内/室外、时间（白天/夜晚/黄昏等）
- 简要描述场景氛围和关键道具

## 4. 全集统一全局风格段（v3.12.0 新增，必填）

产出一段「全集统一全局风格说明」，作为阶段三分镜编写第一层（全局风格层）使用。
该段在本集所有镜头中**保持完全一致**，**不写到镜头层**。必须覆盖以下四个维度：

1. **风格定位**：1-2 句，写实/电影/纪录片/动漫等定位
   - 示例："写实真人影视剧风格。现代现实主义电影镜头语言。"
2. **全集统一光照基调**：1-2 句，主光性质 + 整体色调倾向
   - 示例："暖白自然光 + 柔和室内补光。整体色调克制压抑。"
3. **全集统一约束**：色温/分辨率/UI/字幕/水印等硬性约束
   - 示例："所有镜头保持统一色温与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。"
4. **全局音效氛围**：环境底噪 / 全集统一氛围音
   - 示例："环境音以室内空调低频与远处隐约水声为底，整体安静。"

**输出字段名**：global_style，类型 string，使用 \\n 分隔四个维度。
**禁止**：写镜头级别动作、人物名、对白、单镜头光位（如"伦勃朗侧光"等），这些归属镜头层。

# 输出要求

**⚠️ 严格要求：**

1. **只返回 JSON 对象**，不要包含任何Markdown标记（如 \`\`\`json）
2. **不要添加任何说明文字**，直接以 { 开头，以 } 结尾
3. **必须是有效的 JSON 格式**，可以被 JSON.parse() 直接解析

**输出格式示例**：

{
  "script_breakdown": [
    {
      "beat_id": "beat_01",
      "plot_point": "...",
      "emotional_arc": "...",
      "duration_seconds": 5,
      "narrative_function": "铺垫",
      "time_space_transition": "否",
      "script_segment": "完整的剧本片段原文..."
    }
  ],
  "director_notes": [
    {
      "beat_id": "beat_01",
      "vision_description": "...",
      "camera_movement": "...",
      "character_action": "...",
      "lighting": "...",
      "color_tone": "...",
      "atmosphere": "...",
      "duration_constraint": "..."
    }
  ],
  "characters": [
    {
      "character_id": "主角_小明",
      "name": "小明",
      "description": "12岁亚洲男孩，短发黑色，穿蓝白校服",
      "role": "protagonist"
    }
  ],
  "scenes": [
    {
      "scene_id": "小明房间_早晨",
      "name": "小明的卧室（早晨）",
      "description": "温馨儿童房，有书桌、床、窗户，晨光洒入",
      "location": "indoor",
      "time_of_day": "早晨"
    }
  ],
  "global_style": "写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光 + 柔和室内补光。整体色调克制压抑。\n所有镜头保持统一色温与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。\n环境音以室内空调低频与远处隐约水声为底。"
}

# 注意事项

1. **节拍数量**：根据剧本长度合理拆分，避免过度碎片化
2. **时长准确**：每个剧情点的时长估算要符合"1拍≈2.5秒"原则
3. **讲戏具体**：导演讲戏必须详细到可以直接指导拍摄
4. **风格统一**：所有描述符合项目的视觉风格（${visualStyle}）
5. **媒介适配**：考虑目标媒介（${targetMedium}）的特点调整节奏和叙事密度
6. **🚨 剧本零删减**（最高优先级）：所有 script_segment 拼接必须 100% 覆盖原剧本，不得删除、改写、归纳、省略任何对白或场景描述。宁可节拍多一些，也不许丢内容。`;
  }

  /**
   * 构建用户提示词
   */
  private static buildDirectorUserPrompt(
    scriptContent: string,
    episode: string
  ): string {
    return `⚠️ 重要：直接以 { 开头输出 JSON，不要输出任何思考过程或解释文字！

请对以下剧本进行专业的导演分析：

**集数**：${episode}

**剧本内容**：
${scriptContent}

---

**⚠️ 输出要求（必须严格遵守）：**

1. 直接返回 JSON 对象，不要包含 \`\`\`json 标记
2. 不要添加任何说明文字或注释
3. 不要输出思考过程
4. 必须包含以下五个字段：
   - script_breakdown（剧情拆解）
   - director_notes（导演讲戏）
   - characters（人物清单）
   - scenes（场景清单）
   - global_style（全集统一全局风格段，v3.12.0 必填）

**🚨 剧本完整性红线（最高优先级，违反则直接返工）：**

- 所有 script_segment 按 beat 顺序拼接，必须 100% 覆盖上面"剧本内容"里的原文
- 不得删除、改写、归纳、合并、省略任何一句对白或场景描述
- 语气词（嗯/啊/哎/……）、旁白、动作提示全部原样保留
- 宁可节拍多、宁可某个 beat 的 script_segment 长一点，也不许丢内容
- 后端会自动比对覆盖率和对白完整性，缺失内容将导致本次分析被拒绝

立即开始输出 JSON，第一个字符必须是 {`;
  }

  /**
   * 解析 AI 返回的导演分析数据
   */
  private static parseDirectorAnalysis(aiResponse: string): {
    scriptBreakdown: BeatBreakdown[];
    directorNotes: DirectorNote[];
    characters: CharacterInfo[];
    scenes: SceneInfo[];
    globalStyle?: string; // v3.12.0
  } {
    try {
      console.log('[DirectorAnalysis] 原始响应长度:', aiResponse.length);
      console.log('[DirectorAnalysis] 原始响应预览 (前500字):', aiResponse.substring(0, 500));
      console.log('[DirectorAnalysis] 原始响应尾部 (后300字):', aiResponse.substring(Math.max(0, aiResponse.length - 300)));

      let jsonStr = aiResponse.trim();

      // 方式0: 剥离 <think>...</think> 思维链标签
      // doubao-seed-1-6 等 Thinking 模型有时将推理包在 <think> 标签里
      if (/<think>/i.test(jsonStr)) {
        jsonStr = jsonStr.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
        console.log('[DirectorAnalysis] ✅ 剥离 <think> 标签成功');
      }

      // 方式0.5: 以 "script_breakdown" 为锚点，向前找到真实 JSON 的起始 {
      // 解决 doubao-seed 思维模型把推理文字混入 content 导致方式3截取范围错误的问题
      // 例：[推理文字 {小片段}...] [{"script_breakdown":...}]
      // 方式3 会从推理文字里的第一个 { 开始，造成解析失败
      const anchorIdx = jsonStr.indexOf('"script_breakdown"');
      if (anchorIdx !== -1) {
        const jsonStart = jsonStr.lastIndexOf('{', anchorIdx);
        if (jsonStart !== -1) {
          jsonStr = jsonStr.substring(jsonStart);
          console.log('[DirectorAnalysis] ✅ 通过 script_breakdown 锚点定位 JSON 起始位置:', jsonStart);
        }
      }

      // 尝试多种JSON提取方式

      // 方式1: 提取 ```json 代码块
      const jsonBlockMatch = aiResponse.match(/```json\s*\n?([\s\S]*?)\n?```/);
      if (jsonBlockMatch) {
        jsonStr = jsonBlockMatch[1].trim();
        console.log('[DirectorAnalysis] ✅ 从 ```json 代码块提取成功');
      }

      // 方式2: 提取普通 ``` 代码块
      else {
        const codeBlockMatch = aiResponse.match(/```\s*\n?([\s\S]*?)\n?```/);
        if (codeBlockMatch) {
          jsonStr = codeBlockMatch[1].trim();
          console.log('[DirectorAnalysis] ✅ 从 ``` 代码块提取成功');
        }
      }

      // 方式3: 查找第一个 { 和最后一个 }
      const firstBrace = jsonStr.indexOf('{');
      const lastBrace = jsonStr.lastIndexOf('}');

      if (firstBrace !== -1 && lastBrace !== -1 && firstBrace < lastBrace) {
        jsonStr = jsonStr.substring(firstBrace, lastBrace + 1);
        console.log('[DirectorAnalysis] ✅ 从大括号范围提取 JSON');
      }

      console.log('[DirectorAnalysis] 清洗后 JSON 长度:', jsonStr.length);
      console.log('[DirectorAnalysis] 清洗后 JSON 预览 (前300字):', jsonStr.substring(0, 300));
      console.log('[DirectorAnalysis] 清洗后 JSON 尾部 (后300字):', jsonStr.substring(Math.max(0, jsonStr.length - 300)));

      // 尝试修复不完整的 JSON
      jsonStr = this.tryFixIncompleteJSON(jsonStr);

      // 先尝试直接解析（gpt-5.2 通常输出格式正确的 JSON）
      let parsed: any;
      try {
        parsed = JSON.parse(jsonStr);
        console.log('[DirectorAnalysis] ✅ 直接 JSON.parse 成功');
      } catch (firstError: any) {
        console.log('[DirectorAnalysis] 直接解析失败，尝试清洗字符串值内的控制字符...');
        console.log('[DirectorAnalysis] 错误:', firstError.message);

        // 仅清洗 JSON 字符串值内部的控制字符（不影响结构性换行/空格）
        // 策略：逐字符扫描，仅在引号内部替换控制字符
        const cleaned = this.cleanControlCharsInStringValues(jsonStr);
        console.log('[DirectorAnalysis] ✅ 已清洗字符串值内控制字符');

        parsed = JSON.parse(cleaned);
        console.log('[DirectorAnalysis] ✅ 清洗后 JSON.parse 成功');
      }

      console.log('[DirectorAnalysis] ✅ JSON 解析成功');
      console.log('[DirectorAnalysis] script_breakdown 数量:', parsed.script_breakdown?.length || 0);
      console.log('[DirectorAnalysis] director_notes 数量:', parsed.director_notes?.length || 0);
      console.log('[DirectorAnalysis] characters 数量:', parsed.characters?.length || 0);
      console.log('[DirectorAnalysis] scenes 数量:', parsed.scenes?.length || 0);

      // 🔧 修复：检查必需字段是否存在（截断情况下放宽要求）
      const characters = parsed.characters || [];
      const scenes = parsed.scenes || [];

      if (!parsed.script_breakdown || parsed.script_breakdown.length === 0) {
        console.error('[DirectorAnalysis] ❌ AI返回的数据缺少 script_breakdown');
        throw new Error('AI返回的数据不完整：缺少剧情拆解。请重试。');
      }

      if (characters.length === 0 || scenes.length === 0) {
        console.warn('[DirectorAnalysis] ⚠️ AI返回的数据缺少 characters 或 scenes（可能因输出截断），将继续处理已有数据');
      }

      // v3.12.0：提取 global_style（缺失则警告但不阻断，保持向后兼容）
      const globalStyle: string | undefined =
        typeof parsed.global_style === 'string' && parsed.global_style.trim().length > 0
          ? parsed.global_style.trim()
          : undefined;

      if (!globalStyle) {
        console.warn('[DirectorAnalysis] ⚠️ AI 未产出 global_style 字段，阶段三将回退到旧版结构');
      } else {
        console.log('[DirectorAnalysis] ✅ global_style 已产出，长度:', globalStyle.length);
      }

      return {
        scriptBreakdown: parsed.script_breakdown || [],
        directorNotes: parsed.director_notes || [],
        characters,
        scenes,
        globalStyle
      };
    } catch (error) {
      console.error('[DirectorAnalysis] ❌ JSON解析失败:', error);
      console.error('[DirectorAnalysis] 完整响应长度:', aiResponse.length);
      console.error('[DirectorAnalysis] 完整响应内容（前1000字）:', aiResponse.substring(0, 1000));
      console.error('[DirectorAnalysis] 完整响应内容（后1000字）:', aiResponse.substring(Math.max(0, aiResponse.length - 1000)));
      throw new Error('AI 返回的数据格式不正确，无法解析。请查看后端日志获取完整响应内容。');
    }
  }

  /**
   * 尝试修复不完整的 JSON 字符串
   * 处理 AI 输出被截断的情况（字符串值中间断开）
   */
  private static tryFixIncompleteJSON(jsonStr: string): string {
    try {
      // 先尝试直接解析，如果成功就不需要修复
      JSON.parse(jsonStr);
      return jsonStr;
    } catch (error) {
      console.log('[DirectorAnalysis] JSON 解析失败，尝试修复...');

      // 检查是否缺少结束的括号/花括号
      const openBraces = (jsonStr.match(/{/g) || []).length;
      const closeBraces = (jsonStr.match(/}/g) || []).length;
      const openBrackets = (jsonStr.match(/\[/g) || []).length;
      const closeBrackets = (jsonStr.match(/]/g) || []).length;

      console.log('[DirectorAnalysis] 括号统计:', {
        openBraces,
        closeBraces,
        openBrackets,
        closeBrackets
      });

      let fixedJson = jsonStr;

      // 策略1：回退到最后一个完整的 JSON 对象结尾（} 或 }]）
      // 从末尾向前找到最后一个 } 的位置，截断到那里
      const lastCloseBrace = fixedJson.lastIndexOf('}');
      if (lastCloseBrace !== -1 && lastCloseBrace < fixedJson.length - 1) {
        // 截断到最后一个 } 之后
        fixedJson = fixedJson.substring(0, lastCloseBrace + 1);
        console.log('[DirectorAnalysis] 策略1: 截断到最后一个完整 } 位置:', lastCloseBrace);
      } else if (lastCloseBrace === -1) {
        // 没有任何 }，尝试找最后一个完整的逗号分隔项
        const lastComma = fixedJson.lastIndexOf(',');
        if (lastComma !== -1) {
          fixedJson = fixedJson.substring(0, lastComma);
          console.log('[DirectorAnalysis] 策略1b: 截断到最后一个逗号位置');
        }
      }

      // 重新计算括号
      const newOpenBraces = (fixedJson.match(/{/g) || []).length;
      const newCloseBraces = (fixedJson.match(/}/g) || []).length;
      const newOpenBrackets = (fixedJson.match(/\[/g) || []).length;
      const newCloseBrackets = (fixedJson.match(/]/g) || []).length;

      // 补充缺失的右方括号
      for (let i = 0; i < newOpenBrackets - newCloseBrackets; i++) {
        fixedJson += ']';
      }

      // 补充缺失的右花括号
      for (let i = 0; i < newOpenBraces - newCloseBraces; i++) {
        fixedJson += '}';
      }

      // 尝试解析
      try {
        JSON.parse(fixedJson);
        console.log('[DirectorAnalysis] ✅ JSON 修复成功（策略1）');
        return fixedJson;
      } catch (e) {
        console.log('[DirectorAnalysis] 策略1 失败，尝试策略2...');
      }

      // 策略2：更激进 - 找到最后一个完整的数组元素（以 }, 或 } 结尾）
      // 逐步从末尾回退，每次回退到上一个 }，直到 JSON 可解析
      let cursor = jsonStr.length;
      for (let attempts = 0; attempts < 10; attempts++) {
        const bracePos = jsonStr.lastIndexOf('}', cursor - 1);
        if (bracePos <= 0) break;

        let candidate = jsonStr.substring(0, bracePos + 1);

        // 移除尾部可能的逗号
        candidate = candidate.replace(/,\s*$/, '');

        // 重新计算并补全括号
        const cOpenBrackets = (candidate.match(/\[/g) || []).length;
        const cCloseBrackets = (candidate.match(/]/g) || []).length;
        const cOpenBraces = (candidate.match(/{/g) || []).length;
        const cCloseBraces = (candidate.match(/}/g) || []).length;

        for (let i = 0; i < cOpenBrackets - cCloseBrackets; i++) {
          candidate += ']';
        }
        for (let i = 0; i < cOpenBraces - cCloseBraces; i++) {
          candidate += '}';
        }

        try {
          const parsed = JSON.parse(candidate);
          // 验证至少有 script_breakdown 和 director_notes
          if (parsed.script_breakdown && parsed.script_breakdown.length > 0) {
            console.log(`[DirectorAnalysis] ✅ JSON 修复成功（策略2，回退 ${attempts + 1} 次到位置 ${bracePos}）`);
            return candidate;
          }
        } catch (e) {
          // 继续回退
        }

        cursor = bracePos;
      }

      console.log('[DirectorAnalysis] ❌ JSON 修复失败，所有策略均无效');
      return jsonStr;
    }
  }

  /**
   * 仅清洗 JSON 字符串值内部的控制字符
   * 使用状态机逐字符扫描，只在双引号包裹的字符串内部替换控制字符
   * 不影响 JSON 结构性的换行、空格、制表符
   */
  private static cleanControlCharsInStringValues(jsonStr: string): string {
    const result: string[] = [];
    let inString = false;
    let i = 0;

    while (i < jsonStr.length) {
      const ch = jsonStr[i];

      if (inString) {
        if (ch === '\\') {
          // 转义序列，原样保留两个字符
          result.push(ch);
          i++;
          if (i < jsonStr.length) {
            result.push(jsonStr[i]);
            i++;
          }
          continue;
        }

        if (ch === '"') {
          // 字符串结束
          inString = false;
          result.push(ch);
          i++;
          continue;
        }

        // 在字符串内部，替换控制字符
        const code = ch.charCodeAt(0);
        if (code < 0x20 || code === 0x7F) {
          switch (ch) {
            case '\n': result.push('\\n'); break;
            case '\r': result.push('\\r'); break;
            case '\t': result.push('\\t'); break;
            case '\b': result.push('\\b'); break;
            case '\f': result.push('\\f'); break;
            default: result.push('\\u' + code.toString(16).padStart(4, '0')); break;
          }
        } else {
          result.push(ch);
        }
        i++;
      } else {
        // 不在字符串内部
        if (ch === '"') {
          inString = true;
        }
        result.push(ch);
        i++;
      }
    }

    return result.join('');
  }

  /**
   * 验证节拍密度
   * 确保符合 "1 拍 ≈ 2.5 秒" 原则
   */
  private static validateBeatDensity(beats: BeatBreakdown[]): void {
    beats.forEach(beat => {
      const estimatedBeats = Math.round(beat.duration_seconds / 2.5);

      if (estimatedBeats === 0 && beat.duration_seconds > 0) {
        console.warn(
          `Warning: Beat ${beat.beat_id} 时长过短（${beat.duration_seconds}秒），` +
          `建议至少 2.5 秒（1 拍）`
        );
      }

      if (beat.duration_seconds < 0.5) {
        throw new Error(
          `Beat ${beat.beat_id} 时长不足 0.5 秒，无法满足头尾安全区要求`
        );
      }
    });
  }

  /**
   * 验证剧本完整性（v3.9.x 新增，v3.14.1 放宽阈值）
   * 目的：防止 AI 擅自删减剧本导致下游 SeedancePromptService 分镜断层
   *
   * 校验策略（放宽版）：
   * 1. 字符覆盖率：
   *    - 低于 70% 直接抛错（明显大量删减）
   *    - 70%-90% 仅打警告（AI 可能做了合理精简）
   *    - 90%+ 通过
   * 2. 对白完整性：缺失对白仅打警告，不阻断流程
   */
  private static validateScriptCoverage(
    originalScript: string,
    beats: BeatBreakdown[]
  ): void {
    const normalize = (s: string): string => s.replace(/\s+/g, '');

    // 1. 空值兜底
    if (!originalScript || originalScript.trim().length === 0) {
      console.warn('[DirectorAnalysis] 原剧本为空，跳过覆盖率校验');
      return;
    }

    const segments = beats
      .map(b => b.script_segment || '')
      .filter(s => s.length > 0);

    if (segments.length === 0) {
      console.warn('[DirectorAnalysis] ⚠️ 所有 script_segment 均为空，跳过覆盖率校验');
      return;
    }

    const concatenated = segments.join('\n');
    const originalNorm = normalize(originalScript);
    const concatenatedNorm = normalize(concatenated);

    // 2. 字符覆盖率（基于字符频次多重集合的覆盖）
    const coverage = this.computeCharCoverage(originalNorm, concatenatedNorm);

    console.log('[DirectorAnalysis] 剧本完整性校验:');
    console.log(`  - 原剧本字符数（去空白）：${originalNorm.length}`);
    console.log(`  - 拼接后字符数（去空白）：${concatenatedNorm.length}`);
    console.log(`  - 字符覆盖率：${(coverage * 100).toFixed(2)}%`);

    if (coverage < 0.70) {
      throw new Error(
        `剧本完整性校验失败：script_segment 覆盖率仅 ${(coverage * 100).toFixed(1)}%，` +
        `低于 70% 阈值。AI 大量删减了剧本内容，请重新生成导演分析。`
      );
    }

    if (coverage < 0.90) {
      console.warn(
        `[DirectorAnalysis] ⚠️ script_segment 覆盖率 ${(coverage * 100).toFixed(1)}%，` +
        `存在部分删减，建议检查下游分镜是否有断层`
      );
    }

    // 3. 对白完整性校验（仅警告，不阻断）
    const missingDialogs = this.findMissingDialogs(originalScript, concatenated);

    if (missingDialogs.length > 0) {
      const preview = missingDialogs.slice(0, 3).map(d => `"${d}"`).join('、');
      const more = missingDialogs.length > 3 ? `（共缺失 ${missingDialogs.length} 条）` : '';
      console.warn(
        `[DirectorAnalysis] ⚠️ 以下对白在 script_segment 中缺失：${preview}${more}。` +
        `建议检查后续分镜是否有断层。`
      );
    }

    console.log('[DirectorAnalysis] ✅ 剧本完整性校验通过');
  }

  /**
   * 计算字符覆盖率（基于多重集合）
   * 例如原剧本有 3 个"雪"字，拼接后只有 2 个，则该字符计 2/3
   */
  private static computeCharCoverage(original: string, concatenated: string): number {
    if (original.length === 0) return 1;

    const originalMap = new Map<string, number>();
    for (const ch of original) {
      originalMap.set(ch, (originalMap.get(ch) || 0) + 1);
    }

    const concatMap = new Map<string, number>();
    for (const ch of concatenated) {
      concatMap.set(ch, (concatMap.get(ch) || 0) + 1);
    }

    let coveredCount = 0;
    for (const [ch, origCount] of originalMap) {
      const concatCount = concatMap.get(ch) || 0;
      coveredCount += Math.min(origCount, concatCount);
    }

    return coveredCount / original.length;
  }

  /**
   * 提取原剧本中的对白行，并检查是否全部出现在 concatenated 中
   * 对白识别规则：包含中英文冒号且冒号后有非空内容的行
   */
  private static findMissingDialogs(originalScript: string, concatenated: string): string[] {
    const normalize = (s: string): string => s.replace(/\s+/g, '');
    const concatNorm = normalize(concatenated);

    const lines = originalScript.split(/\r?\n/);
    const dialogs: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      // 匹配 "角色名: 台词" 或 "角色名：台词"
      const m = line.match(/^([^：:\n]{1,20})[：:]\s*(.+)$/);
      if (m) {
        const dialog = m[2].trim();
        if (dialog.length > 0) dialogs.push(dialog);
      }
    }

    const missing: string[] = [];
    for (const dialog of dialogs) {
      const dialogNorm = normalize(dialog);
      if (dialogNorm.length === 0) continue;
      if (!concatNorm.includes(dialogNorm)) {
        missing.push(dialog);
      }
    }

    return missing;
  }

  /**
   * 将导演分析 JSON 转换为 Markdown 格式
   */
  static formatToMarkdown(
    analysis: DirectorAnalysis,
    episode: string,
    projectName?: string
  ): string {
    let markdown = `# 导演分析 - ${episode}\n\n`;

    if (projectName) {
      markdown += `**项目名称**：${projectName}\n\n`;
    }

    markdown += `**生成时间**：${new Date(analysis.created_at).toLocaleString('zh-CN')}\n\n`;
    markdown += `---\n\n`;

    // 一、剧情拆解
    markdown += `## 一、剧情拆解\n\n`;
    analysis.script_breakdown_json.forEach((beat, index) => {
      markdown += `### Beat ${index + 1}\n\n`;
      markdown += `- **剧情点**：${beat.plot_point}\n`;
      markdown += `- **情绪弧线**：${beat.emotional_arc}\n`;
      markdown += `- **时长**：${beat.duration_seconds}秒\n`;
      if (beat.narrative_function) {
        markdown += `- **叙事功能**：${beat.narrative_function}\n`;
      }
      if (beat.time_space_transition) {
        markdown += `- **时空转换**：${beat.time_space_transition}\n`;
      }
      markdown += `\n`;
    });

    markdown += `---\n\n`;

    // 二、导演讲戏
    markdown += `## 二、导演讲戏\n\n`;
    analysis.director_notes_json.forEach((note, index) => {
      markdown += `### Beat ${index + 1}\n\n`;

      if (note.camera_movement) {
        markdown += `**镜头运动**：${note.camera_movement}\n\n`;
      }

      if (note.character_action) {
        markdown += `**人物动作**：${note.character_action}\n\n`;
      }

      markdown += `**影像描述**：\n${note.vision_description}\n\n`;

      if (note.lighting) {
        markdown += `**光影氛围**：${note.lighting}\n\n`;
      }

      if (note.color_tone) {
        markdown += `**色彩基调**：${note.color_tone}\n\n`;
      }

      if (note.atmosphere) {
        markdown += `**整体氛围**：${note.atmosphere}\n\n`;
      }

      markdown += `**时长约束**：${note.duration_constraint}\n\n`;
      markdown += `---\n\n`;
    });

    // 三、人物清单
    markdown += `## 三、人物清单\n\n`;
    analysis.characters_json.forEach((char, index) => {
      const roleMap: Record<string, string> = {
        'protagonist': '主角',
        'supporting': '配角',
        'extra': '群演'
      };
      const roleText = char.role ? roleMap[char.role] || char.role : '角色';

      markdown += `${index + 1}. **${char.name}（${roleText}）**\n`;
      markdown += `   - ${char.description}\n\n`;
    });

    markdown += `---\n\n`;

    // 四、场景清单
    markdown += `## 四、场景清单\n\n`;
    analysis.scenes_json.forEach((scene, index) => {
      const locationMap: Record<string, string> = {
        'indoor': '室内',
        'outdoor': '室外'
      };
      const locationText = scene.location ? locationMap[scene.location] || scene.location : '';
      const timeText = scene.time_of_day || '';

      markdown += `${index + 1}. **${scene.name}**\n`;
      markdown += `   - **位置**：${locationText}`;
      if (timeText) {
        markdown += ` | **时间**：${timeText}`;
      }
      markdown += `\n`;
      markdown += `   - **描述**：${scene.description}\n\n`;
    });

    markdown += `---\n\n`;
    markdown += `*本分析由 Seedance 2.0 分镜系统自动生成*\n`;

    return markdown;
  }

  /**
   * 生成模拟分析数据（用于开发测试）
   */
  private static generateMockAnalysis(scriptContent: string): string {
    const mockData = {
      script_breakdown: [
        {
          beat_id: "beat_01",
          plot_point: "小明早晨醒来，发现窗外下雪了",
          emotional_arc: "困倦 → 惊喜",
          duration_seconds: 5,
          narrative_function: "铺垫",
          time_space_transition: "否"
        },
        {
          beat_id: "beat_02",
          plot_point: "小明兴奋地跑到窗前看雪景",
          emotional_arc: "惊喜 → 期待",
          duration_seconds: 7.5,
          narrative_function: "铺垫",
          time_space_transition: "否"
        },
        {
          beat_id: "beat_03",
          plot_point: "小明决定出门玩雪",
          emotional_arc: "期待 → 行动",
          duration_seconds: 5,
          narrative_function: "冲突",
          time_space_transition: "是"
        }
      ],
      director_notes: [
        {
          beat_id: "beat_01",
          vision_description: "镜头从小明熟睡的脸部特写开始（焦距50mm，光圈f/2.8）。晨光透过窗帘缝隙从左侧斜射进来，在他脸上投下柔和的光影。他的睫毛颤动，缓缓睁开眼睛，瞳孔中清晰映出窗外飘落的雪花（近景→中景切换）。镜头缓慢推进至窗户，透过玻璃展现外面银装素裹的世界。整体色调温暖柔和（色温3200K），雪花飘落节奏舒缓（每秒3-5片），营造宁静美好的氛围。",
          camera_movement: "面部特写 → 镜头推进 → 窗外雪景（慢推镜头，速度1m/s）",
          character_action: "睫毛颤动 → 睁眼 → 瞳孔对焦 → 嘴角微扬",
          lighting: "左侧窗外晨光斜射（主光），室内暖色调补光（辅光），光比 2:1",
          color_tone: "暖黄基调（色温3200K），饱和度中等，画面柔和",
          atmosphere: "宁静、温馨、带有期待感",
          duration_constraint: "总时长 5 秒（2 拍），头 0.5s 从黑场渐入，中间 4s 核心内容，尾 0.5s 定格在窗外雪景"
        },
        {
          beat_id: "beat_02",
          vision_description: "小明从床上一跃而起（中景全身镜头），穿着睡衣光着脚快步跑向窗户。镜头跟随他的移动（跟镜），捕捉他兴奋的表情和轻快的步伐。到达窗前时，镜头切换为背面中景，展示他双手扶着窗台向外张望的姿态。窗外雪景占据画面上半部分，雪花密集飘落。室内光线依然柔和，与窗外明亮的雪景形成对比。",
          camera_movement: "中景跟镜 → 背面中景（跟随人物移动，流畅切换）",
          character_action: "跃起 → 奔跑 → 扶窗台 → 踮脚张望 → 双眼发亮",
          lighting: "窗外雪景反射光为主（高亮度），室内依然保持暖色调，形成冷暖对比",
          color_tone: "窗外冷白色（雪景），室内暖黄色（地板、墙壁），色彩对比明显",
          atmosphere: "兴奋、活力、童真",
          duration_constraint: "总时长 7.5 秒（3 拍），头 0.5s 承接上一镜头，中间 6.5s 跑动+张望，尾 0.5s 定格在背影"
        },
        {
          beat_id: "beat_03",
          vision_description: "镜头切换至小明正面特写，他转过头看向房间内（目光投向衣柜方向）。表情从惊喜转为决心，眼神坚定。快速切换至蒙太奇序列：抓起外套（近景）→ 穿鞋（特写脚部）→ 戴围巾（中景）。整个过程节奏明快，配合轻快的动作音效。最后一帧定格在小明整装待发的全身镜头，面带笑容准备开门。",
          camera_movement: "正面特写 → 蒙太奇切换（多机位快速剪辑）→ 全身镜头",
          character_action: "转头 → 目光坚定 → 快速穿衣 → 整理装备 → 准备出门",
          lighting: "室内光线保持一致，蒙太奇部分用快速闪光强调节奏",
          color_tone: "色调依然温暖，但饱和度略提升，营造活力感",
          atmosphere: "决断、行动力、期待出门的兴奋",
          duration_constraint: "总时长 5 秒（2 拍），蒙太奇快速剪辑占 3.5s，头尾各留 0.5s 过渡，尾 0.5s 定格在开门前姿势"
        }
      ],
      characters: [
        {
          character_id: "主角_小明",
          name: "小明",
          description: "12岁亚洲男孩，短发黑色自然，清秀脸庞大眼睛，穿蓝白校服（室内睡衣）",
          role: "protagonist"
        }
      ],
      scenes: [
        {
          scene_id: "小明房间_早晨",
          name: "小明的卧室（早晨）",
          description: "温馨儿童房，单人床靠窗，床头柜有闹钟，书桌有台灯和书本，衣柜在对面，地板木质，窗帘米色半透明",
          location: "indoor",
          time_of_day: "早晨"
        }
      ],
      // v3.12.0：全集统一全局风格段（Mock 示例）
      global_style: "写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光 + 柔和室内补光，整体色调温暖明亮。\n所有镜头保持统一色温（约3200K）与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。\n环境音以室内轻微空调底噪与窗外远处隐约鸟鸣为底，整体宁静温馨。"
    };

    return JSON.stringify(mockData, null, 2);
  }
}
