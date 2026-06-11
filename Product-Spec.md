# 炫彩智星AI短剧工作站 - 产品需求文档

**版本**：v3.13.0
**更新日期**：2026-05-19
**备份文件**：`炫彩智星ai短剧工作站-backup-20260121-211713.tar.gz` (112MB)

**产品定位**：基于AI的短剧分镜创作工作站

---

## 一、产品概述

炫彩智星AI短剧工作站是一款专业的AI辅助分镜创作工具，帮助创作者快速生成高质量的短剧分镜提示词和视频素材。

### 核心价值
- **提效**：从剧本到分镜提示词，自动化生成，节省90%时间
- **专业**：遵循影视分镜方法论，输出符合行业标准的提示词
- **灵活**：支持节点化工作流，可视化编辑，自由组合

---

## 二、核心功能模块

### 2.1 AI分镜对话窗口（v3.3.0新增）

**功能描述**
固定在画布左侧的AI对话窗口，支持用户输入剧本后自动生成分镜提示词。

**使用流程**
1. 用户在对话窗口输入剧本文本
2. 选择基本信息（视觉风格、目标媒介、画幅比例）
3. 点击"读取并生成"按钮
4. 系统自动执行三步生成：
   - 步骤1：节拍拆解（10个节拍 → 9个锚点）
   - 步骤2：Beat Board九宫格提示词（9个场景）
   - 步骤3：Sequence Board四宫格提示词（9组×4=36个场景）
5. 用户查看生成结果，复制或导出提示词

**输入参数**
- **剧本内容**：多行文本，支持梗概或完整剧本
- **视觉风格**：国漫/日漫/韩漫/3D CG/真人写实
- **目标媒介**：漫剧/短剧/电影/MV
- **画幅比例**：16:9横屏/9:16竖屏

**输出内容**
- **九宫格提示词**：包含9个场景的详细描述（剧情概述、角色一致性、视觉规范、场景拆解）
- **四宫格提示词**：包含9组×4格=36个场景的详细描述（起承转合结构、连贯性检查）

**交互特性**
- 折叠/展开：100px（折叠）↔ 400px（展开）
- 实时进度：显示3个步骤的执行状态和进度条
- 标签页切换：九宫格/四宫格提示词
- 复制/导出：一键复制到剪贴板或导出为Markdown文件

**稳定性与超时策略（新增）**
- 九宫格/四宫格/动态提示词生成可能耗时较长
- 前端到代理服务的请求超时统一提升到 **300秒**
- 后端代理到AI引擎的请求超时同步提升到 **300秒**
- 超时发生时返回明确错误信息，提示用户可重新发起生成

**错误恢复与暂停/重启功能（v3.5.0新增）**
- **暂停触发方式**：
  - 自动暂停：API错误、超时、网络异常时自动暂停生成
  - 手动暂停：用户点击"暂停生成"按钮主动暂停
- **状态保留机制**：
  - 保留已成功完成的步骤结果（步骤1成功→保留，步骤2失败→不保留）
  - 本地缓存剧本内容、选择参数、已生成数据
  - 刷新页面后失败状态清除，需重新生成
- **智能续传**：
  - 重启时自动检测上次失败位置
  - 从失败步骤继续执行（步骤2失败→从步骤2重跑，不重跑步骤1）
  - 如果步骤1失败，则完全重新开始
- **UI交互**：
  - 生成中显示"暂停生成"按钮（生成中状态可见）
  - 失败后显示"从断点重试"按钮（自动定位失败步骤）
  - 失败步骤显示红色标记+错误信息+重试图标
  - 支持单步重试：点击失败步骤直接重试该步
- **典型场景**：
  - 场景1：步骤2（九宫格）超时 → 自动暂停 → 保留步骤1（节拍拆解） → 点击"从断点重试" → 只重跑步骤2
  - 场景2：步骤3（四宫格）网络错误 → 自动暂停 → 保留步骤1+2 → 点击"重试步骤3" → 只重跑步骤3
  - 场景3：用户生成到步骤2时手动暂停 → 保留步骤1+2 → 随时点击"继续生成" → 从步骤3开始


---

### 2.2 节点化工作流

**节点类型**
1. **剧本节点**（SCRIPT）：输入剧本文本，AI解析角色和场景
2. **角色节点**（CHARACTER）：生成角色外观图，支持提示词模板
3. **场景节点**（SCENE）：生成场景图，支持提示词模板
4. **溶图节点**（BLEND）：融合角色和场景
5. **导演节点**（DIRECTOR）：调整镜头语言（角度、景别、光影）
6. **分镜节点**（STORYBOARD）：生成九宫格分镜图
7. **编辑节点**（IMAGE_EDIT）：裁切、调整图片
8. **超分节点**（SUPER_RES）：使用 gemini-3-pro-image-preview 进行图片清晰度提升（图生图模拟超分效果）
9. **细节重绘节点**（DETAIL_REFINE）：修复分镜图中的人脸崩坏和细节模糊（v3.4.0新增）
10. **上传下载节点**（UPLOAD）：上传到COS或下载到本地
11. **视频节点**（VIDEO）：图片转视频
12. **素材面板**（MATERIAL_PANEL）：素材管理面板
13. **多角度调整节点**（MULTI_ANGLE）：基于 Qwen Multiangle Camera 工作流改变图片角度和镜头
14. **地表最强节点**（SEEDANCE_MULTIMODAL）：Seedance 2.0 多模态参考生视频节点
15. **自有视频模型节点**（ZIYOU_VIDEO）：万相2.7 参考生视频节点（标签：真人模型）

**工作流特性**
- 拖拽连线：节点之间通过连线传递数据
- 批量并发：支持按节点分组的独立并发控制（每节点最多3个并发）
- 失败重试：失败格子显示红色标记，点击可重试
- 自动排列：展开面板横向优先布局，超出视口自动换行
- **多输出选择**（v3.6.0新增）：上传下载节点支持多输出选择，用户可指定将哪张图片传递给哪个下游节点

---

### 2.3 Seedance 2.0 四阶段专业分镜生成（v3.7.0新增，v3.9.0新增灵感对话，v3.11.0阶段重排，v3.12.0 AI 动作驱动结构，v3.13.0 提示词标准化与代码冗余清理）

**功能描述**
专业的四阶段分镜生成系统,按照行业标准流程,从剧本到最终分镜提示词,分步骤生成导演分析、服化道设计、分镜编写、故事分镜,每个阶段都包含业务审核和合规审核(故事分镜按整集统一审核)。

**v3.11.0 关键调整（阶段重排）**：
- 阶段顺序由「导演分析 → 服化道 → 故事分镜 → 分镜编写」反转为「导演分析 → 服化道 → 分镜编写 → 故事分镜」
- 故事分镜的生成依据从「导演分析的节拍清单」改为「分镜编写的节拍片段(segments)」
- 故事分镜由「整集合并一张 N 宫格」改为「每节拍一张分镜，每张格数 = 该节拍 segments 数量」
- 节拍数 = 故事分镜张数（例如10节拍生成10张故事分镜，每张格数随该节拍 segments 数量浮动）

**UI 布局（v3.11.0更新）**

```
┌────────────────────────────────────────────────────────┐
│  Seedance 2.0                                          │
│  四阶段专业分镜生成                        [灵感] ○     │
├────────────────────────────────────────────────────────┤
│                                                        │
│         [项目]    [新建项目]                            │
│                                                        │
│    [导演分析]  [服化道]  [分镜编写]  [故事分镜]          │
│                                                        │
└────────────────────────────────────────────────────────┘
```

- Tab 顺序固定为：导演分析 → 服化道 → 分镜编写 → 故事分镜（反转旧版顺序）
- 阶段卡片状态机 stages 数组与 StoryboardProject.current_stage 枚举值同步反转

- **"灵感"按钮位置**: 面板标题栏右侧,与"三阶段专业分镜生成"标题同行
- **按钮样式**: 圆形图标按钮(32×32px),Sparkles图标,深色半透明背景,悬停时变亮
- **点击行为**: 点击后在当前面板区域内展开流式对话窗口(不弹出新窗口,不离开当前面板)
- **对话窗口布局**: 占据面板主体区域,隐藏四个阶段按钮,顶部显示对话标题栏,底部为输入区

**灵感对话功能（v3.9.0新增）**

**功能定位**
在 Seedance 2.0 三阶段分镜生成流程中,为用户提供一个与 AI 进行流式对话的入口,用于:
- 发散运镜创意、画面风格、节奏把控等视觉灵感
- 讨论叙事创意、情感表达、镜头语言等专业问题
- 针对已有分镜提示词进行优化建议和头脑风暴
- 自由提问获取创作灵感,不限制话题范围

**使用流程**
1. 用户在 Seedance 2.0 面板中点击标题栏右侧的"灵感"按钮
2. 面板切换为流式对话模式,显示历史对话记录(如有)
3. 用户在底部输入框输入问题或想法
4. AI 以流式方式逐字输出回复,支持思考过程展示
5. 用户可继续追问,进行多轮对话
6. 点击"灵感"按钮或返回按钮,退出对话模式,回到三阶段面板

**对话窗口布局**

```
┌────────────────────────────────────────────────────────┐
│  ← 灵感对话                              [清空对话]    │
├────────────────────────────────────────────────────────┤
│                                                        │
│  [用户] 这个场景用什么样的运镜比较好？                  │
│                                                        │
│  [AI]   对于这个场景,我建议... (流式输出中...)          │
│                                                        │
│  [思考过程] (可选展开,显示AI的推理步骤)                 │
│                                                        │
│  (滚动区域,支持查看历史对话)                            │
│                                                        │
├────────────────────────────────────────────────────────┤
│  [输入框: 输入你的想法或问题...]        [发送]         │
└────────────────────────────────────────────────────────┘
```

**输入区域详细规格**
- **输入框**: 多行文本框(textarea),最小高度48px,最大高度120px,深色背景(bg-gray-800)
- placeholder: "输入你的想法或问题..."
- 圆角8px,灰色边框(border-gray-700),聚焦时蓝色边框
- 支持自动换行,超出最大高度时内部滚动
- 支持 Shift+Enter 换行,Enter 发送
- **发送按钮**: 圆形按钮(40×40px),蓝色背景(bg-blue-600),Send图标(16px),悬停时背景变深
- 输入框为空时发送按钮置灰不可点击

**消息气泡样式**
- **用户消息**: 右侧对齐,蓝色背景(bg-blue-600/30),圆角12px,内边距12px 16px,最大宽度70%
- **AI消息**: 左侧对齐,深灰色背景(bg-gray-800),圆角12px,内边距12px 16px,最大宽度80%
- **思考过程**: AI消息内部可折叠区域,默认收起,点击"显示思考过程"展开
  - 展开后显示浅灰色背景(bg-gray-700/50),圆角8px,等宽字体,12px字号
  - 思考过程用不同颜色文字区分(紫色text-purple-400)

**流式输出动画**
- AI回复时逐字显示,带打字机效果
- 输出过程中显示蓝色光标闪烁动画
- 输出完成后光标消失
- 思考过程在正式回答前显示,带"思考中..."标签和旋转Loader图标

**技术实现**

**AI 引擎配置**
- **API端点**: `POST https://api.kegeai.top/v1beta/models/gemini-3.1-pro-preview:streamGenerateContent`
- **模型**: gemini-3.1-pro-preview (KegeAI 代理的 Gemini 模型)
- **流式协议**: SSE (Server-Sent Events)
- **思考模式**: 启用 thinkingConfig (includeThoughts: true, thinkingBudget: 26240)
- **安全设置**: 所有安全类别设为 OFF/BLOCK_NONE,允许自由讨论创作内容

**请求体示例**
```json
{
  "contents": [
    {
      "parts": [{ "text": "用户输入的内容" }],
      "role": "user"
    }
  ],
  "systemInstruction": {
    "parts": [{
      "text": "你是一位专业的影视分镜师和导演助手。用户正在使用Seedance 2.0进行专业分镜创作。你的任务是帮助用户发散创意、讨论镜头语言、优化提示词。回答要专业、简洁、有建设性。"
    }],
    "role": "user"
  },
  "safetySettings": [
    { "category": "HARM_CATEGORY_HATE_SPEECH", "threshold": "OFF" },
    { "category": "HARM_CATEGORY_SEXUALLY_EXPLICIT", "threshold": "OFF" },
    { "category": "HARM_CATEGORY_HARASSMENT", "threshold": "OFF" },
    { "category": "HARM_CATEGORY_DANGEROUS_CONTENT", "threshold": "OFF" },
    { "category": "HARM_CATEGORY_CIVIC_INTEGRITY", "threshold": "BLOCK_NONE" }
  ],
  "tools": [],
  "generationConfig": {
    "temperature": 1,
    "topP": 1,
    "thinkingConfig": {
      "includeThoughts": true,
      "thinkingBudget": 26240
    }
  }
}
```

**流式响应处理**
- 前端使用 EventSource 或 fetch + ReadableStream 接收 SSE 流
- 解析 JSON 格式增量数据,提取 candidates[0].content.parts[].text
- 思考过程数据单独提取,存储在 messages 的 thought 字段中
- 实时更新对话区域,支持滚动跟随最新消息
- 错误处理:网络中断、API限流时显示友好提示,支持重试

**前后端架构**
- **前端**: SeedanceStoryboardPanel 组件新增灵感对话子组件
- **后端代理**: 通过现有 `/api/proxy/` 路由转发到 KegeAI API
- **Token管理**: 复用现有 tokenPool.ts Token池管理机制
- **对话历史**: 存储在组件 state 中,不持久化到数据库(刷新即清空)

**典型场景**

- **场景1: 运镜创意讨论**
  用户输入"办公室争吵这场戏,用什么运镜能增强紧张感？"
  AI回答建议:低角度仰拍强化压迫感、手持镜头模拟不安、推进镜头逐渐逼近

- **场景2: 提示词优化**
  用户粘贴已有提示词"你觉得这段提示词还有什么可以改进的？"
  AI分析提示词,给出具体修改建议

- **场景3: 自由创作讨论**
  用户"我在想这个反派角色的出场方式,你有什么建议？"
  AI从镜头语言、光影、节奏等角度给出专业建议

**核心流程**

1. **阶段一:导演分析**
   - 剧情拆解:将剧本按场次拆解,标注每场戏的核心动作、情绪转折
   - 导演讲戏:为每个节拍撰写导演指导意见(镜头角度、景别、节奏控制)
   - 人物场景清单:自动提取本集涉及的所有角色和场景,生成清单
   - **剧本片段标注（v3.7.2新增）**:为每个节拍标注对应的完整剧本片段原文（包含场景描述、动作、对白）,存储在 scriptSegment 字段中,供阶段三提取对白使用
   - 点数消耗:500点/集
   - 审核:业务审核 + 合规审核

2. **阶段二:服化道设计**
   - 人物设定:为每个角色生成详细的外观描述、服装道具提示词
   - 场景环境:为每个场景生成详细的环境描述、光线氛围提示词
   - 素材引用ID分配:为每个角色/场景分配唯一的 asset_ref_id,用于后续引用
   - 点数消耗:(人物数 + 场景数) × 100点
   - 审核:业务审核 + 合规审核
   - 依赖:必须先完成阶段一(导演分析)并通过审核

3. **阶段三:分镜编写（v3.11.0前置至故事分镜之前；v3.12.0 重构为「AI 动作驱动结构」；v3.13.0 提示词标准化与代码冗余清理）**

   ### 3.1 重构背景

   **v3.12.0 重构动因**：v3.7.x ~ v3.11.0 期间，分镜编写采用"电影摄影散文化"结构，单镜头同时包含九个槽位（景别+视角+机位+焦距+运镜+前景+主体+光影+音效）以及大量摄影修辞（丁达尔、浮尘、高光、玻璃反射、伦勃朗侧光、纸纤维压痕等），导致 Seedance 2.0 模型存在以下表现问题：

   - 人物动作不准确，运镜失控
   - 空间关系错误，镜头重点漂移
   - 人物表演混乱，AI 优先生成"氛围"而非"动作"
   - 全局风格被每镜重复污染，AI 忽略真正动作

   v3.12.0 将分镜编写提示词哲学从「电影摄影散文化」改造为「**AI 视频动作驱动结构**」。

   **v3.13.0 后续修正**：v3.12.0 上线后，仍存在三处与 `错误.md` 重构方案的不一致：

   1. **提示词头部未严格分层**：原标准样例将"参考@分镜图生成完整视频"导演意图声明与"全局风格段"混写在同一段落，未明确分隔
   2. **第一层全局约束缺失连续性条款**：未将"动作连续性、空间连续性、视线方向统一、光影统一、角色一致性"统一收编到第一层全局段
   3. **代码冗余**：`SeedancePromptService.ts` 第 575-841 行残留 v3.7.x 旧版 systemPrompt 与同名 `buildSeedanceUserPrompt` 重复函数（详见 5.3 节代码清理项）

   v3.13.0 在不改动 v3.12.0 三层结构与禁词清单的前提下，对**提示词文本模板**、**全局段构造规则**、**代码冗余**进行收口式修正。

   ### 3.2 核心原则（v3.12.0）

   **动作优先级 > 一切**。镜头必须优先保证：
   1. 人物动作稳定
   2. 空间关系稳定
   3. 视线方向稳定
   4. 运镜稳定
   5. 角色一致性稳定
   6. 情绪推进稳定

   **不**优先生成：光影氛围、空气感、材质感、修辞感。

   ### 3.3 三层结构（v3.12.0 强约束，v3.13.0 第一层细化）

   每个节拍的每个 segment（提示词片段）必须严格按三层组装，**层与层之间不得相互渗透**。

   **【第一层】全局风格（每个片段只写一次，v3.13.0 细分为 3 个固定子段）**

   v3.13.0 起，第一层由以下 3 个**固定顺序**子段组成，缺一不可：

   **子段 1.1：导演意图声明（v3.13.0 新增固定首段）**

   每个 segment 第一行**必须**为以下固定文本，由模板写死，不进入 AI 改写范围：

   ```
   参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
   保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。
   ```

   - 作用：把"五大连续性"约束从"散落各镜"提升为全集统一声明，避免 AI 在镜头层重复
   - 严禁：在镜头层（第三层）再次出现"动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率"等任意词

   **子段 1.2：全集风格段（由阶段一导演分析输出）**

   - 数据来源（决策 4 = C）：阶段一导演分析阶段新增 `global_style` 输出字段，由 AI 根据全集基调动态产出（不写死、不暴露给用户编辑）
   - 内容范围：
     - 风格定位（如"写实真人影视剧风格。现代现实主义电影镜头语言。"）
     - 全集统一光照基调（如"暖白自然光 + 柔和室内补光。整体色调克制压抑。"）
     - 全集统一约束（如"所有镜头保持统一色温与统一光影结构。"）
     - **全局音效氛围（决策 3 = B）**：将音效从镜头层升级到全局层，例如"全集整体安静，环境音以室内空调低频与远处隐约水声为底"
   - 严禁出现：丁达尔、浮尘、高光、光束穿透空气、玻璃反射、微尘漂浮等摄影修辞（这些只能作为全局氛围存在一次，且仅在确有必要时由导演分析阶段决定是否注入）

   **子段 1.3：生成声明（v3.13.0 新增固定尾段）**

   全集风格段之后**必须**追加以下固定文本，由模板写死：

   ```
   根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
   ```

   - 作用：明确告知模型这是"分镜脚本→视频"的生成任务，且区分音效/台词/背景音乐三类音频意图
   - 该行后紧跟第二层【角色绑定】，无空行

   **【第二层】角色/场景绑定（每个片段只写一次）**

   固定格式：
   ```
   【角色绑定】
   @图片1 = 陆沉
   @图片3 = 方宏

   【场景绑定】
   @图片7 = 潜水俱乐部办公室

   所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。
   ```

   - 数据来源：阶段二服化道设计阶段的 `asset_ref_id` 映射
   - 禁止重复：第三层镜头中不得再次出现角色一致性约束

   **【第三层】镜头层（每个 △ 镜头只保留 5 大核心槽位）**

   每个 △ 镜头**只允许**保留：

   | 槽位 | 说明 | 示例 |
   |------|------|------|
   | 景别 | 全景 / 中景 / 近景 / 特写 | △特写 |
   | 镜头运动（焦距+运镜） | 焦段 + 运镜方式 | 85mm镜头，静止 / 35mm镜头，缓慢后拉 |
   | 主体动作 | @角色 + 一个核心动作（动作几何化） | @陆沉 用右手按住协议边缘，将协议沿桌面缓慢推向对面 |
   | 空间方向 | 必须明确"向画面深处 / 远离摄影机 / 始终背对镜头"等可视化方向 | 推向对面（远离主体）/ 视线停在协议上 |
   | 情绪动作 | 简短的情绪状态副词 | 动作稳定克制 / 保持平静沉稳 |

   **可选保留**：
   - 视角（仰拍/俯拍/平视/过肩）—— **保留但不强制（决策 2 = B）**，仅在特殊镜头需要时出现，**不**进入 5 大核心槽位的硬约束
   - 特殊音效（如关键道具声、台词触发的环境音）—— 仅在该镜头确有动作驱动音效时尾部加一句（如"纸张摩擦桌面发出轻响"）；常规环境音由全局层统一承担

   ### 3.4 禁词清单（v3.12.0 硬过滤）

   服务端在 AI 返回后做正则二次校验（决策 5 = B：AI 文字约束 + 服务端正则二次过滤），命中以下任意词则**剥离/打回重生成**：

   **A. 灯光文学（禁）**：丁达尔、丁达尔效应、可见光束、浮尘、悬浮微尘、漂浮颗粒、高光、表带高光、光束穿透空气、玻璃反射、玻璃拉丝反射、伦勃朗侧光、空气浮尘

   **B. 材质文学（禁）**：纸纤维、纸纤维压痕、指腹纹理、玻璃拉丝、面料反光、西装面料反光、袖口干净利落（细节文学）

   **C. 影视修辞（禁）**：暗流涌动、带刺感、压迫式暖调、冷峻氛围、剑拔弩张（AI 无法稳定理解的抽象修辞）

   **D. 模糊空间词（禁）**：向右移动、向左移动、转过去、跑开、走开

   **必须使用的空间替代说法**：
   - 向画面深处移动
   - 向远离摄影机方向移动
   - 人物逐渐变小
   - 人物始终背对镜头（配合明确可视锚点）

   ### 3.5 一镜一核心动作（v3.12.0 强约束）

   - **正确**：`推协议`
   - **错误**：`推协议 + 光影 + 空气 + 表情 + 高光 + 微尘`
   - 服务端二次校验：单 △ 镜头主体动作槽位中检测到 ≥2 个并列动作动词（"且/同时/又/一边…一边…"等连接词）时打回重生成

   ### 3.6 旧版数据策略（决策 1 = B）

   - **全量覆盖**：旧项目分镜编写数据**不**做兼容标签、**不**显示"v3.11 旧版"提醒
   - 新生成统一走 v3.12.0 新结构
   - 旧项目重新生成阶段三时直接覆盖原 `seedance_prompts` 记录，按新结构输出
   - 数据库 schema 不变（仅 `segments[].prompt` 文本内容形式变更）

   ### 3.7 标准样例（v3.13.0 正式参考，严格三层分隔）

   以下为分镜编写阶段每个 segment 必须遵循的最终结构样例（与 `错误.md:259-284` 一致，并按 v3.13.0 第一层三子段细化）：

   ```txt
   参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
   保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

   写实真人影视剧风格。现代现实主义电影镜头语言。
   暖白自然光 + 柔和室内补光。整体色调克制压抑。
   所有镜头保持统一色温与统一光影结构。

   根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
   【角色绑定】
   @图片1 = 陆沉
   @图片3 = 方宏
   【场景绑定】
   @图片7 = 潜水俱乐部办公室
   所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

   △特写，85mm镜头，静止。
   @陆沉 用右手按住协议边缘，
   将协议沿桌面缓慢推向对面。
   动作稳定克制。
   纸张摩擦桌面发出轻响。

   △中景，35mm镜头，缓慢后拉。
   @陆沉 坐姿挺直，
   视线停在协议上。
   @方宏 坐在对面，
   保持平静沉稳。
   办公室安静，
   远处隐约传来水声。
   ```

   **结构分隔规则（v3.13.0）**：
   - 子段 1.1（导演意图）与子段 1.2（全集风格）之间空一行
   - 子段 1.2（全集风格）与子段 1.3（生成声明）之间空一行
   - 子段 1.3（生成声明）与第二层【角色绑定】**紧贴**（无空行）
   - 第二层"角色一致性约束行"与第三层第一个 △ 之间空一行
   - 第三层每个 △ 之间空一行

   ### 3.8 保留沿用 v3.11.0 / v3.7.x 行为

   - **Seedance 2.0 提示词生成**：为每个节拍生成 1-3 个提示词片段（AI 根据节拍复杂度智能决定）
     - 智能拆分：最少 1 段，最多 3 段
     - 数据结构：每个节拍返回 segments 数组，每段包含 segmentIndex 和 prompt
   - **自动引用语法**：使用 `@角色名` `@图片N` 语法引用服化道设计的 asset_ref_id
   - **对白智能嵌入（v3.7.3沿用）**：AI 读取阶段一的 scriptSegment 字段，智能决定在哪个片段嵌入哪句对白
     - 对白格式：保留"角色名:台词"完整格式，直接嵌入镜头描述
     - 无对白场景：纯动作节拍则不添加对白
   - **严格镜头衔接逻辑（v3.7.4沿用，v3.12.0强化"空间方向连续性"）**：
     - 时间顺序连贯：禁止时间跳跃 / 倒叙
     - 镜头衔接流畅：远→中→近→特 合理过渡，禁止"远→特→远"断层式跳跃
     - **v3.12.0新增**：相邻片段必须满足"空间方向连续"——上一片段的人物朝向 / 镜头朝向必须与下一片段衔接
   - **点数消耗**：节拍数 × 50点
   - **审核**：业务审核 + 合规审核
   - **依赖**：必须先完成阶段二（服化道设计）并通过审核

   ### 3.9 代码层冗余清理（v3.13.0）

   `SeedancePromptService.ts` 在 v3.12.0 提示词重构时，新版 `buildSeedanceUserPrompt`（行 511-574）与旧版同名函数（行 790-841）以及一段 Markdown 裸文本（行 575-781）并存。v3.13.0 必须执行以下清理：

   1. **删除行 575-841 全部内容**（属于不可达死代码）：
      - 行 575-781：v3.7.6 旧版 systemPrompt 残留（裸 Markdown 写在类体内，TS 编译应已报错或被静态忽略）
      - 行 784-841：与行 511 同名的 `buildSeedanceUserPrompt` 重复声明
   2. **保留**：行 1-574 的 v3.12.0 新版逻辑 + 行 843-903 的 `parseSeedanceSegments`
   3. **新版 `buildSeedanceUserPrompt` 内嵌 v3.13.0 第一层 3 子段拼接**：
      - 模板写死 1.1 导演意图声明与 1.3 生成声明
      - 注入位置仅为 1.2 全集风格段（来自阶段一 `global_style`）
   4. **Mock 路径同步更新**：`generateBeatSegmentsMock`（行 301-349）按 3.7 节新样例的三层分隔规则重写文本拼接顺序

   ### 3.10 v3.13.0 校验用例（基于错误.md 七大章节）

   | 用例 | 输入特征 | 期望命中 |
   |------|----------|----------|
   | C1 | 镜头层包含"丁达尔" | 灯光禁词命中 → 重试/剥离 |
   | C2 | 镜头层包含"纸纤维压痕" | 材质禁词命中 → 重试/剥离 |
   | C3 | 镜头层包含"暗流涌动" | 修辞禁词命中 → 重试/剥离 |
   | C4 | 镜头层包含"向右移动" | 模糊空间词命中 → 重试/剥离 |
   | C5 | 单 △ 出现"且"或"同时" | 一镜多动作命中 → 重试/剥离 |
   | C6 | 第一层缺少"参考@分镜图生成完整视频" | 模板拼装失败 → 服务端日志告警 |
   | C7 | 第一层缺少"根据以下分镜头脚本生成视频" | 模板拼装失败 → 服务端日志告警 |

