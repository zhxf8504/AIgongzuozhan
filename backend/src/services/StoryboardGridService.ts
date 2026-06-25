/**
 * StoryboardGridService - 故事分镜生成服务（v3.11.0 重构 → v3.14.0 按镜头）
 *
 * v3.14.0 按镜头（segment）生成：
 * - 输入：阶段三分镜编写产出的 SeedancePrompt[] + 阶段二服化道（characters/scenes）
 * - 不再读取：阶段一导演分析的 director_notes（避免重复引入导演讲戏）
 * - 输出：每个节拍中的每个镜头（segment）各生成 1 张独立故事分镜
 * - 每张分镜 = 1 格（单镜头）
 *
 * 兼容说明：
 * - 旧方法 generateStoryboardGrid() 保留但仅供旧版数据查看
 * - v3.11.0 的 generatePerBeatGrids 已重写为按 segment 粒度
 */

import { StoryboardGridModel } from '../models/StoryboardGridModel';
import {
  StoryboardGrid,
  BeatGridItem,
  DirectorAnalysis,
  SeedancePrompt,
  CharacterPrompt,
  ScenePrompt
} from '../models/storyboard-types';
import { kegeaiService } from './kegeaiService';

const AI_SERVICE_AVAILABLE = true;

export class StoryboardGridService {
  // =====================================================
  // v3.14.0：按镜头（segment）生成故事分镜
  // =====================================================

  /**
   * 按镜头生成故事分镜（每个节拍中的每个 segment 各生成 1 张独立分镜）
   * @returns 按 beat_index + segment_index 排序的 StoryboardGrid 数组
   */
  /**
   * 从 segment prompt 文本中按 △ 标记拆分出独立镜头
   * 分镜编写阶段可能将多个△镜头合并在一个 segment.prompt 中
   */
  private static splitShotsByTriangle(promptText: string): string[] {
    if (!promptText) return [];
    // 按 △ 分割，过滤掉空段和纯头部信息段（不含△的前导文本）
    const parts = promptText.split(/△/);
    // 第一段是头部信息（角色绑定、场景绑定等），不是镜头
    const header = parts[0] || '';
    const shots = parts.slice(1).map(p => p.trim()).filter(p => p.length > 0);
    // 如果没有△标记，整段作为1个镜头
    if (shots.length === 0) return [promptText];
    return shots.map(shot => '△ ' + shot);
  }

  /**
   * 提取 segment prompt 中的头部信息（角色绑定、场景绑定等）
   */
  private static extractHeader(promptText: string): string {
    if (!promptText) return '';
    const firstTriangle = promptText.indexOf('△');
    if (firstTriangle <= 0) return '';
    return promptText.substring(0, firstTriangle).trim();
  }

