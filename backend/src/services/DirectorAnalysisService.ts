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
import { VolcanoAIService } from './VolcanoAIService';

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
        // 调用火山AI (增加max_tokens到32768确保完整输出)
        console.log('[DirectorAnalysis] 调用火山AI生成导演分析...');
        aiResponse = await VolcanoAIService.generate(systemPrompt, userPrompt, 0.7, 32768);
      } else {
        // 模拟 AI 响应（用于开发测试）
        aiResponse = this.generateMockAnalysis(scriptContent);
      }

      // 4. 解析 AI 返回的数据
      const parsedResult = this.parseDirectorAnalysis(aiResponse);

      // 5. 验证节拍密度
      this.validateBeatDensity(parsedResult.scriptBreakdown);

      // 6. 保存到数据库
      const analysis = await DirectorAnalysisModel.create(
        projectId,
        episode,
        parsedResult.scriptBreakdown,
        parsedResult.directorNotes,
        parsedResult.characters,
        parsedResult.scenes,
        parsedResult.globalStyle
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

**⚠️ script_segment 重要说明（v3.7.2新增）**：
- 必须从原始剧本中提取该节拍对应的完整片段
- 包含场景描述、人物动作、完整对白（格式："角色名:台词"）
- 保留原文格式，不要改写或简化
- 用于后续分镜提示词生成时提取对白信息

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

## 3. 全局风格描述（Global Style）

**global_style** 是整部短剧统一的视觉风格总结，用于后续所有分镜提示词的风格锚点。

**要求**：
- 基于当前项目已设定的视觉风格，生成一句40-80字的完整风格描述
- 必须覆盖：画面质感、色彩基调、光影风格、镜头主基调、整体情绪氛围
- 格式固定：[真实感/动画/等风格类型]，[色彩描述]质感，镜头以[主要景别/运镜]为主，[光影/情绪描述]
- 示例：写实真人影视剧风格，现代都市夜景质感，镜头以中近景对话为主，情绪压抑与对抗并行，冷色调蓝灰光影，工业霓虹点缀

**输出说明**：在最终 JSON 对象的顶层新增 "global_style" 字段，值为一句完整的风格描述字符串。

## 4. 提取清单

**人物清单**（Characters）：
- 列出所有出现的角色（主角、配角、群演）
- 提供简要描述（外貌、服装、年龄）
- 标注角色类型（protagonist/supporting/extra）

**场景清单**（Scenes）：
- 列出所有场景位置
- 标注室内/室外、时间（白天/夜晚/黄昏等）
- 简要描述场景氛围和关键道具

# 输出要求

**⚠️ 严格要求：**

1. **只返回 JSON 对象**，不要包含任何Markdown标记（如 \`\`\`json）
2. **不要添加任何说明文字**，直接以 { 开头，以 } 结尾
3. **必须是有效的 JSON 格式**，可以被 JSON.parse() 直接解析

**输出格式示例**：

{
  "global_style": "写实真人影视剧风格，现代都市夜景质感，镜头以中近景对话为主，情绪压抑与对抗并行",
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
  ]
}

# 注意事项

1. **节拍数量**：根据剧本长度合理拆分，避免过度碎片化
2. **时长准确**：每个剧情点的时长估算要符合"1拍≈2.5秒"原则
3. **讲戏具体**：导演讲戏必须详细到可以直接指导拍摄
4. **风格统一**：所有描述符合项目的视觉风格（${visualStyle}）
5. **媒介适配**：考虑目标媒介（${targetMedium}）的特点调整节奏和叙事密度`;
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
4. 必须包含以下四个字段：
   - script_breakdown（剧情拆解）
   - director_notes（导演讲戏）
   - characters（人物清单）
   - scenes（场景清单）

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
    globalStyle?: string;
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

      // 尝试解析
      const parsed = JSON.parse(jsonStr);

      console.log('[DirectorAnalysis] ✅ JSON 解析成功');
      console.log('[DirectorAnalysis] script_breakdown 数量:', parsed.script_breakdown?.length || 0);
      console.log('[DirectorAnalysis] director_notes 数量:', parsed.director_notes?.length || 0);
      console.log('[DirectorAnalysis] characters 数量:', parsed.characters?.length || 0);
      console.log('[DirectorAnalysis] scenes 数量:', parsed.scenes?.length || 0);

      // 🔧 修复：检查必需字段是否存在
      const characters = parsed.characters || [];
      const scenes = parsed.scenes || [];

      if (characters.length === 0 && scenes.length === 0) {
        console.error('[DirectorAnalysis] ❌ AI返回的数据缺少 characters 和 scenes');
        console.error('[DirectorAnalysis] 完整JSON:', JSON.stringify(parsed, null, 2));
        throw new Error('AI返回的数据不完整：缺少角色和场景列表。这可能是因为AI输出被截断。请重试，或联系管理员检查AI服务配置。');
      }

      return {
        scriptBreakdown: parsed.script_breakdown || [],
        directorNotes: parsed.director_notes || [],
        characters,
        scenes,
        globalStyle: parsed.global_style || undefined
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

      // 如果字符串以不完整的值结尾（例如："value 末尾没有引号），尝试修复
      // 移除最后一个不完整的键值对
      const lastCommaIndex = fixedJson.lastIndexOf(',');
      if (lastCommaIndex !== -1) {
        // 检查逗号之后是否有完整的键值对
        const afterComma = fixedJson.substring(lastCommaIndex + 1).trim();
        if (!afterComma.endsWith('}') && !afterComma.endsWith(']') && !afterComma.endsWith('"')) {
          console.log('[DirectorAnalysis] 移除不完整的最后一个键值对');
          fixedJson = fixedJson.substring(0, lastCommaIndex);
        }
      }

      // 补充缺失的右方括号
      for (let i = 0; i < openBrackets - closeBrackets; i++) {
        fixedJson += ']';
        console.log('[DirectorAnalysis] 补充缺失的右方括号');
      }

      // 补充缺失的右花括号
      for (let i = 0; i < openBraces - closeBraces; i++) {
        fixedJson += '}';
        console.log('[DirectorAnalysis] 补充缺失的右花括号');
      }

      // 再次尝试解析
      try {
        JSON.parse(fixedJson);
        console.log('[DirectorAnalysis] ✅ JSON 修复成功');
        return fixedJson;
      } catch (secondError) {
        console.log('[DirectorAnalysis] ❌ JSON 修复失败，返回原始字符串');
        return jsonStr;
      }
    }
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
      ]
    };

    return JSON.stringify(mockData, null, 2);
  }
}