4. **阶段四:故事分镜（v3.11.0重构：从原阶段2.5整集合并 → 按节拍逐张生成）**
   - **生成粒度**：每节拍生成 1 张故事分镜，**节拍数 = 故事分镜张数**
   - **每张格数**：等于该节拍在阶段三产出的 `segments` 数量（segments 1 段 → 1 格；2 段 → 2 格；3 段 → 3 格）
   - **输入数据源（v3.11.0调整）**：
     - 主输入：阶段三 `SeedancePrompt[]`（按 beatIndex 取该节拍 segments 数组，每段 prompt 文本）
     - 辅助输入：阶段二服化道设计（CharacterPrompt 与 ScenePrompt，用于补充人物外观、场景质感的视觉细节）
     - **不再读取**：阶段一导演分析的 director_notes（避免重复引入导演讲戏内容）
   - **生成原则**：
     - 故事分镜是分镜编写的"画面化叙事化重写"，每段 prompt 对应一格分镜叙事
     - 复用分镜编写中已嵌入的对白、镜头类型、引用语法等核心要素
     - 服化道设计仅用于补全人物服装质感、场景空间细节，不引入新情节
   - **输出格式**：每张分镜文本独立保存，前端按节拍排序逐张展示，可独立点击查看与下载
   - **审核（整集统一）**：业务审核 + 合规审核针对该集所有节拍故事分镜一次性审核（all-pass 才算通过；任一节拍命中合规问题，整集打回重生成）
   - **点数消耗**：节拍数 × 30点（按节拍数线性计费，与故事分镜张数同步）
   - **依赖**：必须先完成阶段三（分镜编写）并通过审核

**使用流程**

1. 创建项目:输入项目名称、上传剧本文件(支持多集)
2. 选择集数:从项目列表选择要生成的集数
3. 点击节点:打开四阶段分镜生成窗口
4. 按顺序执行四个阶段:
   - 导演分析 → 服化道设计 → 分镜编写 → 故事分镜（v3.11.0顺序）
   - 每个阶段完成后显示审核结果
   - 必须通过审核才能进入下一阶段

**历史记录检测与智能展示（v3.7.1新增，v3.11.0扩展）**

- **检测逻辑**:
  - 阶段一:检查数据库中是否存在该项目+集数的导演分析记录
  - 阶段二:检查该集涉及的所有角色和场景是否都已生成提示词
  - 阶段三:检查数据库中是否存在该项目+集数的分镜编写记录
  - 阶段四（v3.11.0新）:检查 `storyboard_grids` 表中是否存在该项目+集数的"按节拍记录"（标识字段 `is_per_beat = true`）
- **智能展示**:
  - 有历史记录:直接返回并展示,不重新生成,不扣除点数
  - 无历史记录:执行生成逻辑,扣除对应点数
  - 部分生成(仅阶段二):已生成的角色/场景直接展示,缺失的补生成
- **v3.11.0 旧版数据兼容（只读展示）**：
  - 旧项目阶段2.5"整集一张N宫格"数据（`is_per_beat IS NULL OR false`）保留为只读展示
  - 打开旧项目时，故事分镜阶段卡片显示"旧版数据，仅供查看"标签
  - 旧项目**不允许重新生成故事分镜**（避免新旧数据结构混合），用户必须新建项目走新流程
  - 旧项目其他阶段（导演分析/服化道/分镜编写）功能不受影响
- **刷新页面后仍保留历史记录**:数据持久化存储在 PostgreSQL 数据库中
- **重新生成按钮**:
  - 每个阶段都显示"重新生成"按钮（旧项目的故事分镜阶段除外）
  - 点击后删除旧数据,重新执行生成逻辑,重新扣除点数
  - 重新生成时提示用户确认,避免误操作

**数据存储**

- **导演分析**: `director_analyses` 表,按 (project_id + episode) 存储
  - **节拍数据结构（v3.7.2更新）**:每个节拍的 JSON 数据包含以下字段：
    - `beatIndex`: 节拍序号（1-10）
    - `coreAction`: 核心动作描述
    - `emotionalShift`: 情绪转折描述
    - `directorNotes`: 导演指导意见（镜头角度、景别、节奏控制）
    - `scriptSegment`: **(v3.7.2新增)** 完整剧本片段原文（包含该节拍对应的场景描述、动作、对白）,供阶段三提取对白使用
- **人物提示词**: `character_prompts` 表,按 (project_id + character_id) 存储
- **场景提示词**: `scene_prompts` 表,按 (project_id + scene_id) 存储
- **分镜提示词**: `seedance_prompts` 表,按 (project_id + episode) 存储
  - **节拍片段数据结构（v3.7.4更新）**:每个节拍的 JSON 数据包含以下字段：
    - `beatIndex`: 节拍序号（1-10）
    - `segments`: 提示词片段数组（1-3 段，由 AI 根据节拍复杂度智能决定）,每段包含：
      - `segmentIndex`: 片段序号（1-3）
      - `prompt`: 完整的分镜提示词（包含 @引用语法、对白、镜头描述、镜头类型）
- **故事分镜（v3.11.0重构）**: `storyboard_grids` 表保留，扩展以下字段以支持按节拍存储：
  - **新增字段**：
    - `beat_id` VARCHAR(50) NULL：节拍标识（旧版整集一张时为 NULL；新版按节拍存储时与 `seedance_prompts.prompts_json[].beatIndex` 对应）
    - `beat_index` INT NULL：节拍序号（用于排序，与 beat_id 配合使用）
    - `segments_count` INT NULL：该节拍 segments 数量（即该张分镜的格数）
    - `is_per_beat` BOOLEAN NOT NULL DEFAULT false：是否为新版按节拍数据（true=v3.11.0新版；false=v3.7.x旧版整集合并）
    - `source_segments_json` JSONB NULL：该节拍来自分镜编写的 segments 快照（用于追溯生成依据）
  - **约束调整**：
    - 原 `grid_count CHECK (grid_count IN (9, 16, 32))` 放宽为 `CHECK (grid_count BETWEEN 1 AND 32)`，允许新版每节拍 1-3 格
    - 复合唯一约束新增 `(project_id, episode, beat_id)` 组合（仅 is_per_beat=true 时生效）
  - **存储模式**：
    - 旧版（is_per_beat=false）：每个 (project_id, episode) 对应 1 行（整集一张）
    - 新版（is_per_beat=true）：每个 (project_id, episode) 对应 N 行（N=节拍数），按 beat_index 排序
- **审核日志**: `review_logs` 表,记录每个阶段的审核历史

**UI 交互规范**

- 窗口位置:打开节点后显示在节点内部或弹出对话框
- 三个阶段卡片:纵向排列,每个阶段显示标题、描述、状态、按钮
- 状态显示:
  - 未开始:显示"开始XX"按钮(灰色)
  - 生成中:显示进度条和"生成中..."文字
  - 已完成:显示绿色对勾 + "查看结果"按钮 + "重新生成"按钮
  - 已有历史记录:显示蓝色图标 + "查看已生成内容"按钮 + "重新生成"按钮
  - 审核不通过:显示红色叉号 + 审核反馈 + "重新生成"按钮
- 依赖关系:未通过审核时,下一阶段的按钮置灰不可点击

**API 端点**

- `POST /api/storyboard/projects` - 创建项目
- `GET /api/storyboard/projects` - 获取项目列表
- `GET /api/storyboard/projects/:id` - 获取项目详情
- `PUT /api/storyboard/projects/:id` - 更新项目信息
- `DELETE /api/storyboard/projects/:id` - 删除项目
- `DELETE /api/storyboard/projects/:id/generated-data` - 清除项目生成数据
- `POST /api/storyboard/projects/:id/director-analysis` - 生成导演分析(自动检测历史记录)
- `GET /api/storyboard/projects/:id/director-analysis/:episode` - 获取导演分析
- `PUT /api/storyboard/projects/:id/director-analysis/:analysisId` - 更新导演分析
- `POST /api/storyboard/projects/:id/art-design` - 生成服化道设计(自动检测历史记录)
- `GET /api/storyboard/projects/:id/characters` - 获取人物列表
- `GET /api/storyboard/projects/:id/scenes` - 获取场景列表
- `PUT /api/storyboard/projects/:id/characters/:charId` - 更新角色设计
- `PUT /api/storyboard/projects/:id/scenes/:sceneId` - 更新场景设计
- `POST /api/storyboard/projects/:id/seedance-prompts` - 生成分镜提示词(自动检测历史记录)
- `GET /api/storyboard/projects/:id/seedance-prompts/:episode` - 获取分镜提示词
- `PUT /api/storyboard/projects/:id/seedance-prompts/:promptId` - 更新分镜提示词
- `POST /api/storyboard/projects/:id/review` - 运行业务/合规审核
- `GET /api/storyboard/projects/:id/review-logs` - 获取审核历史
- `GET /api/storyboard/projects/:id/export/:episode` - 导出集数
- `POST /api/storyboard/projects/:id/director-analysis?force=true` - 强制重新生成导演分析
- `POST /api/storyboard/projects/:id/art-design?force=true` - 强制重新生成服化道设计
- `POST /api/storyboard/projects/:id/seedance-prompts?force=true` - 强制重新生成分镜提示词

**典型场景**

- **场景1:首次生成**
  用户创建项目 → 上传剧本 → 选择集数 → 打开节点 → 依次完成三个阶段 → 获得完整分镜提示词

- **场景2:查看历史记录**
  用户打开之前生成过的项目+集数 → 系统检测到历史记录 → 直接展示三个阶段的已生成内容 → 不扣点数

- **场景3:修改后重新生成**
  用户查看历史记录 → 发现某个阶段不满意 → 点击该阶段的"重新生成"按钮 → 确认后删除旧数据 → 重新生成并扣点数

---

### 2.4 细节重绘节点（v3.4.0新增）

**功能描述**
基于云端 ComfyUI 工作流的细节修复节点，解决分镜图中多人图像导致的人脸崩坏和细节模糊问题。

**使用流程**
1. 从上游节点接收输入图片（通常在超分节点之后）
2. 选择修复强度（轻度/中度/重度）
3. 点击"开始修复"按钮
4. 系统创建渲染任务，提交到云端 GPU 平台
5. 前端轮询任务状态，显示进度
6. 任务完成后，显示修复后的图片
7. 可连线到下游节点继续处理

**输入参数**
- **输入图片**：从上游节点传递的图片（COS Key）
- **修复强度**：
  - 轻度修复：denoise=0.3，适合轻微模糊
  - 中度修复：denoise=0.5，适合常规人脸崩坏（默认）
  - 重度修复：denoise=0.7，适合严重质量问题

**输出内容**
- **修复后图片**：保存到 COS，返回签名 URL

**UI 显示规范**（v3.4.1新增）
- **输入图片缩略图**：
  - 位置：节点卡片外部左上角，像角标一样贴在卡片上
  - 尺寸：120×120px
  - 样式：圆角8px，边框2px（灰色或蓝色），轻微阴影效果
  - 显示内容：从上游节点接收的输入图片
  - 绝对定位：relative to 节点容器，left: -60px, top: -60px
- **输出图片显示**：
  - 位置：节点画面预览框中心，占据主要区域
  - 显示内容：修复后的完整图片
  - 样式：参考溶图节点，完整填充预览框（object-fit: cover 或 contain）
  - 占位符：未修复时显示灰色 Image 图标(40px) + "等待画面"灰色大写文字
- **参考风格**：溶图节点（输入图片缩略图 + 输出图片主显示）

**技术实现**
- **云端平台**：RunningHub + ComfyUI
- **工作流模板**：wan 2.2 超强细节重绘
- **存储**：腾讯云 COS
- **任务管理**：PostgreSQL render_tasks 表
- **状态轮询**：前端每 2 秒查询任务状态

**状态流转**
```
queued（排队中）
  ↓
submitted（已提交到云端）
  ↓
running（云端处理中）
  ↓
uploading（上传结果中）
  ↓
succeeded（完成）

失败/取消分支：
任何状态 → failed（失败）
任何状态 → cancelled（已取消）
```

**状态转换规则**：
- queued → submitted：轮询器检测到并发闸门允许，调用 RunningHub submitTask() 成功后写入 engine_job_id
- submitted → running：RunningHub 返回任务开始执行
- running → uploading：RunningHub 返回任务完成，开始下载输出
- uploading → succeeded：输出上传到 COS 完成
- 任何状态 → failed：发生不可恢复错误或超时回收
- 任何状态 → cancelled：用户取消（若 RunningHub 支持）

**前端展示映射**：
前端卡片根据数据库状态（小写）映射为友好文案：
- `queued`：排队中...
- `submitted`：已提交到云端
- `running`：处理中（X%）
- `uploading`：上传结果中...
- `succeeded`：完成
- `failed`：失败（展示 errorMessage + "重试"按钮）
- `cancelled`：已取消

**并发控制**
- 全局最多 10 个任务同时运行
- 单用户最多 2 个任务同时运行
- IO（下载上传）最多 3 个并发
- 超出限制自动排队

**可靠性保障**
- 幂等性：支持 idempotencyKey 防止重复提交
- 超时回收：任务超过 10 分钟自动标记失败
- 失败重试：点击"重试"按钮重新创建任务
- 刷新恢复：任务状态保存在数据库，刷新页面后可恢复

**典型场景**
- 场景1：九宫格分镜中包含多人，人脸崩坏 → 使用中度修复
- 场景2：超分后细节模糊 → 使用轻度修复
- 场景3：低质量输入图片 → 使用重度修复

---

### 2.5 邀请码注册系统（v3.8.0新增）

**功能描述**
基于邀请码的用户注册系统，管理员生成邀请码并分发给用户，用户使用邀请码注册后直接激活账户，无需等待管理员审批。

**核心特性**
- **邀请码格式**：8位大写字母+数字随机组合（例如：`ABCD1234`）
- **使用次数控制**：管理员生成时指定使用次数（可重复使用）
- **赠送点数**：管理员生成时指定赠送点数，默认50000点
- **永久有效**：邀请码无过期时间限制
- **即时激活**：用邀请码注册的用户直接激活（`status='active'`），无需审批

**注册流程对比**

| 注册方式 | 流程 | 账户状态 | 赠送点数 |
|---------|------|---------|---------|
| **邀请码注册** | 输入邮箱、密码、用户名、邀请码 → 验证邀请码 → 注册成功 → 立即可登录 | `active` | 邀请码指定的点数 |
| **无邀请码注册** | 输入邮箱、密码、用户名 → 注册成功 → 等待审批 → 管理员审批后可登录 | `reviewing` | 系统默认点数 |

**管理员功能**

**生成邀请码**（AdminPanel → 邀请码管理标签页）：
- 设置使用次数（必填，例如：10次）
- 设置赠送点数（默认50000点）
- 添加备注（可选，例如："给张三的邀请码"）
- 点击"生成"按钮，系统自动生成8位随机邀请码

**邀请码列表**：
- 显示字段：邀请码、创建时间、使用次数/剩余次数、赠送点数、备注、状态（有效/已用完/已禁用）
- 操作按钮：查看使用记录、禁用、删除

**使用记录**：
- 显示字段：使用者邮箱、使用者用户名、注册时间、获得点数
- 支持按邀请码筛选

**数据存储**

**invitation_codes 表**：
```sql
CREATE TABLE invitation_codes (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(8) UNIQUE NOT NULL,           -- 邀请码（8位大写字母+数字）
  created_by BIGINT NOT NULL REFERENCES users(id),  -- 创建者（管理员ID）
  max_uses INTEGER NOT NULL,                 -- 最大使用次数
  used_count INTEGER DEFAULT 0,              -- 已使用次数
  bonus_points INTEGER DEFAULT 50000,        -- 赠送点数
  note TEXT,                                 -- 备注
  status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_invitation_codes_status ON invitation_codes(status);
CREATE INDEX idx_invitation_codes_created_by ON invitation_codes(created_by);
```

**invitation_code_usage 表**（使用记录）：
```sql
CREATE TABLE invitation_code_usage (
  id BIGSERIAL PRIMARY KEY,
  code_id BIGINT NOT NULL REFERENCES invitation_codes(id),
  user_id BIGINT NOT NULL REFERENCES users(id),
  used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_invitation_code_usage_code ON invitation_code_usage(code_id);
CREATE INDEX idx_invitation_code_usage_user ON invitation_code_usage(user_id);
```

