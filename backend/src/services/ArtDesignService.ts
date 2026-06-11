/**
 * ArtDesignService - 服化道设计服务
 * 负责人物设定提示词和场景环境提示词的生成
 * 基于 Seedance 2.0 方法论
 */

import { CharacterPromptModel, ScenePromptModel } from '../models/AssetPromptModels';
import {
  CharacterInfo,
  SceneInfo,
  CharacterPrompt,
  ScenePrompt
} from '../models/storyboard-types';

import { kegeaiService } from './kegeaiService';
// AI 服务可用性
const AI_SERVICE_AVAILABLE = true;

export class ArtDesignService {
  /**
   * 生成服化道设计（人物 + 场景提示词）
   */
  static async generateArtDesign(
    projectId: number,
    episode: string,
    characters: CharacterInfo[],
    scenes: SceneInfo[],
    visualStyle: string
  ): Promise<{
    characters: CharacterPrompt[];
    scenes: ScenePrompt[];
    review: any;
  }> {
    try {
      // 1. 生成人物提示词
      const characterPrompts = await this.generateCharacterPrompts(
        projectId,
        episode,
        characters,
        visualStyle
      );

      // 2. 生成场景提示词
      const scenePrompts = await this.generateScenePrompts(
        projectId,
        episode,
        scenes,
        visualStyle
      );

      // 3. 分配素材引用ID
      await this.assignAssetRefIds(characterPrompts, scenePrompts);

      return {
        characters: characterPrompts,
        scenes: scenePrompts,
        review: null // 审核在 Controller 中调用
      };
    } catch (error) {
      console.error('Art design generation error:', error);
      throw error;
    }
  }

  /**
   * 生成人物提示词
   */
  private static async generateCharacterPrompts(
    projectId: number,
    episode: string,
    characters: CharacterInfo[],
    visualStyle: string
  ): Promise<CharacterPrompt[]> {
    const characterPromptData: Array<{
      character_id: string;
      character_name: string;
      character_role?: string;
      prompt_text: string;
      first_appearance_episode: string;
    }> = [];

    for (const char of characters) {
      const promptText = AI_SERVICE_AVAILABLE
        ? await this.generateCharacterPromptAI(char, visualStyle)
        : this.generateCharacterPromptMock(char, visualStyle);

      characterPromptData.push({
        character_id: char.character_id,
        character_name: char.name,
        character_role: char.role,
        prompt_text: promptText,
        first_appearance_episode: episode
      });
    }

    // 批量保存到数据库
    return await CharacterPromptModel.createBatch(projectId, characterPromptData);
  }

  /**
   * 生成场景提示词
   * 每个场景生成独立的提示词记录
   */
  private static async generateScenePrompts(
    projectId: number,
    episode: string,
    scenes: SceneInfo[],
    visualStyle: string
  ): Promise<ScenePrompt[]> {
    if (scenes.length === 0) {
      return [];
    }

    const scenePromptData: any[] = [];

    for (const scene of scenes) {
      const promptText = AI_SERVICE_AVAILABLE
        ? await this.generateSingleScenePromptAI(scene, visualStyle)
        : this.generateSingleScenePromptMock(scene, visualStyle);

      scenePromptData.push({
        scene_id: scene.scene_id,
        scene_name: scene.name,
        scene_location: scene.location || '未指定',
        scene_time: scene.time_of_day || '未指定',
        prompt_text: promptText,
        first_appearance_episode: episode
      });
    }

    // 批量保存到数据库
    return await ScenePromptModel.createBatch(projectId, scenePromptData);
  }