  static async generatePerBeatGrids(
    projectId: number,
    episode: string,
    seedancePrompts: SeedancePrompt[],
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    visualStyle: string,
    projectName?: string,
    globalStyle?: string,
    directorAnalysis?: DirectorAnalysis
  ): Promise<StoryboardGrid[]> {
    if (!Array.isArray(seedancePrompts) || seedancePrompts.length === 0) {
      throw new Error('Seedance prompts is empty, cannot generate per-segment storyboard grids');
    }

    // 先清理该集已有的「按节拍」记录，避免重复
    await StoryboardGridModel.deletePerBeatByEpisode(projectId, episode);

    const totalBeats = seedancePrompts.length;
    const grids: StoryboardGrid[] = [];

    for (const beatPrompt of seedancePrompts) {
      const beatIndex = beatPrompt.beatIndex;
      const segments = Array.isArray(beatPrompt.segments) ? beatPrompt.segments : [];

      // v3.14.2：收集该节拍下所有△镜头，合并为一条记录
      const allShots: { shotIndex: number; shotText: string }[] = [];
      for (const segment of segments) {
        const promptText = segment.prompt || '';
        const shots = this.splitShotsByTriangle(promptText);
        for (const shotText of shots) {
          allShots.push({ shotIndex: allShots.length + 1, shotText });
        }
      }

      console.log(`[故事分镜] 节拍${beatIndex}: 共 ${allShots.length} 个△镜头`);

      if (allShots.length === 0) continue;

      // 为每个△镜头生成关键帧描述，编号从【第1格】开始
      const gridTexts: string[] = [];
      for (const shot of allShots) {
        const gridText = AI_SERVICE_AVAILABLE
          ? await this.generateSegmentGridAI(beatIndex, shot.shotIndex, { segmentIndex: shot.shotIndex, prompt: shot.shotText }, characters, scenes, visualStyle, shot.shotIndex)
          : this.generateSegmentGridMock(beatIndex, shot.shotIndex, { segmentIndex: shot.shotIndex, prompt: shot.shotText });
        gridTexts.push(gridText);
      }

      // 提取本集所有实际用到的场景引用（从 @XXX 和 @图片N 引用中提取）
      const usedSceneIds = this.extractUsedSceneIds(seedancePrompts, scenes);

      // 合并所有格子为一条 grid_prompt_text（v3.15.0 新格式）
      const combinedGridPromptText = this.buildCombinedGridPrompt(
        allShots.length,
        gridTexts.join('\n'),
        projectName,
        globalStyle,
        directorAnalysis,
        characters,
        scenes,
        visualStyle,
        usedSceneIds
      );

      const beatsMapping: BeatGridItem[] = allShots.map(shot => ({
        beat_id: `beat_${beatIndex}`,
        scene_name: `节拍${beatIndex}-镜头${shot.shotIndex}`,
        description: shot.shotText.substring(0, 80)
      }));

      const created = await StoryboardGridModel.createPerBeat(projectId, episode, {
        grid_count: allShots.length,
        grid_prompt_text: combinedGridPromptText,
        total_beats: totalBeats,
        beats_mapping: beatsMapping,
        beat_id: `beat_${beatIndex}`,
        beat_index: beatIndex,
        segments_count: allShots.length,
        source_segments_json: allShots.map(shot => ({
          segmentIndex: shot.shotIndex,
          prompt: shot.shotText
        }))
      });

      grids.push(created);
    }

    return grids;
  }

  /**
   * 调用 AI 为单个镜头生成 1 格故事分镜
   */
  private static async generateSegmentGridAI(
    beatIndex: number,
    segmentIndex: number,
    segment: { segmentIndex: number; prompt: string },
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    visualStyle: string,
    gridNumber: number = 1
  ): Promise<string> {
    const systemPrompt = this.buildSegmentGridSystemPrompt(visualStyle, gridNumber);

    const userPrompt = `节拍${beatIndex} 第${gridNumber}个△镜头：

${segment.prompt}`;

    const response = await kegeaiService.chat({
      model: 'gpt-5.2',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.7
    });

    // 后处理：清除 AI 可能附带的"根据以上提示词生成..."尾部指令
    return this.cleanGridResponse(response);
  }

  /**
   * 清除 AI 返回中的尾部生成指令文本
   */
  private static cleanGridResponse(text: string): string {
    if (!text) return text;
    // 匹配"根据以上提示词生成"或"根据以下镜头脚本生成"开头的段落及其后续内容
    let cleaned = text.replace(/\n*根据以[上下].*生成[\s\S]*$/m, '').trim();
    // 清理可能残留的"要求："段
    cleaned = cleaned.replace(/\n*要求：[\s\S]*$/m, '').trim();
    return cleaned || text;
  }