**API 端点**

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/auth/register` | 用户注册（支持邀请码参数） | 公开 |
| POST | `/api/admin/invitation-codes` | 生成邀请码 | 管理员 |
| GET | `/api/admin/invitation-codes` | 获取邀请码列表 | 管理员 |
| GET | `/api/admin/invitation-codes/:id/usage` | 获取邀请码使用记录 | 管理员 |
| PUT | `/api/admin/invitation-codes/:id/disable` | 禁用邀请码 | 管理员 |
| DELETE | `/api/admin/invitation-codes/:id` | 删除邀请码 | 管理员 |

**典型场景**

**场景1：管理员生成邀请码**
1. 管理员登录后台 → 进入"邀请码管理"标签页
2. 点击"生成邀请码"按钮
3. 设置使用次数：10次
4. 设置赠送点数：50000点
5. 添加备注："给合作伙伴的邀请码"
6. 点击"生成" → 系统生成邀请码 `ABCD1234`
7. 管理员复制邀请码并分发给用户

**场景2：用户使用邀请码注册**
1. 用户打开注册页面
2. 输入邮箱、密码、用户名
3. 输入邀请码：`ABCD1234`
4. 点击"注册" → 系统验证邀请码有效
5. 注册成功，账户状态为 `active`，自动充值50000点
6. 用户立即可以登录使用系统

**场景3：用户无邀请码注册**
1. 用户打开注册页面
2. 输入邮箱、密码、用户名
3. 不填写邀请码（或邀请码字段为空）
4. 点击"注册" → 注册成功，账户状态为 `reviewing`
5. 用户尝试登录 → 提示"账户审核中，请获取邀请码或联系管理员"
6. 管理员审批后，用户才能登录

---

### 2.6 地表最强节点权限控制（v3.8.0新增）

**功能描述**
管理员可以控制单个用户是否有权限使用"地表最强节点"（`SEEDANCE_MULTIMODAL` 类型，Seedance 2.0 多模态参考生视频节点）。

**节点信息**
- **节点类型**：`SEEDANCE_MULTIMODAL`
- **节点名称**：地表最强
- **功能**：使用火山引擎 doubao-seedance-2-0 模型，基于多张参考图（最多9张）生成高质量视频
- **点数消耗**：2000点/次

**权限控制逻辑**
- **默认状态**：所有用户默认**不能使用**地表最强节点
- **开通权限**：管理员在用户列表中手动为某个用户开通权限
- **禁用权限**：管理员可以随时禁用某个用户的权限

**管理员操作**

**位置**：AdminPanel → 用户管理标签页

**用户列表显示**：
- 每个用户旁边显示"地表最强节点"权限状态：
  - ✅ 已开通（绿色）
  - ❌ 未开通（灰色）

**操作按钮**：
- 未开通用户：显示"开通地表最强"按钮（蓝色）
- 已开通用户：显示"禁用地表最强"按钮（红色）

**前端权限检查**

**NodeCard.tsx 中的检查逻辑**：
```typescript
// 地表最强节点：检查用户权限
if (node.type === NodeType.SEEDANCE_MULTIMODAL) {
  const user = getCurrentUser();
  const hasSeedancePermission = user?.premium_features?.seedance_enabled === true;

  if (!hasSeedancePermission) {
    alert('您没有权限使用地表最强节点，请联系管理员开通');
    return;
  }

  // 继续执行生成逻辑...
}
```

**数据存储**

**users 表新增字段**：
```sql
ALTER TABLE users ADD COLUMN premium_features JSONB DEFAULT '{}';
```

**premium_features 字段结构**：
```json
{
  "seedance_enabled": true,  // 地表最强节点权限
  // 未来可扩展其他高级功能权限
}
```

**API 端点**

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/admin/users/:id/toggle-seedance` | 开通/禁用地表最强节点权限 | 管理员 |
| GET | `/api/auth/me` | 获取当前用户信息（包含 premium_features） | 已登录用户 |

**典型场景**

**场景1：管理员开通权限**
1. 管理员登录后台 → 进入"用户管理"标签页
2. 找到目标用户（例如：user@example.com）
3. 点击"开通地表最强"按钮
4. 系统更新用户的 `premium_features.seedance_enabled = true`
5. 用户刷新页面后，可以使用地表最强节点

**场景2：用户尝试使用节点（无权限）**
1. 用户在画布中创建地表最强节点
2. 上传参考图片，填写提示词
3. 点击"生成视频"按钮
4. 系统检查权限 → 发现 `premium_features.seedance_enabled !== true`
5. 弹出提示："您没有权限使用地表最强节点，请联系管理员开通"
6. 生成操作被阻止

**场景3：用户使用节点（有权限）**
1. 管理员已为用户开通权限
2. 用户在画布中创建地表最强节点
3. 上传参考图片，填写提示词
4. 点击"生成视频"按钮
5. 系统检查权限 → 通过
6. 扣除2000点，提交任务到火山引擎
7. 等待3-5分钟，生成视频完成

---

### 2.7 AI引擎集成

**支持的AI引擎**
- **KegeAI**：文生图、图生图、图生视频（聚合多种模型）
- **Volcano**：文生图、图生视频（字节跳动）
- **MiniMax**：图生视频（海螺视频）
- **Pollo**：图生视频（聚合平台）

**AI能力配置**
- 模型选择：每个节点可独立选择AI引擎和模型
- 参数调整：支持调整生成参数（尺寸、风格、种子等）
- 批量生成：支持一次生成多张图片或多个视频

---

## 三、技术架构

### 3.0 防抖与限流机制（v3.6.1新增）

**设计目标**：彻底解决429报错（请求频率过高），大幅降低服务器压力

**核心原则**：
- 视觉渲染层（UI层面）：绝对不加任何防抖或节流，立即响应用户操作
- API请求层：加防抖延迟，减少实际请求频率
- 用户体验：点击按钮后立即禁用按钮、显示loading，但实际请求延迟发送

**实施方案**：

| 功能模块 | 防抖延迟 | 实施位置 | UI响应 |
|---------|---------|---------|--------|
| **工作流自动保存** | 500ms | Workspace.tsx saveToLocalStorage() | 无UI反馈（后台静默保存） |
| **AI图片生成请求** | 300ms | unifiedAIService.ts generateImage() | 立即禁用按钮 + 显示loading |
| **AI视频生成请求** | 300ms | unifiedAIService.ts generateVideo() | 立即禁用按钮 + 显示loading |
| **分镜展开批量任务** | 不加防抖 | 保持现有批量并发逻辑 | 立即显示任务队列状态 |
| **云渲染任务提交** | 不加防抖 | 已有并发控制闸门 | 立即显示任务状态 |

**技术细节**：

1. **工作流自动保存防抖**
   - 触发时机：节点移动、参数修改、连线创建/删除、节点创建/删除
   - 防抖逻辑：用户停止操作500ms后才保存
   - 实现方式：使用useCallback + setTimeout + clearTimeout
   - 避免问题：快速拖拽10次节点，最终只保存1次（最后的位置）

2. **AI请求防抖**
   - 触发时机：用户点击"生成"按钮
   - 防抖逻辑：点击后立即禁用按钮、显示loading，延迟300ms发送实际请求
   - 实现方式：在unifiedAIService层使用防抖Map（按taskId去重）
   - 避免问题：用户快速连点3次"生成"，只发送最后1次请求（前2次被防抖取消）

3. **UI立即响应机制**
   - 按钮disabled状态：点击后立即设置为true
   - Loading动画：立即显示旋转动画
   - 进度条：立即渲染初始状态（0%）
   - 实际请求：延迟300ms后发送，但用户感知不到延迟（因为loading已经显示）

4. **不加防抖的场景**
   - 分镜展开批量任务：已有独立的并发控制（每节点最多3个任务并发）
   - 云渲染任务：已有全局/单用户/IO三级并发闸门
   - 实时轮询状态：任务状态查询接口不加防抖，保持实时性

**预期效果**：
- 工作流自动保存请求减少至原来的1/10
- AI生成请求避免重复提交
- 服务器429错误减少至0
- 用户体验无感知（UI响应速度不变）

---

### 3.1 系统架构概览

#### 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                      用户浏览器                               │
│              https://juxian12345.cn                          │
└────────────────────┬────────────────────────────────────────┘
                     │
          ┌──────────┴──────────┐
          │     Nginx (80/443)   │  ← SSL证书 + 反向代理
          └──────────┬───────────┘
                     │
          ┌──────────┴──────────────────────┐
          │                                   │
   ┌──────▼──────┐              ┌───────────▼──────────┐
   │  前端静态文件 │              │  后端API (3001端口)   │
   │   React SPA  │              │   Node.js + Express  │
   └──────────────┘              └───────────┬──────────┘
                                             │
                     ┌───────────────────────┼─────────────────────┐
                     │                       │                     │
            ┌────────▼─────────┐   ┌────────▼──────┐   ┌────────▼────────┐
            │  PostgreSQL      │   │  腾讯云COS     │   │  外部AI引擎      │
            │  dazzling_star   │   │  图片/视频存储  │   │  KegeAI/Gemini  │
            └──────────────────┘   └───────────────┘   │  Volcano/MiniMax │
                                                        │  RunningHub      │
                                                        └──────────────────┘
```

#### MVC架构图

```
前端 (React)
    components/          ← UI组件层
        └── nodes/       ← 节点组件
    services/            ← 业务服务层
        └── engines/     ← AI引擎适配
    utils/               ← 工具函数

后端 (Node.js + Express)
    routes/              ← 路由层 (URL → Controller)
        ↓
    controllers/         ← 控制器层 (业务逻辑处理)
        ↓
    models/              ← 模型层 (数据访问)
        ↓
    services/            ← 服务层 (外部API调用)
        └── cloudRender/ ← 云渲染服务
```

### 3.2 前端技术栈
- **框架**：React 19.1.0 + TypeScript 5.x
- **构建工具**：Vite 6.x
- **UI库**：Tailwind CSS 3.4.17 + Lucide Icons 0.468.0
- **状态管理**：React Hooks
- **HTTP客户端**：Axios 1.7.9

### 3.3 后端技术栈
- **运行时**：Node.js 18+
- **Web框架**：Express 4.21.2
- **类型系统**：TypeScript 5.x
- **数据库**：PostgreSQL 14+
- **数据库驱动**：pg 8.13.3
- **JWT认证**：jsonwebtoken 9.0.2
- **密码加密**：bcryptjs 2.4.3
- **文件上传**：multer 1.4.5
- **腾讯云COS**：cos-nodejs-sdk-v5 2.15.4

### 3.4 数据存储
- **本地存储**：localStorage（失败提示词、模板、临时数据）
- **云存储**：腾讯云 COS（图片、视频、素材文件）
- **数据库**：PostgreSQL（用户、点数、历史记录、渲染任务、工作流）

### 3.5 完整文件结构

#### 开发环境（本地）

```
F:\AI生产力\.claude\炫彩智星ai短剧工作站\
│
├── 📂 components/                          # React组件
│   ├── Workspace.tsx                       # 主工作区画布 (2000+ lines)
│   ├── NodeCard.tsx                        # 节点卡片 (3800+ lines)
│   ├── MaterialPanel.tsx                   # 素材面板
│   ├── Auth.tsx                            # 登录/注册
│   ├── AdminPanel.tsx                      # 管理员面板
│   ├── ProfileCenter.tsx                   # 个人中心
│   ├── StoryboardChatWindow.tsx            # AI分镜对话窗口
│   ├── StoryboardExpandPanel.tsx           # 分镜展开面板
│   ├── TaskManagementDrawer.tsx            # 任务管理抽屉
│   ├── SeedanceStoryboardPanel.tsx         # Seedance三阶段分镜面板
│   ├── InspirationChat.tsx                 # 灵感流式对话组件(v3.9.0新增)
│   ├── RechargeModal.tsx                   # 充值弹窗组件
│   ├── PointsDisplay.tsx                   # 点数显示组件
│   ├── LoadingSpinner.tsx                  # 加载动画
│   ├── ErrorBoundary.tsx                   # 错误边界
│   ├── ConfirmDialog.tsx                   # 确认对话框
│   ├── Toast.tsx                           # 提示消息
│   └── nodes/
│       ├── DetailRefineNode.tsx            # 局部重绘节点UI
│       ├── SeedanceNode.tsx                # Seedance节点UI
│       └── VideoNode.tsx                   # 视频节点UI
│
├── 📂 services/                            # 前端服务层
│   ├── geminiService.ts                    # Gemini AI调用
│   ├── pointsService.ts                    # 点数系统
│   ├── authService.ts                      # 认证服务
│   ├── backendApi.ts                       # 后端API统一调用
│   ├── unifiedAIService.ts                 # 统一AI服务 (核心)
│   ├── aiEngineRouter.ts                   # 引擎路由分发
│   ├── storyboardGenerationService.ts      # 分镜生成
│   ├── cosService.ts                       # 腾讯云COS
│   ├── workflowService.ts                  # 工作流服务
│   ├── seedanceService.ts                  # Seedance分镜服务
│   ├── storyboardProjectService.ts         # 分镜项目管理
│   ├── rechargeService.ts                  # 充值服务
│   ├── tokenManager.ts                     # 前端Token管理
│   ├── engines/                            # AI引擎适配层
│   │   ├── kegeaiEngine.ts                 # KegeAI引擎
│   │   ├── volcanoEngine.ts                # Volcano引擎
│   │   ├── polloEngine.ts                  # Pollo引擎
│   │   └── minimaxEngine.ts                # MiniMax引擎
│   ├── cloudRender/                        # 云渲染服务
│   │   ├── CloudRenderEngine.ts            # 基类接口
│   │   ├── RenderTaskService.ts            # 任务管理
│   │   ├── RenderTaskPoller.ts             # 轮询器
│   │   └── engines/
│   │       └── RunningHubEngine.ts         # RunningHub实现
│   ├── queue/                              # 任务队列
│   │   ├── TaskQueueManager.ts             # 队列管理器
│   │   └── index.ts
│   └── monitoring/                         # 性能监控
│       ├── PerformanceMonitor.ts
│       └── types.ts
│
├── 📂 backend/                             # 后端服务
│   ├── src/
│   │   ├── server.ts                       # ⭐ 主入口 (Express服务器)
│   │   ├── config.ts                       # 配置管理
│   │   │
│   │   ├── routes/                         # 路由层
│   │   │   ├── auth.ts                     # POST /api/auth/register, /login
│   │   │   ├── points.ts                   # GET/POST /api/points/*
│   │   │   ├── upload.ts                   # POST /api/upload/*
│   │   │   ├── admin.ts                    # GET/POST /api/admin/*
│   │   │   ├── workflows.ts                # ⭐ GET/POST /api/workflows/*
│   │   │   ├── renderTasks.ts              # ⭐ GET/POST /api/render-tasks/*
│   │   │   ├── generation.ts               # POST /api/generate/*
│   │   │   ├── proxy.ts                    # ⭐ POST /api/proxy/* (CORS代理)
│   │   │   ├── recharge.ts                 # POST /api/recharge/* (充值路由)
│   │   │   ├── diagnostics.ts              # GET /api/diagnostics/* (诊断路由)
│   │   │   └── storyboard.ts               # GET/POST /api/storyboard/* (分镜路由)
│   │   │
│   │   ├── controllers/                    # 控制器层
│   │   │   ├── AuthController.ts           # 认证逻辑
│   │   │   ├── PointsController.ts         # 点数逻辑
│   │   │   ├── UploadController.ts         # 上传逻辑
│   │   │   ├── AdminController.ts          # 管理员逻辑
│   │   │   ├── GenerationController.ts     # 生成逻辑
│   │   │   ├── WorkflowController.ts       # 工作流逻辑
│   │   │   ├── RechargeController.ts       # 充值控制器
│   │   │   ├── StoryboardController.ts     # 分镜控制器
│   │   │   ├── ProxyController.ts          # 代理控制器
│   │   │   └── DiagnosticsController.ts    # 诊断控制器
│   │   │
│   │   ├── models/                         # 模型层 (数据访问)
│   │   │   ├── UserModel.ts                # 用户CRUD
│   │   │   ├── PointsModel.ts              # 点数CRUD
│   │   │   ├── TaskModel.ts                # 任务CRUD
│   │   │   ├── WorkflowModel.ts            # 工作流CRUD
│   │   │   ├── RechargeModel.ts            # 充值数据访问
│   │   │   ├── GenerationModel.ts          # 生成记录数据
│   │   │   ├── SystemConfigModel.ts        # 系统配置数据
│   │   │   └── StoryboardModel.ts          # 分镜数据访问
│   │   │
│   │   ├── services/                       # 服务层 (外部调用)
│   │   │   ├── cosService.ts               # 腾讯云COS
│   │   │   ├── tokenPool.ts                # Token池管理
│   │   │   ├── storyboardService.ts        # 分镜AI服务
│   │   │   ├── volcanoService.ts           # Volcano服务
│   │   │   └── cloudRender/
│   │   │       ├── CloudRenderEngine.ts    # 云渲染基类
│   │   │       ├── RenderTaskService.ts    # 任务服务
│   │   │       ├── RenderTaskPoller.ts     # 任务轮询
│   │   │       └── engines/
│   │   │           └── RunningHubEngine.ts # RunningHub引擎
│   │   │
│   │   ├── middlewares/                    # 中间件
│   │   │   ├── auth.ts                     # JWT验证
│   │   │   ├── apiLogger.ts                # API日志
│   │   │   └── rateLimiter.ts              # 速率限制中间件
│   │   │
│   │   ├── database/                       # 数据库
│   │   │   ├── pool.ts                     # 连接池
│   │   │   ├── schema.sql                  # 数据库初始化SQL
│   │   │   ├── migrate.ts                  # 迁移脚本
│   │   │   ├── migrate-workflows.ts        # 工作流表迁移
│   │   │   ├── migrations/                 # 迁移文件目录
│   │   │   │   ├── 001-init.sql
│   │   │   │   ├── 002-storyboard.sql
│   │   │   │   └── render_tasks.sql        # 渲染任务表独立SQL
│   │   │   └── seeds/                      # 数据库种子数据
│   │   │
│   │   └── utils/
│   │       ├── jwt.ts                      # JWT工具
│   │       ├── oss.ts                      # OSS工具
│   │       └── validators.ts               # 数据验证工具
│   │
│   ├── dist/                               # 编译输出
│   ├── ecosystem.config.js                 # PM2配置
│   ├── package.json
│   ├── tsconfig.json
│   └── .env                                # ⚠️ 环境变量 (不提交Git)
│
├── 📂 server/                              # 独立上传服务
│   ├── upload-server.cjs                   # Volcano代理 (端口3002)
│   ├── tokenPool.cjs                       # Token池
│   ├── tokenConfig.cjs                     # Token配置
│   └── ecosystem.config.js                 # PM2配置
│
├── 📂 utils/                               # 前端工具函数
│   ├── canvasUtils.ts                      # 画布工具
│   ├── imageCrop.ts                        # 图片裁切
│   ├── imageCompression.ts                 # 图片压缩
│   └── imageUtils.ts                       # 图片工具
│
├── 📂 types/                               # TypeScript类型
│   └── cloudRender.ts                      # 云渲染类型
│
├── types.ts                                # ⭐ 全局类型定义 (Node, Connection等)
├── constants.tsx                           # ⭐ 常量配置 (AI模型、提示词)
├── App.tsx                                 # React根组件
├── main.tsx                                # 前端入口
├── vite.config.ts                          # Vite构建配置
├── tailwind.config.js                      # Tailwind CSS
├── tsconfig.json                           # TypeScript配置
├── package.json                            # 前端依赖
└── .env                                    # ⚠️ 前端环境变量
```

#### 生产环境（服务器）

```
/www/wwwroot/juxian12345.cn/               # 前端部署目录
├── index.html                             # 入口HTML
├── assets/                                # 静态资源 (编译后)
│   ├── Workspace-5r-mt6yD.js             # 主工作区 (带hash)
│   ├── react-vendor-CuviTUiY.js          # React依赖
│   └── ...其他资源
└── .env                                   # 前端环境变量

/www/wwwroot/dazzling-star/backend/        # 后端源码 + 编译
├── dist/                                  # 编译后的后端代码
│   ├── server.js                         # 入口文件
│   └── ...其他模块
├── src/                                   # 源码 (保留用于热更新)
├── .env                                   # 后端环境变量
├── package.json
└── ecosystem.config.js                    # PM2配置

/www/wwwroot/server/                       # 上传服务
├── upload-server.cjs                      # Volcano代理
└── ecosystem.config.js
```

### 3.6 数据库结构详细说明

**数据库基本信息**
```
数据库名: dazzling_star
连接字符串: postgresql://postgres:zhxf8504@localhost:5432/dazzling_star
字符编码: UTF-8
时区: UTC
```

#### 核心数据表结构

**1. users 表 (用户表)**

```sql
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(20) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status VARCHAR(20) DEFAULT 'reviewing' CHECK (status IN ('reviewing', 'active', 'disabled')),
  premium_features JSONB DEFAULT '{}',                -- 高级功能权限 (如 seedance_enabled)
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_phone ON users(phone);
CREATE INDEX idx_users_status ON users(status);
```

**字段说明**:
- `id`: 用户唯一标识
- `email`: 邮箱 (唯一, 用于登录)
- `phone`: 手机号 (唯一)
- `password_hash`: bcrypt加密后的密码
- `role`: 用户角色 (user/admin)
- `status`: 账户状态 (reviewing=审核中/active=已激活/disabled=已禁用)，新注册用户默认为 reviewing，需管理员审批

**2. points_records 表 (点数交易记录)**

```sql
CREATE TABLE points_records (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id),
  amount INTEGER NOT NULL,                       -- 正数为充值,负数为消费
  type VARCHAR(50) NOT NULL,                     -- 'recharge' | 'consume' | 'refund'
  description TEXT,                              -- 交易描述
  balance_after INTEGER NOT NULL,                -- 交易后余额
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_points_user ON points_records(user_id);
CREATE INDEX idx_points_created ON points_records(created_at DESC);
```

**3. render_tasks 表 (云渲染任务)**

```sql
-- 启用UUID扩展
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE render_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id),
  status VARCHAR(20) NOT NULL,                   -- 'queued' | 'submitted' | 'running' | 'uploading' | 'succeeded' | 'failed' | 'cancelled'
  engine VARCHAR(50) NOT NULL,                   -- 'runninghub' | 'replicate' | ...
  engine_job_id VARCHAR(255),                    -- 外部平台任务ID
  input_provider VARCHAR(20) NOT NULL,           -- 'cos' | 's3' | ...
  input_key TEXT NOT NULL,                       -- COS Key路径
  output_provider VARCHAR(20),                   -- 'cos'
  output_key TEXT,                               -- 输出COS Key
  output_url TEXT,                               -- 输出签名URL
  params_json JSONB,                             -- 任务参数 (JSON格式)
  attempt INTEGER DEFAULT 1,                     -- 重试次数
  progress INTEGER DEFAULT 0,                    -- 进度百分比 0-100
  error_code VARCHAR(100),                       -- 错误代码
  error_message TEXT,                            -- 错误信息
  idempotency_key VARCHAR(255) UNIQUE,           -- 幂等性Key
  deadline TIMESTAMP,                            -- 超时时间
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_render_tasks_user_status ON render_tasks(user_id, status);
CREATE INDEX idx_render_tasks_status ON render_tasks(status);
CREATE INDEX idx_render_tasks_deadline ON render_tasks(deadline);
```

**状态机**:
```
queued → submitted → running → uploading → succeeded
                              ↓
                            failed / cancelled