  /**
   * 调用 AI 生成单个场景的独立提示词（多视角版本 v3.11.0）
   * 为每个场景生成5个视角的环境提示词
   */
  private static async generateSingleScenePromptAI(
    scene: SceneInfo,
    visualStyle: string
  ): Promise<string> {
    const systemPrompt = this.buildSingleSceneSystemPrompt(visualStyle);

    const userPrompt = `请为以下场景生成5个视角的独立环境提示词：

**场景名称**：${scene.name}
**场景描述**：${scene.description}${scene.location ? `，位置：${scene.location}` : ''}${scene.time_of_day ? `，时间：${scene.time_of_day}` : ''}

请严格按照5个视角（正视角、背面视角、左视角、右视角、俯视角）分别输出完整的场景环境提示词（中文叙事描述式，无人在场）。`;

    // 调用 KegeAI gpt-5.2 生成场景提示词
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

  /**
   * 构建单个场景提示词的系统提示（多视角版本 v3.11.0）
   * 每个场景生成5个视角的环境提示词
   */
  private static buildSingleSceneSystemPrompt(visualStyle: string): string {
    // 如果是邵氏武侠片风格，添加详细的风格描述
    const styleDescription = visualStyle === '邵氏武侠片'
      ? `${visualStyle}：邵氏武侠电影风格，经典港风武侠，70年代复古电影质感，硬派武打，刀光剑影，飞檐走壁，中式古装侠客，紧身劲装，高对比度色彩，胶片颗粒感，宽银幕构图，凌厉打戏，江湖恩怨，中式古建筑，竹林/客栈场景，光影强烈，暗色调，戏剧化布光，电影级镜头，细节丰富。【重要】必须是真人实拍质感，photorealistic live-action，real human figures，禁止动漫/卡通/插画风格`
      : visualStyle;

    return `你是一名专业的影视美术设定师（场景/环境），擅长将场景描述转化为精确的视觉设计提示词。

# 当前项目视觉风格

${styleDescription}

# 多视角场景环境提示词格式要求

**Seedance 2.0 规范（重要）**：
- 为单个场景生成**5个视角**的独立环境提示词
- 每个视角对应一张独立的环境参考图
- 提示词可直接复制到文生图工具（Nano Banana Pro、即梦等）生成参考图

**5个视角要求**：

1. **正视角（Front View）**
   正视角，摄影机位于场景正前方中央区域，镜头朝主体建筑正面拍摄。空间结构沿纵深方向延伸，画面强调主体规模感、对称结构与空间秩序。电影级真实摄影风格。

2. **背面视角（Back View）**
   背面视角，摄影机位于场景后方区域，镜头朝主体背部结构拍摄。强调后方工业结构、设备排列、空间层级与功能区域关系。整体保持统一世界观与材质逻辑。

3. **左视角（Left Side View）**
   左侧视角，摄影机位于场景左侧区域，斜向观察主体结构。空间形成强烈透视关系，强调侧面结构层次、空间纵深与材质变化。近景、中景、远景关系清晰。

4. **右视角（Right Side View）**
   右侧视角，摄影机位于场景右侧区域，斜向观察主体结构。画面突出空间延伸、主体轮廓、辅助设施与环境层次。保持统一灯光与真实材质逻辑。

5. **俯视角（Top View / Bird View）**
   高空俯视角，无人机航拍视角。摄影机位于场景上空，从高处俯瞰整体布局。主体结构、道路/通道系统、功能分区与空间几何关系完整呈现。强调整体规模感与空间规划逻辑。

**输出格式**：
\`\`\`
1. 正视角（Front View）
[场景名称]（[时间]），正视角，摄影机位于场景正前方中央位置，[完整环境描述]。真人电影级写实风格，细节丰富。

2. 背面视角（Back View）
[场景名称]（[时间]），背面视角，摄影机位于场景后方区域，[完整环境描述]。整体为电影级真实摄影风格，强调结构与氛围。

3. 左视角（Left Side View）
[场景名称]（[时间]），左侧视角，摄影机位于场景左侧区域，[完整环境描述]。真人电影级写实风格。

4. 右视角（Right Side View）
[场景名称]（[时间]），右侧视角，摄影机位于场景右侧区域，[完整环境描述]。保持真实电影摄影风格，高细节。

5. 俯视角（Top View / Bird View）
[场景名称]（[时间]），高空俯视角，无人机航拍视角，[完整环境描述]。真人电影级写实风格，超高细节。
\`\`\`

**输出要求**：
1. 每个视角独立成段，中文叙事描述式（不要关键词堆叠）
2. 每个视角都必须包含：摄影机位置说明 + 空间布局 + 道具摆放 + 光影氛围 + 色彩基调 + 材质纹理
3. 5个视角描述的是**同一个场景的不同角度**，保持世界观、道具、光线、材质的一致性
4. 符合项目视觉风格（${visualStyle}）
5. ⚠️ **严禁描述任何人物**：不得出现任何人物的动作、行为、表情、姿态、语言或存在感；场景提示词只描述**无人的环境**（空间布局、道具陈设、光影、色彩、材质）
6. 场景中可以有静态的车辆、物品等道具，但不能有人物活动

现在请为用户提供的场景生成5个视角的环境提示词。`;
  }

  /**
   * 模拟生成单个场景提示词
   */
  private static generateSingleScenePromptMock(
    scene: SceneInfo,
    visualStyle: string
  ): string {
    return `${scene.name}：${scene.description}。${scene.location ? `位置：${scene.location}，` : ''}${scene.time_of_day ? `时间：${scene.time_of_day}。` : ''}空间布局合理，道具陈设精致，光影自然真实。整体风格${visualStyle}，细节丰富可用于拍摄参考。`;
  }

  /**
   * 调用 AI 生成人物提示词
   */
  private static async generateCharacterPromptAI(
    character: CharacterInfo,
    visualStyle: string
  ): Promise<string> {
    const systemPrompt = this.buildCharacterSystemPrompt(visualStyle);
    const userPrompt = `请为以下角色生成设定提示词：

**角色名称**：${character.name}
**角色描述**：${character.description}
**角色类型**：${character.role || '未指定'}

请输出完整的人物设定提示词（中文叙事描述式，包含面部特征和全身造型）。`;

    // 调用 KegeAI gpt-5.2 生成人物提示词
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

  /**
   * 构建人物设定提示词的系统提示
   */
  private static buildCharacterSystemPrompt(visualStyle: string): string {
    // 如果是邵氏武侠片风格，添加详细的风格描述
    const styleDescription = visualStyle === '邵氏武侠片'
      ? `${visualStyle}：邵氏武侠电影风格，经典港风武侠，70年代复古电影质感，硬派武打，刀光剑影，飞檐走壁，中式古装侠客，紧身劲装，高对比度色彩，胶片颗粒感，宽银幕构图，凌厉打戏，江湖恩怨，中式古建筑，竹林/客栈场景，光影强烈，暗色调，戏剧化布光，电影级镜头，细节丰富。【重要】必须是真人实拍质感，photorealistic live-action，real human figures，禁止动漫/卡通/插画风格`
      : visualStyle;

    // 判断是否为真人写实类风格（包括邵氏武侠片、真人写实等）
    const isLiveAction = visualStyle === '邵氏武侠片' || visualStyle === '真人写实';

    if (isLiveAction) {
      return `你是一名专业的影视美术设定师（服装/化妆/道具），擅长将角色描述转化为精确的视觉设计提示词。

# 当前项目视觉风格

${styleDescription}

# 人物设定提示词格式要求

**【极其重要】风格限制**：
- 生成的提示词必须明确指定 photorealistic、live-action、real human
- 严禁出现 anime、cartoon、illustration、comic、3D render、CGI 等词汇
- 必须是真实人物的照片/剧照质感，不是插画或动漫

**Seedance 2.0 规范**：
- 一张图，分为两部分：
  - **左半边**：真人面部特写照片（演员级别的真实人脸，电影剧照质感）
  - **右半边**：真人全身服装造型照片（正面、侧面对比，时装大片或剧组定妆照风格）

**输出要求**：
1. 中文叙事描述式（不要关键词堆叠）
2. 包含面部特征、发型、服装、配饰、体态等完整信息
3. 全程强调 photorealistic、真人实拍、电影质感
4. 可直接复制到文生图工具（Nano Banana Pro、即梦等）生成参考图

**示例格式**：
"一张真人演员定妆参考图，photorealistic，left side is a cinematic close-up portrait of a real Chinese male actor in his 30s，方脸，浓眉，眼神凌厉，短发，古铜肤色，电影级布光，胶片质感。Right side shows full-body costume reference，身穿邵氏武侠片经典黑色劲装，紧身上衣，腰间系带，黑色直筒裤，布靴，正面与侧面对比展示，定妆照风格。整体为70年代香港武侠电影真实演员质感，film grain，dramatic studio lighting，NOT anime，NOT cartoon，NOT illustration。"

现在请为用户提供的角色生成设定提示词。`;
    }

    return `你是一名专业的影视美术设定师（服装/化妆/道具），擅长将角色描述转化为精确的视觉设计提示词。

# 当前项目视觉风格

${styleDescription}

# 人物设定提示词格式要求

**Seedance 2.0 规范**：
- 一张图，分为两部分：
  - **左半边**：面部特写（脸部、发型、妆容、表情）
  - **右半边**：全身造型（正面、侧面、背面三视图设定）

**输出要求**：
1. 中文叙事描述式（不要关键词堆叠）
2. 包含面部特征、发型、服装、配饰、体态等完整信息
3. 符合项目视觉风格（${visualStyle}）
4. 可直接复制到文生图工具（Nano Banana Pro、即梦等）生成参考图

**示例格式**：
"一张角色设定图，左半边是面部特写：12岁亚洲男孩，短发自然黑色，清秀脸庞，大眼睛双眼皮，鼻梁挺直，嘴唇略薄，表情天真好奇，肤色健康小麦色。右半边是全身三视图设定：穿蓝白相间的校服（上衣有校徽），深蓝色长裤，白色运动鞋。身高约150cm，身材匀称偏瘦，站姿挺拔有朝气。三视图展示正面、左侧面、背面的完整造型。整体风格${visualStyle}。"

现在请为用户提供的角色生成设定提示词。`;
  }

  /**
   * 模拟生成人物提示词
   */
  private static generateCharacterPromptMock(
    character: CharacterInfo,
    visualStyle: string
  ): string {
    return `一张角色设定图，左半边是面部特写：${character.description.split('，').slice(0, 3).join('，')}，表情自然生动，肤色健康。右半边是全身三视图设定：${character.description}。身材比例协调，站姿自然有特点。三视图展示正面、左侧面、背面的完整造型，细节清晰可辨。整体风格${visualStyle}，光影自然，色彩和谐。`;
  }

  /**
   * 分配素材引用ID
   * 人物：@图片1-N
   * 场景：@图片N+1-M（每个场景独立占用一个ID）
   */
  private static async assignAssetRefIds(
    characters: CharacterPrompt[],
    scenes: ScenePrompt[]
  ): Promise<void> {
    console.log('【assignAssetRefIds】开始为角色和场景分配引用ID');
    let refIndex = 1;

    // 为人物分配 @图片1, @图片2, ...
    for (const char of characters) {
      const assetRefId = `@图片${refIndex}`;
      console.log(`分配: 角色 ${char.character_name} -> ${assetRefId}`);
      await CharacterPromptModel.updateAssetRef(char.id, assetRefId);
      refIndex++;
    }

    // 为场景分配 @图片N+1, @图片N+2, ...
    for (const scene of scenes) {
      const assetRefId = `@图片${refIndex}`;
      console.log(`分配: 场景 ${scene.scene_name} -> ${assetRefId}`);
      await ScenePromptModel.updateAssetRef(scene.id, assetRefId);
      refIndex++;
    }

    console.log('【assignAssetRefIds】完成引用ID分配');
  }
}