  /**
   * 单镜头故事分镜的系统提示词（v3.15.1：完整格式含情绪字段）
   */
  private static buildSegmentGridSystemPrompt(visualStyle: string, gridNumber: number = 1): string {
    return `你是一名专业的影视导演分镜师。将分镜编写中的单个△镜头转化为导演分镜稿格式的关键帧描述。

# 视觉风格
${visualStyle}

# 任务
将1个△镜头转写为1格导演分镜关键帧。重点表达镜头语言与动作调度。

# 输出格式（严格按以下结构，开头标注「第${gridNumber}格」，不要使用「【】」）

第${gridNumber}格：{小标题} · {副标题} ({起始秒}s - {结束秒}s)
画面呈现：{焦距/透视} {画面内容，使用泛化称谓，禁止IP角色名}。
【导演批注】（框外边缘手写风）："{焦距} / {机位运镜} / {情绪要点} / {时间码}"
【框内运动轨迹】：
 🔴 {红色镜头运动箭头说明，或"无红色线段（静止机位）"}
 🔵 {蓝色角色动作箭头说明，或"无蓝色线段（无角色运动）"}
情绪：{1-2个关键词}

# 输出要素（按优先级）
1. **小标题与副标题**：概括本格核心动作，格式如"起幅入画 · 慎重承托"
2. **画面呈现**：焦距（如35mm/100mm微距）+ 透视描述 + 画面内容，使用泛化称谓
3. **导演批注**：格式为"焦距mm / 机位运镜 / 情绪要点 / 时间码"
4. **运动轨迹**：
   - 🔴 红色线段：镜头运动，如"红色向下的短箭头（Tilt down 下压）"、"无红色线段（静止机位）"、"红色阻断/停止符号"
   - 🔵 蓝色线段：角色运动，如"蓝色向上的直线箭头"、"蓝色微弧形箭头"、"无蓝色线段（无角色运动）"
5. **情绪**：1-2个词概括氛围

# 对白处理
- 如有对白，保留但不标注具体角色名

# 严禁
- 超过200字
- 描写环境材质细节（桌面纹理、墙壁质感等）
- 描写光影分析、色调分析
- 使用否定词（除了"无红色线段""无蓝色线段"）
- 使用@角色名或任何IP角色名（如"哪吒""孙悟空"等），必须用泛化称谓替代
- 引入原文没有的内容
- 附加任何"根据以上提示词生成..."之类的尾部指令文本
- 输出"电影级""规整排版""独立黑色边框"等生成指令
- 堆叠形容词
- 使用【第N格】方括号格式，必须用「第N格：标题」格式`;
  }

  /**
   * Mock 版本（按镜头，v3.15.1 完整格式）
   */
  private static generateSegmentGridMock(
    beatIndex: number,
    segmentIndex: number,
    segment: { segmentIndex: number; prompt: string }
  ): string {
    return `第${segmentIndex}格：示例镜头 · 占位内容 (0.0s - 5.0s)
画面呈现：50mm中景，人物居中站立，面向画面深处。
【导演批注】（框外边缘手写风）："50mm中景 / 静止镜头 / 克制、平静 / 00:00-00:05"
【框内运动轨迹】：
 🔴 无红色线段（静止机位）。
 🔵 无蓝色线段（无角色运动）。
情绪：克制、平静。`;
  }

  // =====================================================
  // v3.15.0：新格式提示词组装
  // =====================================================

  /**
   * 组装完整的 combinedGridPromptText（01-06 结构）
   */
  private static buildCombinedGridPrompt(
    gridCount: number,
    gridTexts: string,
    projectName: string | undefined,
    globalStyle: string | undefined,
    directorAnalysis: DirectorAnalysis | undefined,
    characters: CharacterPrompt[],
    scenes: ScenePrompt[],
    visualStyle: string,
    usedSceneIds: Set<string>
  ): string {
    const projectNameValue = projectName || '未知项目';

    return `# 任务：生成一套包含 ${gridCount} 格的专业电影导演手绘分镜板。
【全局图例说明（核心红线）】在整个画布的最顶部或最底部空白处，必须清晰书写一行手写风中文图例："红色线段是镜头移动，蓝色线段是角色动作"。

${this.buildBasicInfoSection(projectNameValue, gridCount, directorAnalysis, globalStyle)}
${this.buildCharacterPropSection(characters, directorAnalysis)}
${this.buildSceneSection(scenes, usedSceneIds)}
${this.buildGridSequenceSection(gridTexts)}
${this.buildSpatialControlSection()}
${this.buildTechParamsSection()}`;
  }