```

**4. workflows 表 (工作流保存)**

```sql
CREATE TABLE workflows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id),
  name VARCHAR(200) NOT NULL,
  description TEXT,
  nodes JSONB NOT NULL,                          -- 节点数组
  connections JSONB NOT NULL,                    -- 连接数组
  expand_panels JSONB,                           -- 展开面板数据
  material_panels JSONB,                         -- 素材面板数据
  canvas_state JSONB,                            -- 画布状态 (zoom, pan)
  thumbnail_url TEXT,                            -- 缩略图URL
  is_public BOOLEAN DEFAULT FALSE,               -- 是否公开
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_workflows_user ON workflows(user_id);
CREATE INDEX idx_workflows_public ON workflows(is_public) WHERE is_public = TRUE;
```

**5. user_points 表 (用户点数余额冗余表 - 性能优化)**

```sql
CREATE TABLE user_points (
  user_id BIGINT PRIMARY KEY REFERENCES users(id),
  balance INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_points_balance ON user_points(balance);
```

**6. recharge_orders 表 (充值订单)**

```sql
CREATE TABLE recharge_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id),
  amount DECIMAL(10, 2) NOT NULL,                -- 充值金额(元)
  points INTEGER NOT NULL,                       -- 获得点数
  bonus_points INTEGER DEFAULT 0,                -- 赠送点数
  status VARCHAR(50) NOT NULL,                   -- 'pending' | 'completed' | 'failed' | 'refunded'
  payment_method VARCHAR(50),                    -- 'alipay' | 'wechat' | 'card'
  transaction_id VARCHAR(255),                   -- 第三方交易ID
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_recharge_orders_user ON recharge_orders(user_id);
CREATE INDEX idx_recharge_orders_status ON recharge_orders(status);
```

**7. prompt_templates 表 (提示词模板存储)**

```sql
CREATE TABLE prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT REFERENCES users(id),           -- NULL表示系统模板
  name VARCHAR(200) NOT NULL,
  category VARCHAR(100),                         -- 'character' | 'scene' | 'director' | etc
  content TEXT NOT NULL,                         -- 模板内容
  is_public BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_prompt_templates_user ON prompt_templates(user_id);
CREATE INDEX idx_prompt_templates_category ON prompt_templates(category);
```

**8. generations 表 (图片/视频生成记录)**

```sql
CREATE TABLE generations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id),
  workflow_id UUID REFERENCES workflows(id),
  node_id VARCHAR(100),                          -- 节点ID
  node_type VARCHAR(50),                         -- 'CHARACTER' | 'SCENE' | 'VIDEO' | etc
  input_data JSONB,                              -- 输入参数
  output_data JSONB,                             -- 输出结果(URL等)
  status VARCHAR(50),                            -- 'pending' | 'processing' | 'completed' | 'failed'
  points_consumed INTEGER,                       -- 消耗点数
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_generations_user ON generations(user_id);
CREATE INDEX idx_generations_workflow ON generations(workflow_id);
CREATE INDEX idx_generations_status ON generations(status);
```

**9. api_logs 表 (API调用日志)**

```sql
CREATE TABLE api_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES users(id),
  endpoint VARCHAR(255),
  method VARCHAR(10),
  status_code INTEGER,
  response_time_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_api_logs_user ON api_logs(user_id);