  /**
   * 01 项目基本信息
   */
  private static buildBasicInfoSection(
    projectName: string,
    totalShots: number,
    directorAnalysis: DirectorAnalysis | undefined,
    globalStyle: string | undefined
  ): string {
    // 总时长：从节拍 duration_seconds 求和
    const totalDuration = directorAnalysis?.script_breakdown_json?.reduce(
      (sum, beat) => sum + (beat.duration_seconds || 0),
      0
    ) || 0;

    // 调性与色调
    const tone = globalStyle || directorAnalysis?.director_notes_json?.find(n => n.atmosphere)?.atmosphere || '';

    let section = `01 项目基本信息 \n片名暂定：${projectName} \n总时长：${totalDuration}s（以及镜头数AI推测）\n(特写情绪张力片段) 调性与色调：${tone || '根据导演分析进行填写'}。`;
    return section;
  }

  /**
   * 02 角色动作极简规范与核心道具
   */
  private static buildCharacterPropSection(
    characters: CharacterPrompt[],
    directorAnalysis: DirectorAnalysis | undefined
  ): string {
    let section = '02 角色动作极简规范与核心道具\n';

    if (characters.length > 0) {
      section += '{根据分镜编写【角色绑定】列出}\n';
      section += '例如：\n';
      for (const char of characters.slice(0, 10)) {
        const refId = char.asset_ref_id || char.character_id || '';
        if (refId) {
          section += `${refId} = ${char.character_name}\n`;
        }
      }
    }

    // 道具：从导演分析文本中正则提取
    const props = this.extractPropsFromAnalysis(directorAnalysis);
    if (props.length > 0) {
      section += '【专属重要道具】\n';
      for (const prop of props.slice(0, 5)) {
        section += `${prop}\n`;
      }
    } else {
      section += '【专属重要道具】根据导演分析中的道具（如有）\n';
    }

    return section;
  }

  /**
   * 03 核心场景概念图（只输出实际用到的场景）
   */
  private static buildSceneSection(
    scenes: ScenePrompt[],
    usedSceneNames: Set<string>
  ): string {
    let section = '03 核心场景概念图 {根据分镜编写【场景绑定】列出}\n';
    if (scenes.length > 0) {
      section += '例如：\n';
      let hasUsedScenes = false;
      for (const scene of scenes) {
        // 如果提供了 usedSceneNames，只输出用到的场景（按场景名匹配）
        if (usedSceneNames.size > 0 && !usedSceneNames.has(scene.scene_name)) {
          continue;
        }
        const refId = scene.asset_ref_id || scene.scene_id || '';
        const timeSuffix = scene.scene_time ? `（${scene.scene_time}）` : '';
        if (refId) {
          section += `${refId} = ${scene.scene_name}${timeSuffix}\n`;
          hasUsedScenes = true;
        }
      }
      // 如果没有匹配到任何用到场景，输出全部（兜底）
      if (!hasUsedScenes) {
        for (const scene of scenes.slice(0, 10)) {
          const refId = scene.asset_ref_id || scene.scene_id || '';
          const timeSuffix = scene.scene_time ? `（${scene.scene_time}）` : '';
          if (refId) {
            section += `${refId} = ${scene.scene_name}${timeSuffix}\n`;
          }
        }
      }
    }
    return section;
  }

  /**
   * 从所有节拍的 segment prompt 中提取实际用到的场景引用
   * 支持 @图片N 和 @场景名（如 @浮来山（早晨））格式
   * 返回与场景列表 name/id 匹配的场景集合
   */
  private static extractUsedSceneIds(
    seedancePrompts: SeedancePrompt[],
    scenes: ScenePrompt[]
  ): Set<string> {
    const usedNames = new Set<string>();

    // 收集所有场景的 name 和 asset_ref_id 用于匹配
    const sceneIdentifiers = new Set<string>();
    for (const scene of scenes) {
      sceneIdentifiers.add(scene.scene_name);
      if (scene.asset_ref_id) {
        sceneIdentifiers.add(scene.asset_ref_id);
      }
    }

    // 提取所有 @XXX 引用（@ + 中文/英文/数字/括号）
    const refPattern = /@([\u4e00-\u9fa5\w（）()\[\]#@-]+)/g;

    for (const beat of seedancePrompts) {
      const segments = Array.isArray(beat.segments) ? beat.segments : [];
      for (const segment of segments) {
        const promptText = segment.prompt || '';
        let match: RegExpExecArray | null;
        const regex = new RegExp(refPattern.source, refPattern.flags);
        while ((match = regex.exec(promptText)) !== null) {
          const refName = match[1]; // @XXX 中的 XXX
          // 如果引用名匹配某个场景的 name 或 asset_ref_id，标记为已用
          if (sceneIdentifiers.has(refName)) {
            usedNames.add(refName);
          }
        }
      }
    }

    return usedNames;
  }

  /**
   * 04 核心分镜序列
   */
  private static buildGridSequenceSection(
    gridTexts: string
  ): string {
    return `04 核心分镜序列（带工业级运动与技术标注） \n${gridTexts}`;
  }

  /**
   * 05 空间控制图示（固定模板）
   */
  private static buildSpatialControlSection(): string {
    return '05 空间控制图示 轨迹示意：根据实际镜头焦距变化总结。机位分布：标明主要机位与光源关系。';
  }

  /**
   * 06 专业技术参数（固定模板）
   */
  private static buildTechParamsSection(): string {
    return '06 专业技术参数 规格设定：2.39:1 / 4K / 24fps。\n相机参数：根据实际镜头选择合适焦距，光圈 T1.5-T2.8（制造浅景深），ISO 800。\n后期风格：极简高反差，保留原始手稿的炭笔颗粒，背景极致虚化以突出前景。将宽高比设为 16:9';
  }

  /**
   * 从导演分析中提取道具名（正则匹配常见道具关键词）
   * 规则：在 script_breakdown 和 director_notes 的文本中匹配包含"道具"、"器"、"物"等关键词的行
   */
  private static extractPropsFromAnalysis(
    directorAnalysis: DirectorAnalysis | undefined
  ): string[] {
    if (!directorAnalysis) return [];

    const props: string[] = [];
    const textPatterns = [
      /道具[:\s]+(.+?)(?:。|$|，)/g,
      /([“"]【\[]?[^"”】\]]{2,10}[器瓶罐罐樽盏杯刀剑伞扇灯扇镜箱盒包包袋包])[”】\]]?/g,
      /特写[:\s]+(.*?)(?:的|陶|金|木|石|铁|瓷|皮|布|丝)/g,
    ];

    const allTexts = [
      ...(directorAnalysis.script_breakdown_json || []).map(b => `${b.plot_point} ${b.script_segment || ''}`),
      ...(directorAnalysis.director_notes_json || []).map(n => `${n.vision_description} ${n.character_action || ''} ${n.lighting || ''} ${n.atmosphere || ''}`),
    ];

    const seen = new Set<string>();
    for (const text of allTexts) {
      for (const pattern of textPatterns) {
        let match: RegExpExecArray | null;
        const regex = new RegExp(pattern.source, pattern.flags);
        while ((match = regex.exec(text)) !== null) {
          const prop = match[1].trim();
          if (prop.length >= 2 && prop.length <= 15 && !seen.has(prop)) {
            // 过滤常见非道具词
            const nonProps = ['画面', '镜头', '场景', '角色', '人物', '背景', '光线', '光影', '氛围'];
            if (!nonProps.some(np => prop.includes(np))) {
              props.push(prop);
              seen.add(prop);
            }
          }
        }
      }
    }

    return props;
  }

  // =====================================================
  // 旧方法（v3.7.x）：保留供旧版数据查看，不再供新流程调用
  // =====================================================