CREATE INDEX idx_api_logs_endpoint ON api_logs(endpoint);
CREATE INDEX idx_api_logs_created ON api_logs(created_at DESC);
```

**10. system_config 表 (系统配置 - key-value存储)**

```sql
CREATE TABLE system_config (
  key VARCHAR(255) PRIMARY KEY,
  value TEXT,
  description TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

**11. storyboard_projects 表 (分镜项目)**

```sql
CREATE TABLE storyboard_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL REFERENCES users(id),
  name VARCHAR(200) NOT NULL,
  description TEXT,
  script_content TEXT,                           -- 剧本内容
  visual_style VARCHAR(100),                     -- 国漫/日漫/韩漫/3D CG/真人写实
  target_medium VARCHAR(100),                    -- 漫剧/短剧/电影/MV
  aspect_ratio VARCHAR(20),                      -- 16:9/9:16
  status VARCHAR(50),                            -- 'draft' | 'processing' | 'completed'
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_storyboard_projects_user ON storyboard_projects(user_id);
```

**12. director_analyses 表 (导演分析)**

```sql
CREATE TABLE director_analyses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES storyboard_projects(id),
  beat_analysis JSONB,                           -- 节拍分析
  camera_angles JSONB,                           -- 镜头角度建议
  lighting_notes JSONB,                          -- 光影笔记
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_director_analyses_project ON director_analyses(project_id);
```

**13. character_prompts 表 (角色提示词)**

```sql
CREATE TABLE character_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES storyboard_projects(id),
  character_name VARCHAR(100),
  appearance_description TEXT,
  prompt_text TEXT,
  generated_image_url TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_character_prompts_project ON character_prompts(project_id);
```

**14. scene_prompts 表 (场景提示词)**

```sql
CREATE TABLE scene_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES storyboard_projects(id),
  scene_name VARCHAR(100),
  environment_description TEXT,
  prompt_text TEXT,
  generated_image_url TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_scene_prompts_project ON scene_prompts(project_id);
```

**15. seedance_prompts 表 (Seedance提示词)**

```sql
CREATE TABLE seedance_prompts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES storyboard_projects(id),
  stage VARCHAR(50),                             -- 'stage1' | 'stage2' | 'stage3'
  prompt_text TEXT,
  reference_image_url TEXT,
  generated_video_url TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_seedance_prompts_project ON seedance_prompts(project_id);
```

**16. review_logs 表 (审核日志)**

```sql
CREATE TABLE review_logs (
  id BIGSERIAL PRIMARY KEY,
  project_id UUID REFERENCES storyboard_projects(id),
  reviewer_id BIGINT REFERENCES users(id),
  action VARCHAR(50),                            -- 'approved' | 'rejected' | 'commented'
  comment TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_review_logs_project ON review_logs(project_id);
```

**17. invitation_codes 表 (邀请码)**

```sql
CREATE TABLE invitation_codes (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(8) UNIQUE NOT NULL,           -- 邀请码（8位大写字母+数字）
  created_by BIGINT NOT NULL REFERENCES users(id),  -- 创建者（管理员ID）
  max_uses INTEGER NOT NULL,                 -- 最大使用次数
  used_count INTEGER DEFAULT 0,              -- 已使用次数
  bonus_points INTEGER DEFAULT 50000,        -- 赠送点数
  note TEXT,                                 -- 备注
  status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_invitation_codes_status ON invitation_codes(status);
CREATE INDEX idx_invitation_codes_created_by ON invitation_codes(created_by);
```

**18. invitation_code_usage 表 (邀请码使用记录)**

```sql
CREATE TABLE invitation_code_usage (
  id BIGSERIAL PRIMARY KEY,
  code_id BIGINT NOT NULL REFERENCES invitation_codes(id),
  user_id BIGINT NOT NULL REFERENCES users(id),
  used_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_invitation_code_usage_code ON invitation_code_usage(code_id);
CREATE INDEX idx_invitation_code_usage_user ON invitation_code_usage(user_id);
```

### 3.7 API接口完整列表

#### 认证相关 (`/api/auth`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/auth/register` | 用户注册 | `{email, phone, password}` | `{message, user: {id, email, phone, status, bonusPoints}}` |
| POST | `/api/auth/login` | 用户登录 | `{email, password}` | `{token, user}` |
| GET | `/api/auth/me` | 获取当前用户 | - | `{user}` |

#### 点数相关 (`/api/points`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | `/api/points/balance` | 查询余额 | - | `{balance: number}` |
| POST | `/api/points/consume` | 消费点数 | `{amount, description}` | `{balance: number}` |
| GET | `/api/points/records` | 交易记录 | `?limit=20&offset=0` | `{records: [...]}` |

#### 上传相关 (`/api/upload`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/upload` | 上传图片 | `multipart/form-data` | `{url: string}` |
| POST | `/api/upload/base64` | Base64上传 | `{data: base64}` | `{url: string}` |

#### 工作流相关 (`/api/workflows`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | `/api/workflows` | 我的工作流 | `?limit=20&offset=0` | `{workflows: [...]}` |
| POST | `/api/workflows` | 创建工作流 | `{name, nodes, connections, ...}` | `{id, ...}` |
| GET | `/api/workflows/:id` | 获取工作流 | - | `{id, name, nodes, ...}` |
| PUT | `/api/workflows/:id` | 更新工作流 | `{name, nodes, ...}` | `{id, ...}` |
| DELETE | `/api/workflows/:id` | 删除工作流 | - | `{success: true}` |

#### 云渲染任务 (`/api/render-tasks`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/render-tasks` | 创建任务 | `{inputKey, engine, params, idempotencyKey?}` | `{taskId, status}` |
| GET | `/api/render-tasks/:id` | 查询任务 | - | `{taskId, status, progress, outputUrl, ...}` |
| GET | `/api/render-tasks` | 任务列表 | `?status=running&limit=50` | `{tasks: [...]}` |
| POST | `/api/render-tasks/:id/retry` | 重试任务 | - | `{taskId, status}` |

#### 代理相关 (`/api/proxy`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/proxy/kegeai/image` | KegeAI 图片生成代理 | `{prompt, ...}` | `{imageUrl, taskId}` |
| POST | `/api/proxy/kegeai/video/create` | KegeAI 视频创建代理 | `{prompt, ...}` | `{videoUrl, taskId}` |
| GET | `/api/proxy/kegeai/video/query` | KegeAI 视频查询代理 | `?taskId=xxx` | `{status, videoUrl}` |
| POST | `/api/proxy/kegeai/text` | KegeAI 文本生成代理 | `{prompt, ...}` | `{text}` |
| POST | `/api/proxy/volcano/text` | Volcano 文本生成代理 | `{prompt, ...}` | `{text}` |
| POST | `/api/proxy/volcano/video` | Volcano 视频生成代理 | `{prompt, ...}` | `{videoUrl, taskId}` |
| POST | `/api/proxy/volcano/image` | Volcano 图片生成代理 | `{prompt, ...}` | `{imageUrl}` |
| GET | `/api/proxy/task/:taskId` | 通用任务查询代理 | - | `{status, result}` |
| GET | `/api/proxy/tokens/stats` | Token 统计信息 | - | `{kegeTokens, volcanoTokens, ...}` |
| GET | `/api/proxy/image` | 图片代理（COS/URL转发） | `?url=xxx` | 图片二进制数据 |

#### 生成记录相关 (`/api/generations`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/generations/record` | 记录单次生成 | `{nodeType, inputData, outputData, pointsConsumed}` | `{id, ...}` |
| POST | `/api/generations/record-batch` | 批量记录生成 | `{records: [...]}` | `{success: true}` |
| GET | `/api/generations/history` | 获取生成历史 | `?limit=50&offset=0` | `{generations: [...]}` |

#### 充值相关 (`/api/recharge`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/recharge/create-order` | 创建充值订单 | `{amount, paymentMethod}` | `{orderId, paymentUrl}` |
| GET | `/api/recharge/order/:orderId` | 查询订单状态 | - | `{status, points, bonusPoints}` |
| POST | `/api/recharge/callback` | 充值回调（支付平台通知） | `{orderId, status, ...}` | `{success: true}` |

#### 上传相关扩展 (`/api/upload`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| POST | `/api/upload/batch` | 批量上传图片 | `multipart/form-data (多个文件)` | `{urls: [...]}` |

#### 工作流统计 (`/api/workflows`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | `/api/workflows/stats` | 工作流统计信息 | - | `{totalWorkflows, totalRuns, ...}` |

#### 诊断相关 (`/api/diagnostics`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | `/api/diagnostics/health` | 系统健康检查 | - | `{status, database, cache, ...}` |
| GET | `/api/diagnostics/config` | 配置诊断 | - | `{aiEngines, uploadServers, ...}` |
| GET | `/api/diagnostics/logs` | 诊断日志 | `?limit=100` | `{logs: [...]}` |

#### 管理员相关 (`/api/admin`)

| 方法 | 路径 | 说明 | 请求体 | 响应 |
|------|------|------|--------|------|
| GET | `/api/admin/users` | 用户列表 | `?limit=50&offset=0` | `{users: [...]}` |
| POST | `/api/admin/users/:id/toggle-seedance` | 开通/禁用Seedance权限 | `{enabled: boolean}` | `{success: true}` |
| GET | `/api/admin/stats` | 系统统计 | - | `{totalUsers, totalPoints, ...}` |
| POST | `/api/admin/invitation-codes` | 生成邀请码 | `{count, expiresIn}` | `{codes: [...]}` |
| GET | `/api/admin/invitation-codes` | 获取邀请码列表 | `?limit=50` | `{codes: [...]}` |

### 3.8 部署架构详细说明

#### 服务器信息

```
域名: juxian12345.cn
IP: 43.154.80.163
系统: CentOS 7.x / Ubuntu 20.04
面板: 宝塔面板 (https://juxian12345.cn:8888)
SSH登录: ssh -i ~/.ssh/dazzling_star_rsa root@43.154.80.163
```

#### 服务运行架构

```
端口分配:
┌────────────────────────────────────────┐
│ 80   → Nginx (HTTP)                    │
│ 443  → Nginx (HTTPS + SSL)             │
│ 3001 → Backend API (内部, Nginx代理)    │
│ 3002 → Upload Server (内部, Nginx代理) │
│ 5432 → PostgreSQL (内部)                │
│ 8888 → 宝塔面板 (外部)                  │
└────────────────────────────────────────┘
```

#### PM2进程管理

**当前运行进程**:

| 进程名 | PID | 入口文件 | 端口 | 状态 |
|--------|-----|---------|------|------|
| dazzling-star-backend | 840158 | backend/dist/server.js | 3001 | online |
| upload-server | - | server/upload-server.cjs | 3002 | online |

**PM2命令**:
```bash
# 查看状态
pm2 status

# 查看日志
pm2 logs dazzling-star-backend --lines 100

# 重启
pm2 restart dazzling-star-backend

# 停止
pm2 stop dazzling-star-backend

# 删除
pm2 delete dazzling-star-backend

# 保存配置
pm2 save

# 开机自启
pm2 startup
```

### 3.9 环境变量配置完整清单

#### 前端 `.env` (项目根目录)

```env
# Gemini AI API
VITE_GEMINI_API_KEY=AIzaSy...                    # Google AI Studio获取

# KegeAI API
VITE_KEGE_AI_API_KEY=sk-kege...                  # https://api.kegeai.top

# Volcano Engine (火山引擎)
VITE_VOLCANO_SERVICE_ID=your_service_id
VITE_VOLCANO_ACCESS_KEY=your_access_key
VITE_VOLCANO_SECRET_KEY=your_secret_key

# Pollo AI
VITE_POLLO_API_KEY=your_pollo_key

# 腾讯云COS
VITE_COS_REGION=ap-guangzhou
VITE_COS_SECRET_ID=AKID...
VITE_COS_SECRET_KEY=your_secret_key
VITE_COS_BUCKET=dazzling-star-xxxxx

# 数据库配置
VITE_DB_HOST=localhost
VITE_DB_PORT=5432
VITE_DB_NAME=dazzling_star
VITE_DB_USER=postgres
VITE_DB_PASSWORD=zhxf8504

# JWT配置
VITE_JWT_SECRET=your_super_secret_key_here

# 后端API地址
VITE_API_BASE_URL=http://localhost:3001          # 开发环境
# VITE_API_BASE_URL=https://juxian12345.cn       # 生产环境
```

#### 后端 `.env` (backend目录)

```env
# 运行环境
NODE_ENV=development                             # development | production

# 数据库配置
DB_HOST=localhost
DB_PORT=5432
DB_NAME=dazzling_star
DB_USER=postgres
DB_PASSWORD=zhxf8504

# JWT配置
JWT_SECRET=your_super_secret_key_here
JWT_EXPIRES_IN=7d                                # JWT过期时间

# 服务器端口
PORT=3001

# AI引擎API密钥和基础URL
GEMINI_API_KEY=AIzaSy...
KEGE_API_KEY=sk-kege...
KEGE_BASE_URL=https://api.kegeai.top/v1
VOLCANO_API_KEY=your_volcano_key
VOLCANO_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
MINIMAX_API_KEY=your_minimax_key
MINIMAX_BASE_URL=https://api.minimaxi.chat/v1/video_generation
POLLO_API_KEY=your_pollo_key
POLLO_BASE_URL=https://api.pollo.ai

# 腾讯云COS
COS_REGION=ap-guangzhou
COS_SECRET_ID=AKID...
COS_SECRET_KEY=your_secret_key
COS_BUCKET=dazzling-star-xxxxx
COS_DOMAIN=https://your-cos-domain.com          # COS自定义域名

# RunningHub 云渲染
RUNNINGHUB_API_KEY=your_runninghub_key
RUNNINGHUB_BASE_URL=https://www.runninghub.cn
RUNNINGHUB_WORKFLOW_ID=2012756942103519233

# 支付宝配置
ALIPAY_APP_ID=your_alipay_app_id
ALIPAY_PRIVATE_KEY=your_alipay_private_key
ALIPAY_PUBLIC_KEY=your_alipay_public_key

# 微信支付配置
WECHAT_APP_ID=your_wechat_app_id
WECHAT_MCH_ID=your_wechat_mch_id
WECHAT_API_KEY=your_wechat_api_key

# CORS配置
CORS_ORIGIN=http://localhost:5173              # 开发环境
# CORS_ORIGIN=https://juxian12345.cn            # 生产环境

# 速率限制
RATE_LIMIT_WINDOW_MS=900000                     # 15分钟
RATE_LIMIT_MAX=100                              # 最大请求数

# 新用户赠送点数
NEW_USER_BONUS_POINTS=100

# 上传服务器配置
UPLOAD_SERVER_URL=https://juxian12345.cn/api/upload/base64
UPLOAD_SERVER_BATCH_URL=https://juxian12345.cn/api/upload/batch-base64
UPLOAD_SERVER_HOST=localhost
UPLOAD_SERVER_PORT=3002

# 云渲染并发控制
RENDER_GLOBAL_CONCURRENCY=10
RENDER_USER_CONCURRENCY=2
RENDER_IO_CONCURRENCY=3
RENDER_TASK_TIMEOUT=600000
```

### 3.10 核心功能模块代码定位

#### 1. 节点系统 (Node System)

**核心文件**:
- `types.ts` (lines 1-50): Node类型定义
- `components/NodeCard.tsx` (3800+ lines): 节点渲染和交互
- `components/Workspace.tsx` (2000+ lines): 画布管理

**节点类型枚举**:
```typescript
// types.ts
export enum NodeType {
  SCRIPT = 'SCRIPT',                      // 剧本节点
  CHARACTER = 'CHARACTER',                // 角色节点
  SCENE = 'SCENE',                        // 场景节点
  BLEND = 'BLEND',                        // 溶图节点
  DIRECTOR = 'DIRECTOR',                  // 导演工作台
  STORYBOARD = 'STORYBOARD',              // 分镜节点
  IMAGE_EDIT = 'IMAGE_EDIT',              // 图片编辑
  SUPER_RES = 'SUPER_RES',                // 超分节点
  UPLOAD = 'UPLOAD',                      // 上传下载节点
  VIDEO = 'VIDEO',                        // 视频节点
  MATERIAL_PANEL = 'MATERIAL_PANEL',      // 素材面板
  DETAIL_REFINE = 'DETAIL_REFINE',        // 细节重绘节点（v3.4.0新增）
  MULTI_ANGLE = 'MULTI_ANGLE',            // 多角度调整：基于 Qwen Multiangle Camera 工作流改变图片角度和镜头
  SEEDANCE_MULTIMODAL = 'SEEDANCE_MULTIMODAL', // 地表最强：Seedance 2.0 多模态参考生视频节点
  ZIYOU_VIDEO = 'ZIYOU_VIDEO'             // 自有视频模型：万相2.7 参考生视频节点
}
```

**节点数据结构**:
```typescript
export interface Node {
  id: string;
  type: NodeType;
  position: { x: number; y: number };
  content: {
    prompt?: string;
    image?: string;
    images?: string[];
    outputImages?: string[];
    progressInfo?: ProgressInfo;
    // ... 其他字段
  };
  connections: string[];  // 输入连接
  style?: { width: number; height: number };
}
```

**连接线数据结构**（v3.6.0更新）:
```typescript
export interface Connection {
  from: string;        // 源节点ID
  to: string;          // 目标节点ID
  imageIndex?: number; // (可选)多输出选择时指定图片索引（从0开始计数）
                       // 仅上传下载节点使用此字段
                       // 例如: imageIndex=2 表示传递第3张图片（索引从0开始）
}
```

#### 2. AI引擎集成 (AI Engine Integration)

**统一服务层**:
- `services/unifiedAIService.ts`: 所有AI调用的统一入口
- `services/aiEngineRouter.ts`: 根据模型ID路由到对应引擎

**引擎适配器**:
```
services/engines/
├── kegeaiEngine.ts      # KegeAI图片生成 + 视频生成
├── volcanoEngine.ts     # Volcano图片 + 视频
├── polloEngine.ts       # Pollo视频生成
└── minimaxEngine.ts     # MiniMax视频生成
```

**调用流程**:
```
NodeCard用户操作
    ↓
unifiedAIService.generateImage/Video()
    ↓
aiEngineRouter.routeToEngine(modelId)
    ↓
kegeaiEngine.generateImage() / volcanoEngine.generateVideo()
    ↓
API请求 → 返回结果 → 更新Node.content
```

#### 3. 云渲染系统 (Cloud Render)

**架构层次**:
```
前端: DetailRefineNode.tsx
    ↓
前端服务: RenderTaskService.ts (创建任务, 轮询状态)
    ↓
后端API: POST /api/render-tasks
    ↓
后端服务: RenderTaskPoller.ts (自动轮询)
    ↓
RunningHubEngine.ts (调用RunningHub API)
    ↓
RunningHub ComfyUI工作流 (云端GPU执行)
```

**关键文件**:
- 前端: `services/cloudRender/RenderTaskService.ts`
- 前端: `services/cloudRender/RenderTaskPoller.ts`
- 前端: `services/cloudRender/engines/RunningHubEngine.ts`
- 后端: `backend/src/routes/renderTasks.ts`
- 后端: `backend/src/services/cloudRender/RenderTaskService.ts`

**RunningHub工作流节点映射**:
```
输入图片 → 节点17 (LoadImage)
正向提示词 → 节点28 (PrimitiveString)
负向提示词 → 节点5 (CLIPTextEncode)
重绘强度 → 节点7 (KSampler.denoise)
```

#### 4. 工作流保存 (Workflow Persistence)

**保存内容**:
```typescript
{
  name: string;
  nodes: Node[];
  connections: Connection[];
  expandPanels: ExpandPanel[];
  materialPanels: MaterialPanel[];
  canvasState: { zoom, pan };
}
```

**实现文件**:
- 前端: `services/workflowService.ts`
- 后端: `backend/src/controllers/WorkflowController.ts`
- 后端: `backend/src/models/WorkflowModel.ts`

**保存时机**:
- 手动点击"保存工作流"按钮
- 自动保存到localStorage (每次变更)

#### 5. localStorage优化 (存储优化)

**位置**: `components/Workspace.tsx` (lines 160-217)

**优化策略**:
```typescript
const saveToLocalStorage = () => {
  const filteredNodes = nodes.map(node => ({
    ...node,
    content: {
      ...node.content,
      // 过滤掉Base64图片,只保留URL
      image: isBase64(node.content.image) ? undefined : node.content.image,
      images: node.content.images?.filter(img => !isBase64(img)),
      outputImages: node.content.outputImages?.filter(img => !isBase64(img)),
    }
  }));

  try {
    localStorage.setItem('workflowState', JSON.stringify({
      nodes: filteredNodes,
      connections,
      // ...其他字段
    }));
  } catch (e) {
    // 超限自动清空
    localStorage.clear();
  }
};
```

**优化效果**:
- Base64图片过大 (每张2-5MB)
- 过滤后仅保留URL引用，大幅减少存储占用
- 避免localStorage配额超限 (通常5-10MB)

### 3.4 核心模块

**类型定义**
- `types/index.ts`：节点、连接、引擎等基础类型
- `types/storyboard.ts`：分镜相关类型（v3.3.0新增）
- `types/cloudRender.ts`：云端渲染相关类型（v3.4.0新增）

**服务层**
- `services/geminiService.ts`：Gemini API调用
- `services/storyboardGenerationService.ts`：分镜提示词生成（v3.3.0新增）
- `services/queue/TaskQueueManager.ts`：任务队列管理（v3.2.0重构）
- `services/pointsService.ts`：点数系统
- `services/cosService.ts`：腾讯云 COS 服务（v3.4.0新增）
- `services/cloudRender/CloudRenderEngine.ts`：云端渲染抽象接口（v3.4.0新增）
- `services/cloudRender/engines/RunningHubEngine.ts`：RunningHub 实现（v3.4.0新增）
- `services/cloudRender/RenderTaskService.ts`：渲染任务管理（v3.4.0新增）
- `services/cloudRender/RenderTaskPoller.ts`：任务轮询调度器（v3.4.0新增）

**组件层**
- `components/Workspace.tsx`：主工作区
- `components/NodeCard.tsx`：节点卡片
- `components/StoryboardChatWindow.tsx`：AI分镜对话窗口（v3.3.0新增）
- `components/StoryboardExpandPanel.tsx`：分镜展开面板
- `components/MaterialPanel.tsx`：素材面板
- `components/nodes/DetailRefineNode.tsx`：细节重绘节点（v3.4.0新增）

### 3.5 云端渲染架构（v3.4.0新增）

**抽象层设计**
为支持未来扩展多个云端 GPU 平台（如 RunningHub、Replicate、Modal 等），设计了统一的抽象接口。

**CloudRenderEngine 接口**
```typescript
interface CloudRenderEngine {
  submitTask(input: RenderTaskInput, params: RenderTaskParams): Promise<{ jobId: string }>;
  getStatus(jobId: string): Promise<RenderJobStatus>;
  fetchResult?(jobId: string): Promise<RenderOutput[]>;  // 可选方法，某些平台 getStatus 已包含输出
  cancel?(jobId: string): Promise<void>;
}
```

**支持的云端平台**
- **RunningHub**：基于 ComfyUI 的云端渲染平台（v3.4.0）
- **未来扩展**：Replicate、Modal、自建 ComfyUI 服务器等

**任务管理**
- 数据库表：`render_tasks`
- 状态机：queued → submitted → running → uploading → succeeded/failed/cancelled
- 轮询调度器：每 2-5 秒批量轮询所有进行中任务
- 并发控制：全局/单用户/IO 三级闸门

**轮询调度器（RenderTaskPoller）**
- **轮询周期**：建议 2-5 秒（按 RunningHub 限速调整）
- **轮询范围**：批量处理以下状态任务
  - `queued`：尝试提交到 RunningHub（受全局并发/单用户并发闸门控制）
  - `submitted` / `running`：批量查询 RunningHub 状态并更新 progress/status
  - `uploading`：执行"下载输出 → 上传 COS → 写回 output_key/output_url"（受 IO 并发闸门控制）

**并发闸门（以数据库统计为准）**
- **全局运行并发上限**：统计 `status IN ('submitted', 'running')`（不超过 10 个）
- **单用户并发上限**：同上统计，但加 `user_id` 过滤（不超过 2 个）
- **IO 并发上限**：统计 `status = 'uploading'`（不超过 3 个）

**存储策略**
- **输入图片**：从上游节点接收，已存在于 COS
- **输出图片**：RunningHub 返回下载链接 → 后端下载 → 上传到 COS
- **唯一交付源**：COS 作为最终交付源，RunningHub 仅作为算力平台

### 3.6 数据库表设计（v3.4.0新增）

**render_tasks 表**
```sql
-- 1) 启用 UUID 生成函数（如已启用可跳过）
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2) 主表
CREATE TABLE IF NOT EXISTS render_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id BIGINT NOT NULL,
  status VARCHAR(20) NOT NULL,
  engine VARCHAR(50) NOT NULL,
  engine_job_id VARCHAR(255),
  input_provider VARCHAR(20) NOT NULL,
  input_key TEXT NOT NULL,
  output_provider VARCHAR(20),
  output_key TEXT,
  output_url TEXT,
  params_json JSONB,
  attempt INTEGER NOT NULL DEFAULT 1,
  error_code VARCHAR(100),
  error_message TEXT,
  idempotency_key VARCHAR(255),
  deadline TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3) 索引（PostgreSQL 需要单独创建）
CREATE INDEX IF NOT EXISTS idx_render_tasks_user_status ON render_tasks (user_id, status);
CREATE INDEX IF NOT EXISTS idx_render_tasks_status ON render_tasks (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_render_tasks_idempotency ON render_tasks (idempotency_key);
CREATE INDEX IF NOT EXISTS idx_render_tasks_deadline ON render_tasks (deadline);
```

**字段说明**：
- `id`：任务唯一标识（UUID）
- `user_id`：用户 ID（BIGINT）
- `status`：任务状态（小写枚举：queued/submitted/running/uploading/succeeded/failed/cancelled）
- `engine`：云端平台标识（runninghub）
- `engine_job_id`：云端平台返回的任务 ID
- `input_provider`：输入存储提供商（cos）
- `input_key`：输入图片在 COS 的 Key
- `output_provider`：输出存储提供商（cos）
- `output_key`：输出图片在 COS 的 Key
- `output_url`：输出图片的签名 URL（可短期缓存，推荐动态签名）
- `params_json`：任务参数（JSONB 格式）
- `attempt`：重试次数
- `error_code`：错误代码
- `error_message`：错误信息
- `idempotency_key`：幂等性 Key（唯一索引）
- `deadline`：任务超时时间（创建时间 + 10分钟）

---

## 四、用户场景

### 场景1：快速生成分镜提示词
**用户**：短剧导演
**需求**：有一个剧本梗概，需要快速生成分镜提示词用于AI图像生成
**操作流程**：
1. 打开AI分镜对话窗口
2. 输入剧本梗概
3. 选择"国漫"风格、"漫剧"媒介、"16:9"画幅
4. 点击"读取并生成"
5. 等待3-5分钟，系统自动生成九宫格和四宫格提示词
6. 复制提示词到AI图像生成工具（如Midjourney、Stable Diffusion）

### 场景2：节点化精细控制
**用户**：专业分镜师
**需求**：需要精细控制每个角色、场景的生成，并进行多次迭代
**操作流程**：
1. 创建剧本节点，输入剧本
2. 创建角色节点，生成主角外观
3. 创建场景节点，生成场景图
4. 创建溶图节点，融合角色和场景
5. 创建分镜节点，生成九宫格分镜
6. 右键展开某个格子，生成四宫格细化
7. 创建超分节点，进行高清放大
8. 创建细节重绘节点，修复人脸崩坏问题（v3.4.0新增）
9. 创建视频节点，将分镜转为视频

### 场景3：修复多人分镜的人脸崩坏（v3.4.0新增）
**用户**：短剧制作团队
**需求**：九宫格分镜中包含多人的场景，人脸经常崩坏，需要修复
**操作流程**：
1. 在工作流中创建细节重绘节点
2. 将需要修复的分镜图连线到细节重绘节点
3. 选择"中度修复"档位
4. 点击"开始修复"
5. 等待 3-5 分钟，查看修复进度
6. 修复完成后，查看对比效果
7. 满意后，将修复后的图片连线到下游节点（如视频节点）

---



---

## 七、UI 布局与交互

### 7.1 整体布局
详见长文件UI布局章节内容

### 7.2 详细布局规范

### 整体布局

顶部节点库 + 大画布 + 悬停式参数编辑

- **顶部节点库(固定,高度约80px)**:深色背景,横向排列所有可用节点类型(剧本、角色、场景、溶图、导演工作台、分镜、图片编辑、裁切、超分、上传、视频),每个节点类型显示为一个图标+名称的按钮,用户点击或拖拽到画布创建节点
- **画布区域(占据剩余空间)**:深色背景(黑色/深灰色),无限画布,支持缩放和平移,用户在此拖拽节点、连接节点、查看节点状态
- **参数编辑(悬停浮层)**:默认状态下节点只显示画面预览框,保持画布简洁;当用户鼠标悬停在节点上时,参数区从节点下方弹出(浮层覆盖显示),包含提示词文本框、参数选择、按钮等,用户编辑完成后移开鼠标或点击其他区域,参数区消失,修改自动保存到节点

### AI分镜对话窗口布局

**整体结构**：固定在画布左侧,支持折叠/展开,独立的对话式交互界面

**位置与尺寸**：
- 位置：固定在画布左侧(absolute定位,left: 0,top: 0)
- 折叠状态：宽度100px,全屏高度
- 展开状态：宽度400px,全屏高度
- z-index: 40(位于画布之上,节点之下)

**窗口组成**：
- **折叠/展开按钮**：位于窗口右侧边缘,圆形按钮(32×32px),蓝色背景(bg-blue-600),ChevronLeft/ChevronRight图标,悬停时背景变深
- **标题栏**：展开状态显示,高度48px,深色背景(bg-gray-900/95),包含Sparkles图标 + "AI分镜助手"标题(18px,蓝色渐变文字)
- **输入区域**：包含剧本输入框、视觉风格选择、目标媒介选择、画幅比例选择
- **生成按钮**：蓝色渐变背景,白色文字"读取并生成",包含Wand2图标
- **步骤进度显示区**：显示3个步骤的执行状态和进度条
- **输出区域**：标签页切换(九宫格/四宫格),包含提示词显示和操作按钮

**输入区域详细规格**：
- **剧本输入框**：
  - 多行文本框(textarea),最小高度150px,深色背景(bg-gray-800)
  - placeholder: "在此输入剧本内容（建议至少200字以上的完整剧本）..."
  - 圆角8px,灰色边框(border-gray-700),聚焦时蓝色边框
  - 支持滚动,自动换行
- **视觉风格选择**：
  - 下拉框(select),包含5个选项：国漫/日漫/韩漫/3D CG/真人写实
  - 深色背景,圆角6px,12px字号
- **目标媒介选择**：
  - 下拉框(select),包含4个选项：漫剧/短剧/电影/MV
  - 样式同视觉风格选择
- **画幅比例选择**：
  - 下拉框(select),包含2个选项：16:9横屏/9:16竖屏
  - 样式同视觉风格选择

**步骤进度显示区**：
- **步骤1：节拍拆解**
  - 状态图标：圆形(24px),idle状态灰色,loading状态蓝色旋转动画,completed状态绿色勾选,failed状态红色叉号
  - 步骤标题："步骤1：节拍拆解"(14px,粗体)
  - 状态描述："识别10个关键节拍，选取9个锚点"(12px,灰色)
  - 进度条：蓝色背景,高度4px,圆角,过渡动画
- **步骤2和步骤3**：样式同步骤1,分别显示"九宫格提示词"和"四宫格提示词"

**输出区域详细规格**：
- **标签页切换**：
  - 两个标签："九宫格提示词"和"四宫格提示词"
  - 激活标签：蓝色底部边框(2px),白色文字
  - 未激活标签：灰色文字,悬停时背景变深
- **提示词显示区**：
  - 深色背景(bg-gray-900/50),圆角8px,内边距16px
  - 支持滚动,最大高度400px
  - 文字：12px等宽字体(font-mono),灰色文字
  - 预格式化显示(whitespace-pre-wrap)
- **操作按钮区**：
  - "复制全部"按钮：蓝色背景,白色文字,包含Copy图标
  - "导出"按钮：灰色背景,白色文字,包含Download图标
  - 按钮间距8px,圆角6px

### 顶部导航栏布局

**整体结构**：固定高度64px,深色背景(#1a1a1a),边框底部灰色分割线(border-gray-800),z-index: 50

**左侧区域（品牌标识）**：
- Logo图标：蓝色方形容器(40×40px),圆角12px,蓝色背景渐变(bg-blue-600),内含PlaySquare图标(24×24px)
- 品牌名称：
  - 主标题："炫彩智星AI短剧工作站",蓝色到青色渐变文字(from-blue-400 to-cyan-300),18px,粗体
  - 副标题："PRO CONTENT WORKFLOW",10px,灰色大写,字母间距加宽

**中间区域（点数与功能入口）**：
- 点数显示容器：深色半透明背景(bg-gray-900/50),圆角胶囊形状,灰色边框(border-gray-800),内部横向排列：
  - 剩余点数：
    - 标签："剩余点数:",12px,灰色(text-gray-400)
    - 数值：蓝色高亮(text-blue-400),粗体,等宽数字字体(tabular-nums)
  - 分割线：垂直1px灰线(h-4 bg-gray-700)
  - 充值按钮：蓝色文字(text-blue-400),悬停变浅色,12px,粗体,点击弹出充值窗口
  - 分割线：同上
  - 个人中心按钮：
    - 图标+文字组合："个人中心",UserIcon(12px) + 文字
    - 默认灰色(text-gray-400),悬停变白色,12px,粗体
    - 点击进入个人中心页面(全屏显示,替换工作台画布)

**右侧区域（管理与用户）**：
- 后台管理按钮（仅管理员可见）：
  - Settings图标(20px)
  - 圆角方形容器,点击切换视图(workspace ↔ admin)
  - 激活状态：蓝色背景(bg-blue-600),白色图标
  - 未激活：悬停背景变深,灰色图标
  - Tooltip提示："后台管理"
- 用户菜单（下拉）：
  - 主按钮：
    - 左侧：用户邮箱前缀(user@example.com → "user"),14px,灰色背景容器
    - 右侧：圆形头像(32×32px),蓝紫渐变背景(from-blue-500 to-purple-500),显示邮箱首字母大写
    - 整体：灰色半透明背景,圆角胶囊,灰色边框,悬停时背景变深
  - 下拉菜单：
    - 触发：鼠标悬停主按钮(group-hover)
    - 位置：主按钮正下方,右对齐,间距8px
    - 容器：宽度192px,深色背景(#1a1a1a),灰色边框,圆角12px,阴影,z-index: 60
    - 内容：
      - 退出登录按钮：红色文字(text-red-400),LogOut图标(16px),悬停时红色半透明背景
    - 动画：opacity 0→100,invisible→visible,过渡效果
- 任务管理按钮（v3.4.1新增）：
  - 位置：位于个人中心按钮右侧，后台管理按钮左侧
  - 样式：圆角方形容器，深色半透明背景(bg-gray-900/50)，灰色边框(border-gray-800)
  - 图标+文字组合：List图标(16px) + "任务管理"(12px)
  - 默认状态：灰色文字(text-gray-400)，悬停变白色
  - 激活状态：蓝色背景(bg-blue-600)，白色图标和文字
  - 点击行为：打开/关闭任务管理抽屉面板
  - Tooltip提示："查看云端渲染任务"

### 任务管理抽屉面板布局（v3.4.1新增）

**功能描述**：
从顶部导航栏下拉的抽屉式面板，用于查看当前用户的所有云端渲染任务状态。

**触发方式**：
- 点击顶部导航栏的"任务管理"按钮
- 再次点击按钮或点击遮罩层关闭

**整体布局**：
- 位置：顶部导航栏正下方，从顶部滑入/滑出
- 宽度：100%屏幕宽度
- 高度：固定400px
- z-index: 55（位于导航栏之下，画布之上）
- 动画：滑动动画(duration-300ms)，打开时从translateY(-100%)到translateY(0)，关闭时反向

**视觉样式**：
- 背景：深色半透明背景(bg-gray-900/98)，轻微模糊效果(backdrop-blur-sm)
- 边框：底部灰色分割线(border-b border-gray-800)
- 阴影：shadow-2xl，增强层次感
- 内边距：24px上下，32px左右

**标题栏**：
- 高度：48px
- 左侧：List图标(20px，蓝色) + "任务管理"标题(18px，白色，粗体)
- 右侧：关闭按钮(X图标，16px，灰色，悬停时红色)
- 样式：底部灰色分割线(border-b border-gray-700)

**任务列表区域**：
- 容器：高度calc(100% - 48px)，支持滚动(overflow-y-auto)
- 空状态：居中显示灰色文字"暂无任务"(text-gray-500，14px) + 云图标(Cloud，40px)

**任务列表表格**：
- 布局：表格形式(table)，固定表头
- 表头：深色背景(bg-gray-800/50)，灰色文字(text-gray-400，12px，粗体，大写)
- 列定义：
  1. **任务ID**：宽度150px，左对齐，等宽字体(font-mono，10px)，灰色文字
  2. **任务类型**：宽度120px，左对齐，带图标(Sparkles，12px) + 文字(细节重绘/其他类型)
  3. **引擎**：宽度100px，居中，彩色标签(RunningHub蓝色/其他橙色)
  4. **状态**：宽度120px，居中，彩色标签(详见下方)
  5. **进度**：宽度200px，居中，进度条(仅running状态显示)
  6. **创建时间**：宽度180px，右对齐，灰色文字(12px)
  7. **耗时**：宽度100px，右对齐，灰色文字(12px，实时更新)

**状态标签样式**：
- queued（排队中）：黄色背景(bg-yellow-500/20)，黄色文字(text-yellow-400)，Clock图标
- submitted（已提交）：蓝色背景(bg-blue-500/20)，蓝色文字(text-blue-400)，Send图标
- running（运行中）：蓝色背景(bg-blue-500/20)，蓝色文字(text-blue-400)，Loader2旋转动画图标
- uploading（上传中）：紫色背景(bg-purple-500/20)，紫色文字(text-purple-400)，Upload图标
- succeeded（完成）：绿色背景(bg-green-500/20)，绿色文字(text-green-400)，CheckCircle图标
- failed（失败）：红色背景(bg-red-500/20)，红色文字(text-red-400)，XCircle图标
- cancelled（已取消）：灰色背景(bg-gray-500/20)，灰色文字(text-gray-500)，Ban图标
- 标签样式：圆角胶囊(rounded-full)，内边距(px-3 py-1)，12px字号，图标+文字组合

**进度条样式**（仅running状态显示）：
- 外层容器：宽度100%，高度4px，深色背景(bg-gray-700)，圆角(rounded-full)
- 内层进度：蓝色背景(bg-blue-500)，高度4px，圆角，过渡动画(transition-all)
- 进度百分比：进度条下方显示(10px，灰色文字)

**表格行样式**：
- 未选中：深色背景(bg-gray-800/30)，边框底部灰线(border-b border-gray-800)
- 悬停：背景变亮(bg-gray-700/50)，过渡效果(transition-colors)
- 高度：56px，垂直居中对齐
- 文字：白色(text-white)，14px

**刷新机制**：
- 自动刷新：每3秒自动轮询一次（仅在面板打开状态）
- 手动刷新：标题栏右侧添加刷新按钮(RotateCw图标，16px)，点击立即刷新
- 刷新提示：刷新中显示旋转动画

**数据来源**：
- API端点：`GET /api/render-tasks?status=queued,submitted,running,uploading,succeeded,failed,cancelled&limit=50`
- 筛选条件：自动筛选当前登录用户的任务（后端根据Token/Session解析userId）
- 排序规则：按创建时间倒序（最新的在最前）

**遮罩层**：
- 背景：黑色半透明(bg-black/30)
- 位置：覆盖整个画布区域
- z-index: 54（位于面板之下，画布之上）
- 点击行为：关闭抽屉面板
- 动画：淡入淡出(opacity 0→30%→0)

**响应式处理**：
- 小屏幕(<768px)：高度调整为80vh，内边距减小到16px
- 表格列宽度自动调整，优先显示核心信息（任务ID、状态、进度）

### 画布交互规则

**鼠标光标样式**:
- **默认状态**:鼠标箭头(cursor: default)
- **按住空格键**:显示抓手光标(cursor: grab),可拖拽移动画布
- **按住中键**:显示抓手光标(cursor: grab),可拖拽移动画布
- **拖拽移动画布时**:显示抓取中光标(cursor: grabbing)

**鼠标操作**:
- **左键点击节点**:选中节点,节点及其参数区提升到最上层
- **左键拖拽节点**:按住节点卡片拖动,可随意移动节点位置
- **左键拖拽连接点**:从节点正中央的圆形连接点拖出连线,连接到其他节点的连接点,建立节点间的数据流关系
  - **上传下载节点多输出连线**（v3.6.0新增）:从上传下载节点的输出连接点拖拽连线到目标节点的输入连接点,松开鼠标时弹出图片选择菜单（缩略图网格），点击选择某张图片后连接线创建完成，连接线中间显示编号标签（如"#2"）
- **左键拖拽缩放点**:拖拽节点右下角的正方形缩放点,可放大缩小节点尺寸
- **左键点击图片**:点击节点卡片中的图片,图片放大铺满屏幕,背景半透明遮罩,再次点击空白处或按ESC键缩回
- **左键拖拽画布空白处**:框选节点,拖拽出矩形选区,框选范围内的所有节点
- **右键点击画布空白处**:弹出菜单,列出所有节点类型(剧本、角色、场景、溶图、导演工作台、分镜、图片编辑、裁切、超分、上传、视频),点击菜单项在鼠标位置创建对应节点
- **右键点击节点**:弹出操作菜单,包含:
  - 复制:复制当前节点,包括所有参数和数据
  - 删除:删除当前节点及其所有连线
  - 锁定位置:锁定节点位置,防止误操作移动

**键盘+鼠标组合操作**:
- **空格+左键拖拽**:按住空格键,拖拽鼠标左键,移动整个画布视图
- **Shift+滚轮**:按住Shift键,滚动鼠标滚轮,放大或缩小画布(以鼠标位置为中心)
- **Ctrl+Z**:撤销上一步操作(支持节点创建、删除、移动、参数修改等)

**纯鼠标操作**:
- **滚轮滚动**:在画布空白处滚动鼠标滚轮,上下移动画布视图
- **中键拖拽**:按住鼠标中键(滚轮按钮),拖拽移动整个画布视图

**键盘操作**:
- **ESC键**:关闭图片放大预览,或取消当前选择

### 卡片式节点设计(参考图片1.png、图片2.png)

每个节点显示为圆角矩形卡片,具体规范:

**默认状态(参考图片2.png)**:
- **节点标题**:位于卡片外部顶部,节点类型名称(如"角色生成"、"溶图"、"分镜生成"),字号14-16px,颜色浅色(#e0e0e0)
- **画面预览框**:圆角矩形(圆角半径8-12px),深色背景(#2a2a2a或类似),悬浮阴影效果,显示生成的图片缩略图或占位图标
- **连接点**:位于卡片边框正中央(上下左右四个方向各一个),圆形小点(直径6-8px),用于拖拽连线到其他节点,建立数据流关系
- **缩放点**:位于卡片右下角,正方形小点(边长8-10px),用于拖拽调整节点尺寸
- **状态**:简洁模式,不显示参数区和按钮,保持画布整洁

**悬停状态(参考图片1.png)**:
- **画面预览框**:保持显示
- **参数区(弹出浮层)**:从节点下方弹出,浮层覆盖显示(不挤占画布空间),深色背景(#1a1a1a或类似),圆角8px,包含:
  - 提示词输入框:多行文本框,显示当前提示词,支持编辑
  - 参数选择控件:横向排列,包括:
    - 模型选择:下拉框,显示当前选择的模型(如"Gemini 2.5")
    - 图片尺寸:下拉框,显示比例(如"16:9")
    - 其他参数:根据节点类型显示(风格、数量、超分倍率等)
  - 操作按钮:主按钮(如"生成"、"溶图"、"上传"、"AI优化"),蓝色背景(#00b3ff或类似),圆角,padding 8px 16px
- **动画效果**:淡入动画(fade in),持续时间约200-300ms

**三角按钮**:
- **位置**:位于节点卡片下边框中间位置
- **尺寸**:宽高各12px
- **颜色**:未展开时灰色,展开后蓝色(高亮色)
- **方向**:未展开时朝下(▼),展开后朝上(▲)

**交互规则**:
- **触发显示**:点击节点下边框中间的三角按钮,参数区从下方淡入显示,三角符号旋转向上,颜色变为蓝色
- **关闭方式**:
  - 方式1:再次点击三角按钮,参数区淡出消失,三角符号旋转向下,颜色变为灰色
  - 方式2:点击节点以外的任何地方(画布空白区域、其他节点、顶部菜单等),参数区立即淡出消失,三角符号重置
- **参数保存**:用户修改的所有参数(提示词、模型选择、尺寸等)实时保存到节点数据中,参数区消失后数据不丢失,下次打开时依然保留
- **层级管理**:当用户点击某个节点时,该节点及其参数区提升到最上层,覆盖其他节点

**参数配置区域样式规范**(v1.6统一):
- **统一样式原则**:除剧本节点、角色节点、场景节点外,所有节点参数配置区域采用简洁统一的样式
- **表单控件**:统一使用FORM_STYLES样式常量(label、input、select、textarea、fieldWrapper)
- **辅助组件**:统一使用EditPromptButton(编辑提示词)、GenerateButton(生成按钮)、TemplateButtons(模板管理)
- **布局规范**:扁平化布局,2列网格(grid-cols-2),无嵌套分组标题
- **焦点样式**:移除自定义focus-ring样式,统一使用focus:outline-none和focus:border-gray-600

**不同节点类型的内容差异**:
- **剧本节点**:
  - 画面预览:无(纯文本节点)
  - 参数区:剧本文本输入框、上传txt文件按钮、"解析剧本"按钮
  - 特殊性:不显示悬停参数配置区

- **角色/场景节点**(参考样式):
  - 画面预览:生成的角色/场景图片
  - 参数区:2列网格(名称、风格)、AI模型下拉框、上传参考图按钮、编辑提示词按钮、生成按钮
  - 样式:简洁扁平,所有控件使用FORM_STYLES

- **溶图节点**:
  - 画面预览:输入图片缩略图网格 + 融合后的图片
  - 参数区:补充说明文本框(含模板按钮)、AI模型下拉框、图片比例下拉框、编辑提示词按钮、溶图融合按钮
  - 样式:采用角色节点简洁样式,移除自定义focus样式

- **导演工作台节点**(v1.18全面重构):
  - 画面预览:原始图片 + 调整后的镜头图
  - 参数区:扁平化布局,2列网格排列:
    - 第1行:镜头角度(10个专业选项)、景别(10个专业选项)
    - 第2行:AI模型(全宽)
    - 编辑提示词按钮、生成镜头按钮
  - **镜头角度选项**(10个):平视角度、低角度、高角度、俯视/鸟瞰视角、虫视角、荷兰角/倾斜角、过肩镜头、主观视角、自拍角度、地面视角
  - **景别选项**(10个):极远景镜头、远景镜头/长镜头、全身镜头、中远景镜头、牛仔镜头、中景镜头、中近景、近景镜头、极近景镜头、微距镜头
  - 样式:移除镜头运动、构图规则、光源类型、色彩科学配置项,聚焦镜头语言核心参数

- **分镜节点**:
  - 画面预览:原始图片 + 9宫格分镜图
  - 参数区:
    - AI模型下拉框
    - 图片比例下拉框
    - **补充说明文本框**（`userNote`字段，高度80px，placeholder："描述分镜要求，如镜头角度、情节展开方式等..."）
    - 编辑提示词按钮(标准尺寸，点击打开弹窗编辑完整提示词，保存到`prompt`字段)
    - 生成分镜按钮
  - 样式:采用角色节点简洁样式,EditPromptButton改为标准尺寸
  - 生成方式:固定为9个不同角度(同一场景,不同镜头),不再支持9个不同情节模式
  - **提示词拼接逻辑**(v3.1.0优化):最终提示词 = 固定模板 + 系统保真提示词 + 补充说明(userNote) + 编辑提示词(prompt)
  - **系统保真提示词**(v3.1.0新增):"严格保持参考图中的人物五官（脸型、眼睛大小、鼻梁高度、嘴巴形状）、发型、服装颜色和款式完全一致，禁止五官变形，禁止比例失调，禁止风格突变。Strictly preserve all facial features (face shape, eye size, nose bridge height, mouth shape), hairstyle, clothing color and style from the reference image. Absolutely no facial distortion, no proportion changes, no style shifts. Each panel must show the exact same character appearance."
  - **展开模式**(v3.0.5新增,v3.0.6优化,v3.2.0批量并发):
    - **触发方式**(v3.0.6修复):
      - **左键点击格子** → 放大预览完整宫格图(全屏显示)
      - **右键点击格子** → 打开递归展开编辑窗口
      - 悬停提示:"左键放大 / 右键展开"
    - **交互流程**:
      1. 用户右键点击某一格(如第5格)
      2. 立即弹出"编辑提示词"窗口(复用现有编辑提示词弹窗组件)
      3. 窗口顶部新增"宫格数量"下拉框(4宫格/9宫格可选)
      4. 窗口中显示提示词输入框,预填原分镜节点的提示词(用户可修改)
      5. 用户编辑完提示词后点击"生成展开面板"按钮
      6. **编辑窗口立即关闭**(v3.0.6新增),AI生成任务在后台继续执行,不阻塞用户操作
      7. 生成完成后自动弹出独立的分镜展开面板,显示新生成的宫格图
    - **批量并发生成机制**(v3.2.0新增):
      - **核心特性**:支持连续提交多个展开任务,不阻塞UI,后台并发处理
      - **用户操作流程**:
        1. 用户右键第5格 → 编辑窗口 → 点击生成 → 窗口立即关闭,任务提交
        2. 立即右键第7格 → 编辑窗口 → 点击生成 → 窗口立即关闭,任务提交
        3. 再右键第9格 → 编辑窗口 → 点击生成 → 窗口立即关闭,任务提交
        4. 三个任务同时在后台队列中处理,展开面板按生成完成顺序陆续弹出
      - **任务队列架构**:
        - **队列隔离**:每个分镜节点独立队列,互不干扰
        - **并发控制**:每个分镜节点固定最多3个任务同时运行
        - **全局并发**:多个分镜节点可同时运行,总并发数 = 分镜节点数 × 3
        - **队列共享**:底层复用TaskQueueManager系统,但按节点ID分组管理
        - **取消范围**:点击某节点的×只取消该节点的展开任务,不影响其他节点
      - **小角标状态显示**(实时更新):
        - **位置**:分镜节点标题栏右侧
        - **显示内容**:本节点的运行中和排队任务数量,如"运行中:3 排队:2"
        - **样式**:深色半透明背景(bg-gray-800/80),蓝色文字(text-blue-400),圆角胶囊形状,10px字号,内边距4px 8px
        - **快捷取消**:角标内部右侧显示×图标(类似关闭按钮),点击直接取消所有展开任务,无确认对话框
        - **取消反馈**:点击×后,角标显示"取消中...",立即停止API调用,等所有任务停止后角标消失
        - **更新时机**:任务提交、开始运行、完成、失败、取消时实时刷新
        - **无任务时**:不显示小角标
      - **展开面板自动排列规则**:
        - **第一级展开**:
          - 起始位置:第一个展开面板出现在分镜节点右侧100px处
          - 排列方向:横向优先(一行一行排)
          - 横向间距:动态计算,根据前一个面板的实际宽度(用户可能手动调整过) + 固定间距20px
          - 换行条件:当下一个面板的右边缘超过用户当前可见视口宽度时,自动换行到下一行
          - 换行间距:根据上一行最高的面板高度 + 固定间距20px
          - 示例:面板1(宽400px) → 面板2在面板1右侧420px → 面板3在面板2右侧(根据面板2实际宽度) → 超出视口宽度,面板4换到第二行
        - **多级展开**(递归展开):
          - 起始位置:子展开面板出现在父展开面板下方100px处
          - 相对定位:子面板与父面板保持相对位置关系,父面板被拖拽时,子面板跟随移动
          - 独立排列:子面板的后续同级面板继续按横向优先规则排列
          - 示例:展开面板A的第3格生成展开面板B(在A下方100px) → A的第5格生成展开面板C(在A下方100px,B右侧420px) → 用户拖拽A,B和C跟随移动
        - **动态调整**:
          - 用户手动调整展开面板大小后,后续生成的面板按调整后的实际尺寸计算排列位置
          - 已生成的面板不会自动重新排列,保持用户手动调整的位置
      - **失败处理机制**:
        - **失败标记**:
          - 位置:9宫格图片上,失败的格子(如第7格)覆盖红色"失败"标记
          - 样式:红色半透明背景(bg-red-500/80),白色叹号图标(AlertCircle,24px),居中显示
          - 悬停提示:"生成失败,点击重试"
        - **重试操作**:
          - 触发方式:点击失败标记
          - 交互:重新打开编辑窗口,提示词预填上次失败时用户编辑的内容(从localStorage读取)
          - 流程:重新走右键→编辑→生成的完整流程,原失败标记消失
          - 存储规则:失败提示词存储在浏览器localStorage中,页面刷新后失败标记和提示词记忆均清空
        - **错误继续**:第7格失败不影响第9格继续生成,失败的任务不弹出展开面板,只在9宫格上标记失败
      - **展开面板弹出顺序**:
        - 按生成完成顺序弹出,不等待前面的任务
        - 示例:用户依次提交第5、7、9格展开任务,如果第9格先完成,则第9格展开面板先弹出
      - **视觉连接线处理**:
        - 紫色虚线(连接展开面板和源格子)可能重叠,不做智能避让
        - 连接线保持简单绘制,重叠不影响操作
      - **多分镜节点场景**:
        - 画布上有多个分镜节点时,每个节点独立管理自己的展开任务队列
        - 小角标各显示各的统计(分镜节点1显示"运行中:2 排队:1",分镜节点2显示"运行中:1 排队:1")
        - 点击某节点小角标的×,只取消该节点的展开任务
        - 总并发数可能超过3个(例如2个分镜节点各3个任务,总共6个并发)
      - **任务状态持久化**:
        - 用户切换到其他节点工作后再回来,小角标实时显示最新状态
        - 已生成的展开面板直接显示在画布上
        - 页面刷新后任务队列和失败标记均清空重置
    - **分镜展开面板**:
      - **形态**:类似素材管理弹窗,可拖拽移动、可调整大小(拖拽右下角缩放手柄)、可右键删除
      - **视觉连接**:
        - 紫色虚线:展开面板与被点击的源格子之间,表明展开来源关系
        - 橙色虚线(v3.0.6新增):展开面板连接到其他节点时,表明数据流向
      - **连接功能**(v3.0.6新增):
        - **输入连接点**:左侧蓝色圆点(w-3 h-3),悬停放大(hover:scale-150),2px蓝色边框,接收上游数据(保留扩展性)
        - **输出连接点**:右侧绿色圆点(w-3 h-3),悬停放大(hover:scale-150),2px绿色边框,可拖拽连接到编辑节点、视频节点等
        - **连接线可视化**:橙色虚线(stroke:#fb923c, strokeWidth:2, strokeDasharray:5,5),连接状态持久化存储(expandPanelConnections)
        - **删除清理**:删除展开面板时自动清理所有相关连接关系
      - **数据传递**(v3.0.6新增):
        - 连接到IMAGE_EDIT节点:传递完整宫格图到`node.content.image`,无需裁切
        - 连接到VIDEO节点:创建或更新素材管理弹窗,添加完整宫格图到素材列表
        - 连接到其他节点:传递完整宫格图
        - **重要**:直接传递完整宫格图,不执行图片裁切操作,保持数据传递简洁高效
      - **生命周期**:一直存在直到用户右键删除,不会自动消失
      - **面板内容**:
        - 标题栏:"分镜展开 - 第X格"(X为被点击的格子编号,如"第5格")
        - 新生成的4宫格或9宫格图片
        - 每一格同样支持左键放大预览、右键递归展开(多级展开,理论上无限层级)
      - **UI实现细节**:
        - 标题栏:高度40px,深色半透明背景(bg-gray-800/80),紫色标题"分镜展开 - 第X格"(text-purple-400,14px,粗体),整个标题栏可拖拽(cursor-move)
        - 宫格图显示区:内边距12px,支持滚动(overflow-auto),展示新生成的宫格图(保持16:9宽高比,圆角8px)
        - 缩放手柄:位于右下角(16×16px,西北-东南双向箭头光标),最小尺寸限制宽度≥400px,高度≥300px
        - 整体容器:absolute定位,紫色边框(border-2 border-purple-500/50),深灰色背景(bg-gray-900),圆角12px,阴影shadow-2xl,z-index: 50
        - 左侧输入点:absolute定位,left-0,top-1/2,-translate-y-1/2,蓝色圆形连接点
        - 右侧输出点:absolute定位,right-0,top-1/2,-translate-y-1/2,绿色圆形连接点
        - 紫色连接线:从面板指向源格子,紫色细线(stroke-purple-400),虚线样式(stroke-dasharray)
        - 橙色连接线:从面板右侧输出点到目标节点左侧输入点,橙色细线(stroke-#fb923c),虚线样式
      - **多级展开逻辑**:
        - 第1级:原9宫格 → 右键第5格 → 展开面板A(显示第5格的4/9宫格)
        - 第2级:展开面板A的宫格 → 右键第3格 → 展开面板B(显示第3格的4/9宫格)
        - 第N级:理论上支持无限层级展开,每个展开面板独立存在,可同时查看多个层级
      - **坐标系统**(v3.0.6技术细节):
        - 展开面板位置:使用屏幕绝对坐标(`position: absolute, left: Xpx, top: Ypx`)
        - SVG连接线:在transform容器内,需要坐标转换
        - 转换公式:`canvasX = (screenX - pan.x) / scale`
        - 确保连接线随画布缩放和平移动态调整位置

- **图片编辑节点**:
  - 画面预览:9宫格图(叠加格子选择器) + 裁切后的图片网格
  - 参数区:无参数配置区域,不显示悬停浮层
  - 交互:直接在画面预览区点击勾选格子
  - **图片显示优先级**(v3.0.6修复):
    1. 优先显示`node.content.image`(展开面板连接传递的完整宫格图)
    2. 次优显示`node.content.sourceImages`数组(备用格式)
    3. 最后检查上游节点`inputIds`的图片
  - **来源提示**(v3.0.6新增):显示"📷 图片来源: 展开面板连接"或其他来源标识

- **超分节点**(v3.6.0模型更换):
  - 功能:使用 gemini-3-pro-image-preview 进行图生图，模拟超分效果，提升图片清晰度
  - 画面预览:输入图片网格 + 清晰度提升后的图片网格
  - 参数区:
    - 清晰度档位下拉框（2K / 4K / 8K）
    - 宽高比选择（16:9 / 9:16 / 1:1 / 4:3）
    - AI模型选择（固定为 gemini-3-pro-image-preview）
    - 清晰度提升按钮
  - 样式:已采用简洁样式,无需修改
  - **系统保真提示词**(v3.1.0新增，v3.6.0保持):自动追加"严格保持输入图片的所有内容、构图、人物外观、场景布局完全一致。仅对图片进行细节优化和清晰度提升，不改变任何主体元素。Strictly preserve all content, composition, character appearance, and scene layout from the input image. Only enhance details and clarity without changing any subject elements."

- **上传下载节点**:
  - 画面预览:待处理图片网格 + 进度条 + 处理结果列表,未处理时显示占位符(灰色Upload/Download图标40px + "等待处理"灰色大写文字,与其他节点统一样式)
  - 参数区:
    - **上传功能**:显示待上传图片数量(Base64格式)和"上传到服务器"按钮
    - **下载功能**:显示上游图片URL数量 + URL输入框(支持手动输入多个URL,换行分隔) + "下载并压缩"按钮
  - 交互:
    - 上传:点击"上传到服务器"按钮后批量上传所有Base64图片到腾讯云服务器,转换为HTTPS URL
    - 下载:点击"下载并压缩"按钮后下载所有URL图片,自动压缩>1MB的图片至<1MB,统一转换为JPG格式Base64
  - **多输出选择功能**（v3.6.0新增）:
    - **触发方式**:从上传下载节点的输出连接点拖拽连线到目标节点的输入连接点,松开鼠标时弹出图片选择菜单
    - **选择菜单**:
      - **位置**:在目标节点的输入连接点附近弹出（贴近鼠标松开位置）
      - **布局**:缩略图网格形式,每个选项显示一张图片的缩略图
      - **缩略图尺寸**:120×120px,圆角8px,灰色边框2px
      - **编号显示**:每个缩略图左上角显示编号标签（#1、#2、#3...）,黑色半透明背景(bg-black/60),白色文字,10px字号
      - **悬停效果**:悬停时缩略图边框变为蓝色,轻微放大(scale-105)
      - **点击行为**:点击某个缩略图后,菜单关闭,连接线创建完成,该图片与连接线绑定
      - **取消连接**:点击菜单外部或按ESC键取消连接,连接线消失
    - **连接线标签**:
      - **显示位置**:连接线中间位置
      - **标签样式**:深色半透明背景(bg-gray-800/90),蓝色文字(text-blue-400),圆角胶囊形状(rounded-full),内边距(px-2 py-1),12px字号,显示编号（如"#2"）
      - **固定显示**:标签始终显示,不随鼠标悬停变化
    - **数据传递规则**:
      - 下游节点通过 `node.content.images` 接收图片数据（数组形式，但只包含一个元素，即用户选择的那张图片）
      - 未连接的图片不传递给任何下游节点（丢弃）
    - **连接线数据结构**:
      - 标准连接线: `{from: "node1", to: "node2"}`
      - 多输出连接线: `{from: "node1", to: "node2", imageIndex: 2}` (imageIndex表示选择第几张图片，从0开始计数)
    - **旧版连接兼容性**:
      - 已有的旧版连接（无imageIndex字段）在加载工作流时会提示用户"需要重新选择图片"
      - 用户点击该连接线时,自动弹出选择菜单,选择后更新连接线数据
  - **服务器配置** (v1.14新增):
    - 服务器地址: 43.154.80.163 (juxian12345.cn)
    - 上传接口: `POST https://juxian12345.cn/api/upload/image`
    - 后端技术: Node.js + Express + Multer
    - 存储位置: `/var/www/uploads/images/`
    - 访问URL格式: `https://juxian12345.cn/uploads/images/时间戳-随机字符串.jpg`
    - 文件命名规则: `时间戳(20250101083045) + 随机字符串(a3f2b9c1) + 扩展名(.jpg)`
    - 定时清理: 每小时自动清理超过24小时的图片
    - 运行端口: 3002
    - 进程管理: PM2守护进程
    - 反向代理: Nginx配置SSL证书和静态文件服务
    - 详细部署文档: `server/DEPLOY.md`
  - **压缩逻辑** (v1.16新增):
    - 只压缩大于1MB的图片
    - 压缩后统一转换为JPG格式
    - 压缩目标:<1MB
    - 输出格式:Base64编码的JPG图片
  - **典型使用场景** (v1.16新增):
    - 火山模型返回URL → 上传下载节点(下载+压缩) → Gemini模型(需要Base64<1MB)

- **视频节点**:
  - 画面预览:生成的视频列表(可播放、可全屏),未生成时显示占位符(灰色Film图标40px + "等待生成"灰色大写文字,与其他节点统一样式)
  - 参数区:视频生成模式下拉框(首帧视频/首尾帧视频/文本视频)、视频动作描述文本框(含模板按钮)、AI模型下拉框、画幅比例下拉框、编辑提示词按钮(标准尺寸)、生成视频按钮
  - 样式:采用角色节点简洁样式,EditPromptButton改为标准尺寸
  - **素材管理弹窗**(v2.0新增):
    - **触发条件**:当任何节点向视频节点输入图片时,视频节点右侧自动弹出素材弹窗
    - **弹窗形态**:类似节点的卡片形态,可拖拽移动、可调整大小(拖拽右下角缩放点)、可右键删除
    - **视觉连接**:素材弹窗与视频节点之间用线相连接,表明弹窗属于该视频节点
    - **弹窗生命周期**:弹窗一直存在直到用户右键删除,不会自动消失
    - **多次输入行为**:如果用户先连了一个图片节点,素材弹窗出现;再连另一个图片节点,图片追加到现有弹窗中
    - **图片初始顺序**:按连接先后顺序排列
    - **图片默认状态**:默认全不选(无勾选状态)
    - **弹窗内容**:
      - 标题:"素材管理"
      - 缩略图网格:展示所有输入图片的缩略图,支持无限容纳
      - 图片操作:
        - 拖拽:改变图片先后顺序
        - 右键删除:移除不需要的图片
        - 勾选:点击图片显示勾选标记(蓝色边框+右上角勾选图标),再次点击取消勾选
    - **生成模式约束**:
      - **首帧视频模式**:用户必须手动选定1张图片,未选定时禁用生成按钮,显示"请选定1张图片"
      - **首尾帧视频模式**:用户必须选定至少2张图片,未选定或少于2张时禁用生成按钮,显示"请选定至少2张图片",系统自动将选定的第一张图片设为首帧,第二张图片设为尾帧
      - **文本视频模式**:无需选定任何图片,直接根据文本生成,生成按钮始终可用
    - **数据传输规则**:向AI后端发送请求时,仅发送在素材弹窗中被用户勾选的图片及其顺序,未勾选的图片不参与数据传输
    - **UI实现细节**:
      - **标题栏**:
        - 高度:40px,深色半透明背景(bg-gray-800/80),底部灰色边框
        - 左侧:翠绿色标题"素材管理"(text-emerald-400,14px,粗体)
        - 右侧:选中计数显示"X/Y 已选定"(10px,灰色text-gray-500),实时更新
        - 整个标题栏可拖拽(cursor-move),用于移动弹窗位置
      - **素材网格容器**:
        - 内边距:12px,高度calc(100% - 40px),支持滚动(overflow-auto)
        - 网格布局:2列(grid-cols-2),间距8px(gap-2)
        - 无素材时:居中显示灰色文字"暂无素材"(text-gray-500,14px)
        - 滚轮事件:阻止冒泡(stopPropagation),避免触发画布缩放
      - **素材缩略图卡片**:
        - 宽高比:16:9(aspect-video),圆角8px,溢出隐藏
        - 未选中状态:灰色边框(border-gray-700)
        - 选中状态:翠绿色2px粗边框(ring-2 ring-emerald-500)
        - 拖拽中状态:半透明(opacity-50)
        - 拖拽悬停状态:蓝色边框(ring-2 ring-blue-400)
        - 悬停效果:翠绿色边框高亮(hover:ring-2 hover:ring-emerald-400)
        - 图片:w-full h-full object-cover,禁止原生拖拽(draggable=false)
        - 选中标记:绝对定位右上角,翠绿色圆形背景,Check图标(12px,白色)
        - 序号标记:绝对定位左下角,黑色半透明背景(bg-black/60),白色文字"#1"(10px),圆角
        - 拖拽排序:支持onDragStart/onDragOver/onDrop事件,阻止事件冒泡
        - 点击事件:切换选中状态,阻止事件冒泡
        - 右键事件:删除素材,弹出确认对话框
      - **缩放手柄**:
        - 位置:弹窗右下角(absolute bottom-0 right-0)
        - 尺寸:16×16px,西北-东南双向箭头光标(cursor-nwse-resize)
        - 视觉标记:右下角小方块(w-2 h-2,翠绿色半透明bg-emerald-500/50,圆角)
        - 最小尺寸限制:宽度≥300px,高度≥200px
        - 拖拽逻辑:基于scale计算位移,动态更新弹窗尺寸
      - **整体容器样式**:
        - 定位:absolute,根据position坐标定位,z-index: 50
        - 背景:深灰色(bg-gray-900),翠绿色边框(border-2 border-emerald-500/50)
        - 圆角:12px(rounded-xl),阴影:shadow-2xl
        - 默认尺寸:可由用户调整,初始尺寸根据内容自适应
      - **性能优化**:
        - 使用useRef保存scale和回调,避免闭包问题
        - 拖拽事件监听器挂载到window,移除依赖避免频繁重建
        - 所有鼠标事件阻止冒泡,防止触发画布交互

**编辑提示词弹窗(v1.10新增)**:
- **触发方式**:用户在任何支持提示词编辑的节点(角色、场景、溶图、导演工作台、分镜、视频)中点击"编辑提示词"按钮
- **窗口定位**:
  - 窗口中心对齐父节点中心
  - 窗口固定宽度700px,不随画布缩放改变
  - 窗口跟随画布平移:当用户拖动画布时,窗口随父节点一起移动,保持相对位置不变
  - 窗口悬浮在节点正上方,视觉上覆盖节点主体
- **视觉效果**:
  - 窗口具有最高z-index(9999),确保在所有节点和参数区之上
  - 窗口背景深色(#1a1a1a),圆角(rounded-2xl),边框(border-gray-700),阴影效果
- **窗口内容**:
  - 标题栏:显示"编辑提示词"文字 + 关闭按钮(X)
  - 提示词文本框:多行文本框(400px高),显示当前提示词,支持编辑
  - 字符计数:实时显示提示词字符数
  - 操作按钮:"保存"(蓝色)、"取消"(灰色)
- **交互规则**:
  - 点击"保存"按钮:将编辑后的提示词保存到节点的`prompt`字段,关闭弹窗
  - 点击"取消"按钮:放弃编辑,关闭弹窗
  - 点击右上角关闭按钮(X):等同于"取消"
  - ESC键:关闭弹窗(等同于"取消")
- **节点特定性**:每个节点打开的弹窗都相对于该节点定位,例如视频节点打开的弹窗始终在视频节点上方,角色节点打开的弹窗始终在角色节点上方

### 充值窗口布局

- **触发方式**:顶部导航栏点击"充值"按钮,弹出充值窗口(模态窗口)
- **窗口尺寸**:固定宽度600px,高度自适应,居中显示,背景半透明遮罩
- **窗口内容**(纵向排列):
  - **标题栏**:"充值点数" + 关闭按钮(X)
  - **固定套餐区域**:
    - 标题:"充值套餐"
    - 4个套餐卡片,横向排列,2行2列网格布局:
      - 卡片1: "100元" 大字号 + "获得5000点" 小字号
      - 卡片2: "200元" + "获得12000点" + "送2000点"标签(橙色)
      - 卡片3: "500元" + "获得30000点" + "送5000点"标签(橙色)
      - 卡片4: "1000元" + "获得100000点" + "送90000点"标签(红色)
    - 选中状态:卡片边框高亮(蓝色),其他卡片半透明
  - **自定义金额区域**:
    - 标题:"自定义金额"
    - 输入框:占位符"请输入充值金额(50-10000元)",数字输入
    - 实时计算显示:"可获得XX点"(灰色文字,根据100元=5000点比例计算)
    - 限制提示:"最低50元(2500点),最高10000元"(小字号,灰色)
  - **支付方式选择**:
    - 标题:"支付方式"
    - 两个按钮:
      - 微信支付按钮:绿色背景,微信图标 + "微信支付"文字
      - 支付宝按钮:蓝色背景,支付宝图标 + "支付宝"文字
    - 选中状态:按钮边框高亮,其他按钮半透明
  - **确认按钮**:
    - "确认充值"按钮,蓝色背景,全宽,圆角
    - 未选择套餐/未输入金额/未选择支付方式时按钮置灰不可点击
- **交互流程**:
  - 用户选择固定套餐或输入自定义金额
  - 用户选择支付方式(微信/支付宝)
  - 点击"确认充值"按钮,调用后端API创建订单
  - 显示支付二维码或跳转支付页面
  - 前端轮询订单状态(每3秒查询一次)
  - 支付成功后窗口自动关闭,顶部点数余额实时更新

### 个人中心布局

- **触发方式**:顶部导航栏点击"个人中心"按钮,进入个人中心页面(全屏显示,替换工作台画布)
- **整体布局**:左侧菜单 + 右侧内容区(与后台管理界面保持一致风格)
- **左侧菜单**:
  - 固定宽度200px,深色背景(#1a1a1a)
  - 三个菜单项(纵向排列):
    - "个人信息"(默认选中)
    - "充值记录"
    - "点数消耗记录"
  - 选中状态:菜单项背景高亮(#2a2a2a),左侧蓝色竖条标识
- **右侧内容区**:
  - 占据剩余空间,深色背景(#0a0a0a)
  - 根据左侧菜单选择显示对应内容:

**个人信息页面**:
- **个人信息卡片**:
  - 标题:"个人信息"
  - 信息字段(纵向排列,label + value):
    - 邮箱:(只读,灰色文字)
    - 手机号:(只读,灰色文字)
    - 注册时间:(只读,灰色文字)
    - 当前点数余额:(实时显示,大字号,蓝色高亮)
  - 操作按钮:"修改密码"按钮(蓝色,圆角)
- **修改密码弹窗**:
  - 触发:点击"修改密码"按钮
  - 窗口内容:
    - 旧密码输入框(密码遮蔽)
    - 新密码输入框(密码遮蔽)
    - 确认新密码输入框(密码遮蔽)
    - "确认修改"按钮 + "取消"按钮

**充值记录页面**:
- **充值记录表格**:
  - 标题:"充值记录"
  - 表格列:
    - 订单号(宽度150px,左对齐)
    - 充值时间(宽度180px,左对齐)
    - 充值金额(宽度100px,右对齐,橙色)
    - 获得点数(宽度100px,右对齐,蓝色)
    - 订单状态(宽度120px,居中,带颜色标签):
      - 待支付(黄色)
      - 已支付(绿色)
      - 已取消(灰色)
      - 支付失败(红色)
  - 分页:每页显示20条记录,底部分页器
  - 无数据时显示:"暂无充值记录"(灰色,居中)

**点数消耗记录页面**:
- **消耗记录表格**:
  - 标题:"点数消耗记录"
  - 表格列:
    - 消费时间(宽度180px,左对齐)
    - 消费类型(宽度150px,左对齐,带图标):
      - 生成图片(图片图标)
      - 生成视频(视频图标)
    - 消耗点数(宽度100px,右对齐,红色,显示"-XX点")
    - 剩余点数(宽度100px,右对齐,蓝色)
  - 分页:每页显示20条记录,底部分页器
  - 无数据时显示:"暂无消费记录"(灰色,居中)

### 登录注册界面

- **注册页面**:
  - 标题"注册炫彩智星AI短剧工作站"
  - 邮箱输入框
  - 手机号输入框(不需要验证码)
  - 密码输入框(含强度提示)
  - 确认密码输入框
  - "注册"按钮
  - "已有账号?去登录"链接
- **登录页面**:
  - 标题"登录炫彩智星AI短剧工作站"
  - 邮箱输入框
  - 密码输入框
  - "登录"按钮
  - "没有账号?去注册"链接
- **登录成功后**:直接进入工作台(空白画布),显示品牌名"炫彩智星AI短剧工作站"

### 后台管理界面

左侧菜单 + 右侧内容区

- **左侧菜单**:
  - 用户管理(审核用户、查看用户列表)
  - 点数管理(手动加点/减点、充值记录)
  - 数据统计(今日生成图片数、视频数、用户活跃度)
  - API监控(各引擎调用量、费用统计)
- **右侧内容区**:根据左侧菜单选择显示对应内容,以表格+操作按钮形式展示

### 性能监控面板布局

#### 统计面板（PerformanceStatsPanel）

**触发方式**：用户主动调用或开发者工具面板打开（具体集成方式待定）

**整体布局**：
- 背景：深色背景(bg-gray-900/95),圆角16px,边框灰色,阴影2xl,内边距24px
- 宽度：自适应,建议最小800px
- 刷新机制：每5秒自动刷新统计数据

**标题栏**：
- 左侧："性能统计"标题(20px,白色,粗体) + 时间范围过滤器
- 右侧：刷新按钮 + 关闭按钮

**时间范围过滤器**：
- 下拉选择框：最近1小时/6小时/24小时/7天/30天
- 默认选中：最近24小时
- 样式：深色背景,灰色边框,圆角8px,12px文字

**统计卡片网格**（4个核心指标）：
- 布局：4列网格(grid-cols-4),间距16px(gap-4)
- 卡片样式：深色背景(bg-gray-800),圆角12px,内边距16px,边框灰色

**卡片1 - 总任务数**：
- 图标：Activity图标(24px,蓝色)
- 数值：大字号(32px,粗体,白色),tabular-nums
- 标签："总任务数"(14px,灰色)

**卡片2 - 成功率**：
- 图标：CheckCircle图标(24px,绿色)
- 数值：百分比(32px,绿色或红色根据阈值),后缀"%"
- 标签："成功率"
- 颜色规则：≥80%绿色,<80%红色

**卡片3 - 平均等待时间**：
- 图标：Clock图标(24px,黄色)
- 数值：秒数(32px,黄色或橙色),后缀"秒"
- 标签："平均等待时间"
- 颜色规则：≤300s黄色,>300s橙色

**卡片4 - 最近任务**：
- 图标：Zap图标(24px,紫色)
- 数值：任务数(32px,紫色)
- 标签："最近完成"

**引擎分布表格**：
- 标题："各引擎统计"(16px,白色,粗体)
- 表头：引擎名称 | 任务数 | 成功数 | 失败数 | 成功率
- 表格样式：深色背景,边框分隔,悬停高亮
- 行数据：
  - 引擎名称：左对齐,带颜色标记(KegeAI蓝/Volcano橙/MiniMax绿/Pollo紫)
  - 任务数/成功数/失败数：右对齐,等宽数字
  - 成功率：右对齐,百分比,颜色根据阈值

**类型分布表格**：
- 标题："任务类型分布"
- 表头：类型 | 任务数 | 成功数 | 失败数 | 成功率
- 行数据：图片/视频/文本任务,带对应图标

**最近任务列表**：
- 标题："最近任务"(16px,白色,粗体) + "显示最新10条"(12px,灰色)
- 表头：时间 | 类型 | 引擎 | 状态 | 耗时
- 滚动容器：最大高度300px,超出滚动
- 状态标签：
  - 成功：绿色背景(bg-green-500/20),绿色文字,圆角胶囊
  - 失败：红色背景,红色文字
  - 超时：黄色背景,黄色文字

#### 告警面板（AlertPanel）

**整体布局**：
- 背景：深色背景,边框颜色根据告警级别(无告警绿色/警告黄色/严重红色)
- 圆角16px,内边距24px

**标题栏**：
- 左侧：告警图标(AlertTriangle,20px) + "性能告警"标题(18px,粗体)
- 右侧：告警状态徽章
  - 无告警：绿色背景(bg-green-500/20),绿色文字"✓ 正常"
  - 警告：黄色背景,黄色文字"⚠ 警告"
  - 严重：红色背景,红色文字"✗ 严重"

**告警规则列表**（3个默认规则）：
- 布局：纵向排列(space-y-3)
- 卡片样式：深色背景,灰色边框,圆角8px,内边距12px

**规则1 - 成功率低于80%**：
- 规则名称："成功率过低"(14px,粗体)
- 触发条件："成功率 < 80%"(12px,灰色)
- 当前值：动态显示,红色或绿色根据是否触发
- 严重级别：红色标签"严重"

**规则2 - 平均等待时间超过300秒**：
- 规则名称："等待时间过长"
- 触发条件："平均等待时间 > 300秒"
- 严重级别：黄色标签"警告"

**规则3 - 错误率高于20%**：
- 规则名称："错误率过高"
- 触发条件："错误率 > 20%"
- 严重级别：红色标签"严重"

**告警详情**（触发时显示）：
- 触发原因：详细描述为什么触发告警
- 当前值 vs 阈值：对比显示
- 建议操作：给出优化建议

#### 任务队列面板（TaskQueuePanel）

**整体布局**：
- 背景：深色背景,圆角16px,内边距24px
- 自动刷新：每2秒刷新一次

**标题栏**：
- 左侧：List图标(20px) + "任务队列管理"标题(18px,粗体)
- 右侧：并发控制 + 刷新按钮 + 清空队列按钮

**并发控制器**：
- Label: "最大并发数"(12px,灰色)
- 下拉选择：1/2/3/4/5个,默认3个
- 样式：深色背景,蓝色边框,圆角8px

**统计卡片网格**（6个指标）：
- 布局：6列网格(grid-cols-6),间距12px
- 卡片样式：深色背景,圆角8px,内边距12px

**统计指标**：
- 总任务：白色
- 队列中：黄色
- 运行中：蓝色,高亮显示
- 已完成：绿色
- 已失败：红色
- 已取消：灰色

**运行中任务列表**：
- 标题："运行中任务"(16px,白色,粗体) + 任务计数"(X/3)"
- 表头：类型 | 引擎 | 优先级 | 已运行时间
- 运行时间：实时更新,秒级显示
- 最大显示：3行(对应最大并发数)

**队列中任务列表**：
- 标题："队列中任务"
- 表头：类型 | 引擎 | 优先级 | 创建时间 | 操作
- 操作按钮：取消按钮(红色X图标),点击取消排队任务
- 优先级标签：
  - High: 红色背景,红色文字
  - Normal: 灰色背景
  - Low: 绿色背景

**最近任务列表**：
- 标题："最近任务"(16px) + "最多显示100条"(12px,灰色)
- 表头：类型 | 引擎 | 状态 | 耗时 | 错误信息
- 状态标签：同告警面板
- 错误信息：悬停Tooltip显示完整错误

**底部控制区**：
- 清空队列按钮：红色背景,白色文字,"清空队列(不影响运行中)"
- 控制台输出按钮：灰色背景,"输出到控制台",点击console.log队列统计

### 进度反馈系统UI

**ProgressIndicator组件**（节点加载状态时显示）：

**整体布局**：
- 容器：flex纵向排列,居中对齐,间距12px(gap-3)
- 位置：替换原有的简单loading动画,显示在节点画面预览区

**加载动画**：
- Loader2图标：旋转动画(animate-spin),20px,蓝色

**阶段描述文本**：
- 容器：14px,灰色文字(text-gray-600)
- 内容：
  - 第1行：阶段描述(progressInfo.stageDescription 或 默认消息)
  - 第2行："已等待: Xs"(实时更新,每秒刷新)
  - 第3行（可选）："预计还需: Xs"(仅在estimatedTime存在时显示)

**进度条**：
- 外层容器：宽度100%(w-full),背景灰色(bg-gray-200),圆角(rounded-full),高度8px(h-2)
- 内层进度：蓝色背景(bg-blue-500),高度8px,圆角,过渡动画(transition-all)
- 宽度：根据progressInfo.progress动态计算(0-100%)

**阶段类型映射**：
- 'submitting': "提交中..."
- 'queued': "排队中..."
- 'processing': "处理中..."
- 'finalizing': "完成中..."

**自动更新机制**：
- useEffect监听isProcessing和startTime
- 每1000ms更新elapsedTime
- 自动更新节点content.progressInfo字段

**应用位置**（5个节点）：
- BLEND节点：溶图生成时显示
- DIRECTOR节点：镜头生成时显示
- STORYBOARD节点：分镜生成时显示
- SUPER_RES节点：超分处理时显示
- VIDEO节点：视频生成时显示


## 八、用户使用流程



### 核心工作流路径

**路径A:标准流程(含导演工作台)**

1. 用户登录后,进入空白画布
2. 从顶部节点库拖拽"剧本"节点到画布,输入剧本文本
3. 点击"提取角色与场景"按钮,AI分析剧本(调用火山引擎Doubao-Seed-1.6-vision)
4. 系统自动生成"角色"卡片节点和"场景"卡片节点,每个节点包含AI提取的提示词
5. 用户在"角色"节点中:
   - 查看AI生成的提示词
   - 修改提示词(可选)
   - 选择风格(真人写实/日漫/韩漫/国漫/皮克斯/美漫/恐怖)
   - 选择模型(KegeAI/Volcano)
   - 点击"生成"按钮,生成角色参考图
6. 用户在"场景"节点中执行类似操作,生成场景参考图
7. 从节点库拖拽"溶图"节点到画布
8. 手动连线:将"角色"节点和"场景"节点连接到"溶图"节点
9. 在"溶图"节点中:
   - 查看传入的角色图和场景图缩略图
   - 修改溶图提示词(可选)
   - 选择模型和图片尺寸
   - 点击"溶图"按钮,生成融合后的图片
10. 从节点库拖拽"导演工作台"节点到画布
11. 手动连线:将"溶图"节点连接到"导演工作台"节点
12. 在"导演工作台"节点中(v1.18重构):
    - 查看溶图输出的图片
    - 调整镜头参数(扁平化布局,2列网格):
      - **镜头角度**(10个专业选项):平视角度、低角度、高角度、俯视/鸟瞰视角、虫视角、荷兰角/倾斜角、过肩镜头、主观视角、自拍角度、地面视角
      - **景别**(10个专业选项):极远景镜头、远景镜头/长镜头、全身镜头、中远景镜头、牛仔镜头、中景镜头、中近景、近景镜头、极近景镜头、微距镜头
      - AI模型选择
    - 编辑提示词(可选,补充动作、氛围、构图等细节)
    - 点击"生成镜头"按钮,生成调整后的镜头图
13. 从节点库拖拽"上传下载"节点到画布
14. 手动连线:将"导演工作台"节点连接到"上传下载"节点
15. 在"上传下载"节点中:
    - 如果导演工作台输出的是Base64图片,点击"上传到服务器"按钮,将图片转换为HTTPS URL
    - 如果导演工作台输出的是URL图片(如火山模型),点击"下载并压缩"按钮,将URL图片下载并压缩为Base64(<1MB,JPG格式)
16. 从节点库拖拽"分镜"节点到画布
17. 手动连线:将"上传下载"节点连接到"分镜"节点
18. 在"分镜"节点中:
    - 查看上游传入的图片
    - 编辑提示词(可选,通过"编辑提示词"弹窗)
    - 点击"生成分镜"按钮,生成9宫格分镜图(固定为9个不同角度)
19. 从节点库拖拽"图片编辑"节点到画布
20. 手动连线:将"分镜"节点连接到"图片编辑"节点
21. 在"图片编辑"节点中:
    - 查看9宫格图
    - 选择需要的镜头(勾选1-9中的某几个)
    - 点击"裁切"按钮,将选中的格子裁切为独立图片
22. 从节点库拖拽"超分"节点到画布
23. 手动连线:将"图片编辑"节点连接到"超分"节点
24. 在"超分"节点中:
    - 查看裁切后的图片
    - 选择清晰度档位(2K/4K/8K)
    - 选择宽高比(16:9/9:16/1:1/4:3)
    - 点击"清晰度提升"按钮,使用 gemini-3-pro-image-preview 进行图生图，模拟超分效果，生成高清图片
25. 从节点库拖拽"上传下载"节点到画布(第二次使用)
26. 手动连线:将"超分"节点连接到"上传下载"节点
27. 点击"上传到服务器"按钮,将清晰度提升后的Base64图片转换为HTTPS URL
28. 从节点库拖拽"视频"节点到画布
29. 手动连线:将"上传下载"节点连接到"视频"节点
30. 在"视频"节点中:
    - 当"上传下载"节点连接到"视频"节点时,视频节点右侧自动弹出素材管理弹窗
    - 在素材管理弹窗中:
      * 查看所有输入的图片缩略图(按连接先后顺序排列)
      * 拖拽图片改变顺序
      * 右键删除不需要的图片
      * 点击图片进行勾选(蓝色边框+右上角勾选图标),再次点击取消勾选
      * 默认所有图片均未勾选,需要用户手动勾选
    - 在视频节点参数区:
      * 选择视频生成模式(首帧视频/首尾帧视频/文本视频):
        - 首帧视频:必须在素材弹窗中勾选1张图片,未勾选时生成按钮禁用,显示"请选定1张图片"
        - 首尾帧视频:必须在素材弹窗中勾选至少2张图片,未勾选或少于2张时生成按钮禁用,显示"请选定至少2张图片",系统自动将勾选的第一张图片设为首帧,第二张图片设为尾帧
        - 文本视频:无需勾选图片,生成按钮始终可用,直接根据文本提示词生成视频
      * 选择模型(KegeAI/Volcano/MiniMax/Pollo):
        - MiniMax-Hailuo-02(海螺):支持首尾帧视频、文本视频
        - MiniMax-Hailuo-2.3(海螺):支持首帧视频、文本视频
        - veo3.1-pro(炫彩视频模型01):支持文本视频、首帧视频
        - grok-video-3-10s(炫彩单帧模型):支持文本视频、首帧视频
        - doubao-seedance-1-5-pro(炫彩主力视频模型):支持首帧视频、文本视频
        - pollo-veo-3.1(炫彩备用视频模型):支持首帧视频、文本视频
      * 编辑提示词(在"编辑提示词"弹窗中修改)
      * 点击"生成视频"按钮(满足模式约束后可用),系统仅发送素材弹窗中勾选的图片及其顺序到AI后端,生成视频
31. 视频生成完成后,点击"导出"按钮,导出JSON文件(记录视频顺序、时长、提示词)
32. 用户将JSON文件和视频文件一起导入剪辑软件(剪映/PR),进行最后的拼接、配音、字幕、转场

**路径B:快速流程(跳过导演工作台)**

1-9步同路径A
10. 从节点库拖拽"上传下载"节点到画布
11. 手动连线:将"溶图"节点直接连接到"上传下载"节点
12. 在"上传下载"节点中:
    - 如果溶图输出的是Base64图片,点击"上传到服务器"按钮,将图片转换为HTTPS URL
    - 如果溶图输出的是URL图片(如火山模型),点击"下载并压缩"按钮,将URL图片下载并压缩为Base64(<1MB,JPG格式)
13-31步同路径A的16-34步

### 提示词优化流程

在任何包含提示词文本框的节点(角色、场景、溶图、分镜、视频)中:

1. 用户在提示词文本框中输入或修改提示词
2. 点击文本框旁边的"AI优化"按钮
3. 系统在文本框下方展示优化建议(保持人物风格一致、增加细节、纠正语法)
4. 用户点击"采纳"按钮,将优化后的提示词替换到文本框
5. 或点击"忽略"按钮,保持原提示词不变

### 提示词模板管理流程

1. 用户在某个节点的提示词文本框中编辑完成后,点击"保存为模板"按钮
2. 弹出对话框,输入模板名称(如"霸道总裁男主")
3. 点击"保存"按钮,模板保存到服务器,团队成员可见
4. 下次使用时,在提示词文本框中点击"加载模板"按钮
5. 弹出模板列表,选择需要的模板
6. 模板内容自动填充到提示词文本框

### 工作流保存与导入流程

1. 用户完成工作流搭建后,点击顶部菜单"文件"→"导出工作流"
2. 系统将当前画布上的所有节点和连接关系导出为JSON文件,保存到本地
3. 下次使用时,点击顶部菜单"文件"→"导入工作流"
4. 选择本地的JSON文件,系统自动恢复所有节点和连接关系
5. 用户可以继续编辑或直接执行

### 充值流程

1. 用户点击顶部导航栏的"充值"按钮,弹出充值窗口
2. 在充值窗口中,用户选择充值方式:
   - **选择固定套餐**:点击套餐卡片(100元/200元/500元/1000元任一),卡片边框高亮
   - **或输入自定义金额**:在自定义金额输入框中输入金额(50-10000元),系统实时计算可获得点数
3. 用户选择支付方式:点击"微信支付"或"支付宝"按钮,按钮边框高亮
4. 点击"确认充值"按钮(如未选择套餐/金额或支付方式,按钮置灰不可点击)
5. 系统调用YunGouOS API创建订单,显示支付二维码或跳转支付页面
6. 用户使用微信/支付宝扫码或完成支付
7. 前端轮询订单状态(每3秒查询一次):
   - 若订单状态变为"已支付":充值窗口自动关闭,顶部点数余额实时更新,显示充值成功提示
   - 若订单状态为"支付失败"或"已取消":显示错误提示,用户可重新发起充值
8. 充值记录自动保存到数据库,用户可在"个人中心"-"充值记录"查看

### 个人中心使用流程

1. 用户点击顶部导航栏的"个人中心"按钮,进入个人中心页面(全屏显示,替换工作台画布)
2. 页面默认显示"个人信息"内容(左侧菜单"个人信息"选中状态)
3. 用户可通过左侧菜单切换查看内容:

**查看个人信息**:
1. 左侧菜单点击"个人信息"
2. 右侧显示个人信息卡片:
   - 查看邮箱、手机号、注册时间(只读灰色文字)
   - 查看当前点数余额(蓝色高亮,实时显示)
3. 如需修改密码:
   - 点击"修改密码"按钮
   - 弹出修改密码窗口
   - 输入旧密码、新密码、确认新密码
   - 点击"确认修改"按钮,系统验证旧密码正确性
   - 修改成功后显示提示,窗口关闭

**查看充值记录**:
1. 左侧菜单点击"充值记录"
2. 右侧显示充值记录表格:
   - 查看所有历史充值订单(订单号、充值时间、充值金额、获得点数、订单状态)
   - 订单状态带颜色标签(待支付黄色/已支付绿色/已取消灰色/支付失败红色)
   - 表格分页显示,每页20条记录
3. 如无充值记录,显示"暂无充值记录"提示

**查看点数消耗记录**:
1. 左侧菜单点击"点数消耗记录"
2. 右侧显示消耗记录表格:
   - 查看所有历史点数消耗记录(消费时间、消费类型、消耗点数、剩余点数)
   - 消费类型带图标(生成图片/生成视频)
   - 消耗点数显示为红色"-XX点",剩余点数显示为蓝色
   - 表格分页显示,每页20条记录
3. 如无消费记录,显示"暂无消费记录"提示

4. 用户点击顶部导航栏"返回工作台"按钮,返回画布界面


## 九、补充说明



### 节点类型与输入输出

| 节点类型 | 输入 | 输出 | 核心参数 |
|---------|------|------|---------|
| 剧本（SCRIPT） | 用户输入文本 | 剧本文本 | - |
| 角色（CHARACTER） | 剧本文本(AI提取) | 角色图+提示词 | 风格选择、模型选择 |
| 场景（SCENE） | 剧本文本(AI提取) | 场景图+提示词 | 风格选择、模型选择 |
| 溶图（BLEND） | 多个角色图+场景图 | 融合图+提示词 | 模型选择（默认 GPT Image 2，后端实际调用 `gpt-image-2-all`）、尺寸（1024x1024 / 1536x1024 / 1024x1536；4:3 自动映射 1536x1024）；参考图最多 5 张，需以公网 URL 形式传入（base64/data URL 由后端自动上传 OSS 转换） |
| 导演工作台（DIRECTOR） | 溶图输出的图片 | 调整后的镜头图+提示词 | 镜头角度(10个专业选项)、景别(10个专业选项)、模型选择(v1.18重构,移除镜头运动、构图规则、光源类型、色彩科学) |
| 分镜（STORYBOARD） | 上游图片+提示词 | 9宫格图 | 模型选择、图片比例(固定为9个不同角度) |
| 图片编辑（IMAGE_EDIT） | 9宫格图 | 选中的图片(多张) | 用户手动勾选1-9 |
| 超分（SUPER_RES） | 独立的图片 | 清晰度提升后的图片 | 清晰度档位(2K/4K/8K)、宽高比选择(16:9/9:16/1:1/4:3)、模型选择(gemini-3-pro-image-preview) |
| 上传下载（UPLOAD） | 图片URL(HTTPS)或Base64 | Base64(<1MB,JPG)或HTTPS URL，支持多输出选择（v3.6.0新增：用户可指定将不同图片传递给不同下游节点） | 上传/下载模式、URL输入框、压缩阈值1MB、多输出选择菜单 |
| 视频（VIDEO） | 图片URL+提示词(可选) | 视频(多个) | 视频生成模式(首帧视频/首尾帧视频/文本视频)、素材管理弹窗(图片勾选、排序、删除)、模型选择、模式约束校验 |
| 素材面板（MATERIAL_PANEL） | 节点连线传入的图片 | 管理后的素材列表 | 素材选择、排序、删除 |
| 细节重绘（DETAIL_REFINE） | 上游节点图片(COS Key) | 修复后图片(COS签名URL) | 修复强度(轻度/中度/重度) |
| 多角度调整（MULTI_ANGLE） | 上游节点图片 | 调整角度后的图片 | 水平角度、垂直角度、缩放级别（基于 Qwen Multiangle Camera 工作流） |
| 地表最强（SEEDANCE_MULTIMODAL） | 多张参考图(最多9张)+提示词 | 生成的视频 | Seedance 2.0 多模态参考生视频，2000点/次 |
| 自有视频模型（ZIYOU_VIDEO） | 参考图片+提示词 | 生成的视频 | 万相2.7 参考生视频，标签"真人模型" |

### 风格选项

| 风格名称 | 适用场景 | 说明 |
|---------|---------|------|
| 真人写实 | 现代都市剧、职场剧 | 电影级真实感,细节丰富 |
| 日漫 | 青春校园、热血战斗 | 日式动漫风格,线条清晰 |
| 韩漫 | 言情、玛丽苏 | 韩国漫画风格,色彩柔和 |
| 国漫 | 古风仙侠、武侠 | 中国风,水墨或彩绘 |
| 皮克斯 | 轻松喜剧、儿童向 | 3D卡通风格,圆润可爱 |
| 美漫 | 超级英雄、科幻 | 美式漫画风格,色彩浓烈 |
| 恐怖 | 惊悚、灵异 | 阴暗压抑,氛围诡异 |

### AI引擎与模型选择

| 引擎 | 图片生成模型 | 视频生成模型 | 特点 |
|-----|------------|------------|------|
| KegeAI | gemini-3-pro-image-preview（炫彩主力模型） | veo3.1-pro（炫彩视频模型01）, grok-video-3-10s（炫彩单帧模型） | 聚合多种模型,选择丰富 |
| Volcano | doubao-seedream-5-0-260128（炫彩溶图模型 5.0-lite） | doubao-seedance-1-5-pro-251215（炫彩主力视频模型） | 字节跳动,中文支持好 |
| MiniMax | - | MiniMax-Hailuo-02（炫彩打斗模型-首尾帧）, MiniMax-Hailuo-2.3（炫彩打斗模型-首帧） | 海螺视频,适合打斗场景 |
| Pollo | - | pollo-veo-3.1（炫彩备用视频模型） | 聚合平台,备用模型 |

### 点数消耗规则

| 操作 | 消耗点数 | 说明 |
|-----|---------|------|
| 生成图片(角色/场景/溶图/分镜/超分) | 10点/次 | 所有图片生成节点统一计费 |
| 生成视频 | 200点/次 | 无论时长,统一计费 |
| AI优化提示词 | 0点 | 免费功能 |
| 新用户注册赠送 | 100点 | 一次性赠送（可通过 NEW_USER_BONUS_POINTS 环境变量配置） |

### 充值套餐与定价

| 充值金额 | 获得点数 | 赠送点数 | 实际到账 | 性价比 |
|---------|---------|---------|---------|--------|
| 100元 | 5000点 | 0 | 5000点 | 基础比例 100元=5000点 |
| 200元 | 10000点 | 2000点 | 12000点 | 赠送20% |
| 500元 | 25000点 | 5000点 | 30000点 | 赠送20% |
| 1000元 | 50000点 | 40000点 | 90000点 | 赠送80% |
| 自定义(50-10000元) | 按比例计算 | 无赠送 | 金额×50点 | 100元=5000点 |

**说明**:
- 固定套餐享受赠送优惠,金额越大赠送比例越高
- 自定义金额按基础比例100元=5000点计算,无赠送
- 自定义金额最低50元(2500点),最高10000元(500000点)
- 支持微信支付和支付宝支付(通过YunGouOS聚合平台)

### 后台管理功能列表

| 功能模块 | 具体功能 | 说明 |
|---------|---------|------|
| 用户管理 | 审核用户注册、查看用户列表、禁用用户 | 超级管理员操作 |
| 点数管理 | 查看用户点数、手动加点/减点、查看充值记录 | 支持批量操作 |
| 数据统计 | 今日生成图片数、视频数、用户活跃度、收入统计 | 以图表形式展示 |
| API监控 | 各引擎调用量、成功率、费用统计、错误日志 | 实时监控 |


## 五、版本规划

### v3.3.0
- ✅ AI分镜对话窗口
- ✅ 剧本输入和提示词生成
- ✅ 九宫格和四宫格提示词输出
- ✅ 复制和导出功能

### v3.4.0（当前版本）
- ✅ 细节重绘节点（基于 RunningHub + ComfyUI）
- ✅ 云端渲染抽象层架构
- ✅ 渲染任务管理系统（PostgreSQL + 轮询调度器）
- ✅ 并发控制和可靠性保障
- ✅ 腾讯云 COS 集成
- ✅ 刷新页面任务恢复
- ✅ 失败重试机制

### v3.5.0（计划中）
- 暂停/重启功能（错误恢复与智能续传）
- 提示词编辑功能
- 自定义模板
- 多语言支持
- 扩展更多云端 GPU 平台（Replicate、Modal）

### v3.6.0（计划中）
- **上传下载节点多输出选择**（已规划）
  - 支持将不同图片传递给不同下游节点
  - 拖拽连线时弹出缩略图选择菜单
  - 连接线标签显示图片编号
  - Connection 接口新增 imageIndex 字段
- **超分节点模型更换**（已规划）
  - 改用 gemini-3-pro-image-preview 进行图生图模拟超分
  - 参数从倍率改为清晰度档位（2K/4K/8K）
  - 新增宽高比选择（16:9/9:16/1:1/4:3）
  - 更新系统保真提示词
- 批量导出功能
- 生成历史记录
- 协作功能

---

## 六、附录

### 6.1 分镜方法论

本产品遵循专业的影视分镜方法论：

**节拍拆解（Beat Breakdown）**
- 识别剧本中的10个关键节拍
- 选取9个最关键的节拍作为"锚点"
- 每个锚点代表一个重要的情节转折或情绪变化点

**Beat Board（九宫格）**
- 为9个锚点生成详细的分镜描述
- 包含视角、景别、角度、构图、光影、氛围等要素
- 输出格式符合AI图像生成工具的输入要求

**Sequence Board（四宫格）**
- 将每个九宫格格子展开为四宫格（起承转合结构）
- 展现连续的动作/情绪序列
- 继承九宫格的视觉一致性（角色外观、场景风格、光影基调）

### 6.2 AI模型配置

**Gemini 2.0 Flash Exp**
- 用途：分镜提示词生成
- 优势：快速、成本低、输出质量高
- 参数：temperature=0.7, maxOutputTokens=8192

**其他模型**
- 详见各节点的模型选择下拉菜单

### 6.3 后端 API 接口（v3.4.0新增）

**POST /api/render-tasks**
创建渲染任务

请求：
```json
{
  "inputKey": "uploads/user123/image.png",
  "engine": "runninghub",
  "params": {
    "intensity": "medium"
  },
  "idempotencyKey": "optional-unique-key"
}
```

**安全说明**：
- `userId`：由后端从鉴权 Token/Session 中解析，前端不传递
- `workflowId`：由后端 RunningHubEngine 配置提供，前端不传递
- `params`：仅包含业务参数（intensity、可选输出尺寸档位等）

响应：
```json
{
  "taskId": "uuid-xxx",
  "status": "queued",
  "createdAt": "2026-01-18T12:00:00Z"
}
```

---

**GET /api/render-tasks/:taskId**
查询任务状态

响应：
```json
{
  "taskId": "uuid-xxx",
  "status": "running",
  "progress": 65,
  "inputKey": "uploads/user123/image.png",
  "outputUrl": null,
  "errorCode": null,
  "errorMessage": null,
  "createdAt": "2026-01-18T12:00:00Z",
  "updatedAt": "2026-01-18T12:03:00Z"
}
```

---

**GET /api/render-tasks**
查询任务列表（用于页面刷新恢复）

查询参数：
- `status`: 状态过滤（逗号分隔，如 `queued,running`）
- `limit`: 返回数量（默认 50）

**安全说明**：
- `userId`：由后端从鉴权 Token/Session 中解析，前端不传递
- 后端自动过滤当前登录用户的任务

响应：
```json
{
  "tasks": [
    {
      "taskId": "uuid-xxx",
      "status": "running",
      "progress": 65,
      ...
    }
  ],
  "total": 3
}
```

---

**POST /api/render-tasks/:taskId/retry**
重试失败任务

响应：
```json
{
  "taskId": "new-uuid-yyy",
  "status": "queued"
}
```

### 6.4 环境变量配置（v3.4.0新增）

**RunningHub 配置**
```env
RUNNINGHUB_API_KEY=your_api_key_here
RUNNINGHUB_BASE_URL=https://www.runninghub.cn
RUNNINGHUB_WORKFLOW_ID=2012756942103519233
```

**腾讯云 COS 配置**
```env
COS_SECRET_ID=your_secret_id_here
COS_SECRET_KEY=your_secret_key_here
COS_REGION=ap-guangzhou
COS_BUCKET=your_bucket_name
```

**并发控制配置**
```env
RENDER_GLOBAL_CONCURRENCY=10
RENDER_USER_CONCURRENCY=2
RENDER_IO_CONCURRENCY=3
RENDER_TASK_TIMEOUT=600000
```

---

**文档结束**