  /**
   * @deprecated v3.11.0 起，新流程请使用 generatePerBeatGrids
   * 旧版整集合并一张 N 宫格的生成方法
   */
  static async generateStoryboardGrid(
    projectId: number,
    episode: string,
    directorAnalysis: DirectorAnalysis,
    visualStyle: string
  ): Promise<StoryboardGrid> {
    const scriptBreakdown = directorAnalysis.script_breakdown_json || [];
    const directorNotes = directorAnalysis.director_notes_json || [];
    const scenes = directorAnalysis.scenes_json || [];
    const characters = directorAnalysis.characters_json || [];

    const beatCount = scriptBreakdown.length || directorNotes.length;
    const gridCount = this.calculateGridCount(beatCount);

    const beatsMapping: BeatGridItem[] = scriptBreakdown.map(beat => {
      const note = directorNotes.find(n => n.beat_id === beat.beat_id);
      return {
        beat_id: beat.beat_id,
        scene_name: note?.vision_description?.substring(0, 50) || beat.plot_point?.substring(0, 50) || `节拍${beat.beat_id}`,
        description: beat.plot_point || ''
      };
    });

    const gridPromptText = AI_SERVICE_AVAILABLE
      ? await this.generateGridPromptAI(directorAnalysis, scenes, characters, gridCount, visualStyle, beatsMapping)
      : this.generateGridPromptMock(directorAnalysis, gridCount, beatsMapping);

    return await StoryboardGridModel.create(projectId, episode, {
      grid_count: gridCount,
      grid_prompt_text: gridPromptText,
      total_beats: beatCount,
      beats_mapping: beatsMapping
    });
  }

  private static calculateGridCount(beatCount: number): number {
    if (beatCount <= 9) return 9;
    if (beatCount <= 16) return 16;
    return 32;
  }

  private static gridCountToLabel(gridCount: number): string {
    const n = Math.sqrt(gridCount);
    const cnDigits = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    if (n <= 10) return cnDigits[Math.floor(n)] + '乘' + cnDigits[Math.floor(n)];
    return `${Math.floor(n)}×${Math.floor(n)}`;
  }

  private static async generateGridPromptAI(
    directorAnalysis: DirectorAnalysis,
    scenes: any[],
    characters: any[],
    gridCount: number,
    visualStyle: string,
    beatsMapping: BeatGridItem[]
  ): Promise<string> {
    const systemPrompt = this.buildGridSystemPrompt(gridCount, visualStyle);
    const scriptBreakdown = directorAnalysis.script_breakdown_json || [];
    const directorNotes = directorAnalysis.director_notes_json || [];

    const beatInfos = directorNotes.map(note => {
      const beat = scriptBreakdown.find(b => b.beat_id === note.beat_id);
      return {
        beat_id: note.beat_id,
        plot_point: beat?.plot_point || '',
        duration: beat?.duration_seconds || 5,
        script_segment: beat?.script_segment || '',
        vision: note.vision_description,
        camera: note.camera_movement || '',
        action: note.character_action || '',
        lighting: note.lighting || '',
        atmosphere: note.atmosphere || ''
      };
    });

    const userPrompt = `请为以下剧集生成完整的${gridCount}宫格故事分镜提示词：

**项目视觉风格**：${visualStyle}

**涉及场景**：${scenes.map(s => s.name).join('、') || '未指定'}

**涉及角色**：${characters.map(c => c.name).join('、') || '未指定'}

**节拍详情**（共${beatInfos.length}个节拍，对应${gridCount}格分镜）：

${beatInfos.map((b, i) => `【第${i + 1}格 - ${b.beat_id}】
  情节要点：${b.plot_point}
  视觉描述：${b.vision}
  人物动作：${b.action}
  光影氛围：${b.lighting}，${b.atmosphere}
  时长：约${b.duration}秒${b.script_segment ? `\n  剧本原文：${b.script_segment}` : ''}`).join('\n\n')}

请输出完整的${gridCount}宫格故事分镜提示词。`;

    const response = await kegeaiService.chat({
      model: 'gpt-5.2',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ],
      temperature: 0.7
    });

    return response;
  }

  private static buildGridSystemPrompt(gridCount: number, visualStyle: string): string {
    const gridLabel = this.gridCountToLabel(gridCount);
    const gridSize = Math.sqrt(gridCount);

    return `你是一名专业的影视故事分镜师，擅长将导演分析转化为电影级叙事分镜提示词。

# 当前项目视觉风格

${visualStyle}

# 任务：生成一套包含 ${gridCount} 格的专业电影导演手绘分镜板。

# 1. 画面排版与视觉风格
- 【构图形式】: ${gridCount}宫格排版，每格画面拥有独立的黑色矩形边框。
- 【艺术风格】: 真实导演分镜稿草图风（Storyboard sketch）。保留铅笔/炭笔笔触、未擦除的透视辅助线（Perspective grids）、构图引导线、镜头分析线。
- 【色彩】: 纯黑白灰线稿，局部带有阴影调子以表现光影层次（Chiaroscuro），绝无彩色。

# 2. 核心画面表现优先级
- 优先级：环境透视(16mm-85mm焦距视觉) > 摄影机运镜动势 > 人物动作节奏 >> 人物细节（禁止细节）。

# 3. 人物极简规范（核心红线）
- 绝对禁止生成：精细五官、动漫角色脸、IP角色形象、写实皮肤、复杂服装纹理。
- 必须统一使用：简化人体动态结构草图（Anatomical Mannequin）、低细节动作剪影、导演分镜火柴人线稿。
- 人物仅用于展示：站位、动作速度、视线方向（Gaze path）和肢体节奏。

# 4. 每格分镜必须集成的技术标注（缺一不可）
每一格画面内，必须像真实的电影工业图纸一样，包含以下叠加元素：
① 【运镜符号】: 画面上必须有明显的红色或蓝色"镜头运动轨迹箭头"（如：Push in 推近、Pan 摇镜头、Tilt 倾斜）。
② 【动作引导】: 画面上必须有指示人物走位和视线方向的"动态轨迹线与箭头"。
③ 【导演批注】: 画面边缘或底部，必须带有中文手写风的导演批注（如"镜头快推"、"POV视角"、"00:03-00:05"、"50mm 焦距"、"低角度仰拍"等标记）。

# 输出格式

按段落分隔，每段对应一格分镜。段落之间用空行分隔。每段开头标注"【第N格】"。

每格结尾统一附加以下文字（不改动）：

"根据以上提示词生成${gridCount}宫格电影级动作分镜板，规整排版，每格独立黑色边框分隔，专业影视导演分镜稿风格，高细节，高分辨率。画面具有强烈镜头语言与动作张力，角色动作清晰有冲击力，强调电影级构图、透视、光影、空间层次与动作连续性。
每格包含：镜头编号、运镜箭头、景别标注、节奏标记、焦距说明、摄影机运动轨迹、动作引导箭头、中文手写导演批注。
保留真实分镜稿中的草图笔触、构图辅助线、镜头调度标记与修改痕迹，可直接作为影视、动画、游戏CG、AI视频生成的专业分镜参考，无水印，无字幕，无UI。"

# 严禁

- 关键词堆叠（必须是流畅的叙事散文体）
- 描述不存在的物体
- 使用否定词（如"没有""不"）
- 使用抽象方位词（如"背对""侧身"）

现在请根据用户提供的导演分析，生成${gridCount}宫格故事分镜提示词。`;
  }

  private static generateGridPromptMock(
    directorAnalysis: DirectorAnalysis,
    gridCount: number,
    beatsMapping: BeatGridItem[]
  ): string {
    const scriptBreakdown = directorAnalysis.script_breakdown_json || [];
    const directorNotes = directorAnalysis.director_notes_json || [];

    const segments = directorNotes.slice(0, gridCount).map((note, i) => {
      const beat = scriptBreakdown.find(b => b.beat_id === note.beat_id);
      return `【第${i + 1}格】${note.vision_description}。${note.character_action || ''}。${note.lighting || ''}，${note.atmosphere || ''}。`;
    }).join('\n\n');

    return `${segments}

根据以上提示词生成${gridCount}宫格电影级动作分镜板，规整排版，每格独立黑色边框分隔，专业影视导演分镜稿风格，高细节，高分辨率。
每格包含：镜头编号、运镜箭头、景别标注、节奏标记、焦距说明、摄影机运动轨迹、动作引导箭头、中文手写导演批注。
保留真实分镜稿中的草图笔触、构图辅助线、镜头调度标记与修改痕迹，可直接作为影视、动画、游戏CG、AI视频生成的专业分镜参考，无水印，无字幕，无UI。`;
  }
}
