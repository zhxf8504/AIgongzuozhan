# Product Spec 变更日志

本文档记录炫彩智星AI短剧工作站的产品需求变更历史。

---

## [v3.14.0 - 真人模型(ZIYOU_VIDEO)纳入消费流水兜底退点] - 2026-06-25

### 背景

真人模型（ZIYOU_VIDEO，万相2.7 参考生视频，RunningHub 引擎）生成失败/超时时，用户被扣的点数无法自动退还，形成资损投诉。根因经源码核实确认：

1. **描述串不命中兜底模式**：该节点扣点 `description` 为 `真人模型生成视频（…）`，而后端兜底扫描器 `OrphanConsumeRefundChecker` 的匹配模式 `生成%视频%` 是 SQL `LIKE`，**锚定字符串开头**（无前导 `%`）。`真人模型生成视频…` 以「真人模型」开头，**不匹配**。
2. **失败退点接口失效**：失败分支调用 `/api/runninghub/request-refund`，但 ZIYOU_VIDEO 走「前端直扣点、不建任务表」路径，该接口对其返回 404，退点无效。
3. **双重孤儿**：既不属于「任务表退点模型」（无 render_tasks 行），又不命中「消费流水兜底模型」的描述模式，导致失败后永不退点。

### 决策

| # | 决策点 | 选择 | 理由 |
|---|--------|------|------|
| 1 | 退点模型 | **复用 CHARACTER 同款「消费流水兜底」** | 与现有图片生成节点一致：成功 `settle`、失败/超时不 `settle`，后端 15 分钟兜底自动退 |
| 2 | 描述串改造 | **改为 `生成真人模型视频（…）`** | 以「生成」开头即命中线上既有 `生成%视频%` 模式，**无需改后端模式数组** |
| 3 | 前端轮询上限 | **统一收敛到 10 分钟（600s）** | 必须 < 后端兜底窗口 15 分钟，确保「成功必先 settle」，杜绝成功视频被误退（白嫖） |
| 4 | 失败退点方式 | **移除前端 `/api/runninghub/request-refund` 调用** | 该接口对本路径无效；失败静默留给后端兜底统一收口 |
| 5 | consumeRecordId | **持久化到 `node.content.consumeRecordId`** | 页面刷新后内存 ref 重置，resume 轮询成功时需据此 settle，否则会被兜底误退 |

### 修改

1. **扣点描述串改名**（`生成真人模型视频（分辨率，时长，参考图/视频/音频数）`）以命中 `生成%视频%`。
2. **三条轮询路径全部对齐**消费流水兜底模型：
   - 主提交路径（handleAction）
   - resume 轮询 #1（taskId + isProcessing 触发）
   - resume 轮询 #2（页面刷新后恢复，SD2 + RunningHub 共用）
3. **成功分支**：三路径均调用 `onSettlePoints(consumeRecordIdRef.current || node.content.consumeRecordId)` 标记结算。
4. **失败/超时分支**：三路径均移除 `/api/runninghub/request-refund`，仅弹窗提示「点数将在 15 分钟内自动退还」，不 settle，留后端兜底。
5. **超时窗口**：三路径 `MAX_WAIT_MS` 由 900s 统一改为 600s（10 分钟），超时文案同步 15→10 分钟。
6. **持久化** `consumeRecordId` 至 `node.content`，供刷新后 resume 路径结算使用。
7. **后端注释更新**（`OrphanConsumeRefundChecker.ts`）：说明真人模型已纳入兜底，模式数组**无需改动**（`生成%视频%` 已存在）。

### 时序安全保证

前端轮询上限 **10 分钟 < 后端兜底窗口 15 分钟**，保证生成成功一定先于兜底扫描完成 `settle`，绝不会把「成功但未结算」的扣点误退。退点幂等由 `PointsRefundService` + 唯一索引 `uq_points_refund_source_consume` 保证。

### 不改动项

- SD2（地表最强 / SEEDANCE_MULTIMODAL）退点路径：仍走任务表 `/api/sd2/request-refund`，与本次无关。
- 细节重绘（DETAIL_REFINE）/ 多角度（MULTI_ANGLE）退点路径：仍走 render_tasks + `/api/runninghub/request-refund`，正确保留。
- 后端 `OrphanConsumeRefundChecker` 模式数组、超时窗口（15 分钟）、退点幂等机制：均不变。
- 数据库 schema：无变更。

### 影响范围

| 模块 | 改动 |
|------|------|
| `components/NodeCard.tsx` | 描述串改名 + 三路径成功 settle / 失败留兜底 + 超时 900→600s + 持久化 consumeRecordId |
| `backend/src/services/unifiedRefund/OrphanConsumeRefundChecker.ts` | 仅注释更新（逻辑零变化，无需重新部署后端） |
| 数据库 | 无变更 |
| 后端逻辑 | 无变更（线上既有兜底模式已含 `生成%视频%`） |
| 点数消耗 | 无变更（仍按分辨率 × 时长动态计价） |

### 线上核实

- pm2 启动日志确认线上兜底模式含 `生成%视频%`，超时 15 分钟，未被 `.env` / ecosystem 自定义覆盖。
- precheck 确认退点基础设施（settled_at 字段、幂等唯一索引、兜底扫描器 dist）齐全且运行中。
- **部署范围**：仅需前端 build + 上传覆盖站点根目录；后端无需重新部署。

---

## [v3.13.0 - Seedance 分镜编写提示词标准化与代码冗余清理] - 2026-05-19

### 背景

v3.12.0 完成「AI 动作驱动结构」重构后，进一步对照 `错误.md` 的重构方案审计，发现仍存在三类问题需要在 v3.13.0 收口处理：

1. **第一层未严格分层**：原 v3.12.0 标准样例把"参考@分镜图生成完整视频"导演意图声明与"全集风格段"混写在同一段落，AI 容易把两类不同性质的全局约束当成同一段处理，未达到错误.md 要求的"全局风格只写一次"
2. **第一层缺失连续性条款**：v3.12.0 的全局风格段未把"动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性"统一收编到全局层，导致 AI 在镜头层偶尔重复书写这些约束
3. **代码冗余**：`SeedancePromptService.ts` 第 575-841 行残留 v3.7.x 旧版 systemPrompt 与同名 `buildSeedanceUserPrompt` 重复函数，属于不可达死代码

### 决策

| # | 决策点 | 选择 | 理由 |
|---|--------|------|------|
| 1 | 第一层结构 | **细分 3 个固定子段** | 强制把"导演意图声明 / 全集风格段 / 生成声明"分离，避免 AI 混写 |
| 2 | 子段 1.1 与 1.3 来源 | **模板写死** | 这两段是"指令性约束"，不应进入 AI 自由生成范围 |
| 3 | 子段 1.2 来源 | **沿用 v3.12.0** | 仍由阶段一 `global_style` 字段注入 |
| 4 | 旧版代码处置 | **删除行 575-841** | 不可达死代码，留着会污染 TS 编译与未来重构判断 |
| 5 | 是否新增禁词 | **不新增** | 沿用 v3.12.0 的 A/B/C/D 四类禁词清单 |

### 修改

1. **第一层细化为 3 个固定子段**：
   - **子段 1.1 导演意图声明**（模板写死）：
     ```
     参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
     保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。
     ```
   - **子段 1.2 全集风格段**（来自阶段一 `global_style`）：风格定位 + 光照基调 + 全集统一约束 + 全局音效氛围
   - **子段 1.3 生成声明**（模板写死）：`根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：`

2. **结构分隔规则（强约束）**：
   - 子段 1.1 与 1.2 之间空一行
   - 子段 1.2 与 1.3 之间空一行
   - 子段 1.3 与第二层【角色绑定】紧贴（无空行）
   - 第二层"角色一致性约束行"与第三层第一个 △ 之间空一行
   - 第三层每个 △ 之间空一行

3. **镜头层禁词补充约束**：
   - 镜头层（第三层）严禁出现：动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率（已收编到第一层）

4. **代码清理（`SeedancePromptService.ts`）**：
   - 删除行 575-781（v3.7.6 旧版 systemPrompt 的 Markdown 裸文本残留）
   - 删除行 784-841（与行 511 同名重复声明的 `buildSeedanceUserPrompt`）
   - 保留：行 1-574 v3.12.0 新版逻辑 + 行 843-903 `parseSeedanceSegments`

5. **新版 `buildSeedanceUserPrompt` 内嵌三子段拼接**：
   - 模板写死 1.1 与 1.3
   - 注入位置仅为 1.2（全集风格段）
   - 拼装函数需保证空行规则

6. **Mock 路径同步更新**：
   - `generateBeatSegmentsMock`（行 301-349）按 Product Spec 3.7 节新样例的三层分隔规则重写文本拼接顺序
   - 必须包含子段 1.1 + 1.2 + 1.3 完整结构

7. **校验用例新增 C6 / C7**：
   - C6：第一层缺少"参考@分镜图生成完整视频" → 模板拼装失败 → 服务端日志告警
   - C7：第一层缺少"根据以下分镜头脚本生成视频" → 模板拼装失败 → 服务端日志告警

### 不改动项

- 三层结构（v3.12.0）
- 5 大核心槽位（v3.12.0）
- 4 类禁词清单（v3.12.0，沿用）
- 一镜一核心动作（v3.12.0）
- 服务端二次校验机制（v3.12.0，沿用 `validateSegmentPrompt` + `stripBannedWords` + 重试 2 次降级）
- 数据库 schema（v3.12.0）
- 阶段顺序（v3.11.0）
- 阶段四故事分镜规则（v3.11.0）

### 影响范围

| 模块 | 改动 |
|------|------|
| Product-Spec.md | 2.3 节标题更新；3.1 重构背景补充 v3.13.0 修正动因；3.3 第一层细化为 3 子段；3.7 标准样例改为严格分层版；新增 3.9 代码清理项；新增 3.10 校验用例 C6/C7 |
| Product-Spec-CHANGELOG.md | 新增本 v3.13.0 条目 |
| SeedancePromptService.ts | 删除 575-841 行；新版 `buildSeedanceUserPrompt` 内嵌三子段；`generateBeatSegmentsMock` 同步 |
| 数据库 | 无变更 |
| 前端 | 无变更 |
| 点数消耗 | 无变更（节拍数 × 50点） |

### 执行文档

详见同目录 `Seedance分镜改造-v3.13.0.md`，包含完整 diff、新提示词全文、校验脚本。

---

## [v3.12.0 - Seedance 分镜编写提示词结构重构（AI 动作驱动）] - 2026-05-19

### 背景

v3.7.x ~ v3.11.0 期间，分镜编写阶段采用「电影摄影散文化」提示词结构：单镜头同时承载 9 个槽位（景别+视角+机位+焦距+运镜+前景+主体+光影+音效），叠加大量摄影修辞（丁达尔、浮尘、高光、玻璃反射、伦勃朗侧光、纸纤维压痕、暗流涌动等）。

实际跑 Seedance 2.0 视频生成时出现严重问题：

1. **信息密度过高**：模型无法识别真正的核心动作
2. **人物动作不准确**：表演混乱、运镜失控
3. **空间关系错误**：镜头重点漂移
4. **AI 优先生成"氛围"而非"动作"**
5. **全局风格被每镜重复污染**：每个 △ 重复"暖光/柔光/浮尘/高光/反射"，模型不断重复环境特征，忽略动作

### 决策（5 个核心决策点）

| # | 决策 | 含义 |
|---|------|------|
| 1 | 旧版数据兼容策略 = **B** | 全量覆盖，不做"v3.11 旧版"标签提示 |
| 2 | "视角"槽位处置 = **B** | 保留但不强制，不进入 5 大核心槽位 |
| 3 | "音效"槽位处置 = **B** | 升级到全局层只写一次；特殊动作驱动音效才进入镜头层 |
| 4 | "全局风格层"来源 = **C** | 由阶段一导演分析输出后注入，不写死、不暴露给用户 |
| 5 | "一镜一动作"硬约束 = **B** | system prompt 文字约束 + 服务端正则二次过滤 |

### 修改

1. **提示词哲学反转**：从「电影摄影散文化」改为「AI 视频动作驱动结构」
   - 旧优先级：光影氛围 / 材质感 / 空气感
   - 新优先级：动作稳定 / 空间稳定 / 视线稳定 / 运镜稳定 / 角色一致性 / 情绪推进

2. **强制三层结构（不得相互渗透）**：
   - **第一层：全局风格**（每个 segment 只写一次，由阶段一导演分析阶段产出 `global_style` 字段注入）
   - **第二层：角色/场景绑定**（每个 segment 只写一次，固定格式 `@图片N = 角色/场景名`）
   - **第三层：镜头层**（每个 △ 只保留 5 大核心槽位）

3. **镜头层 5 大核心槽位（强约束）**：
   - 景别（全景/中景/近景/特写）
   - 镜头运动（焦距 + 运镜方式）
   - 主体动作（@角色 + 一个核心动作，动作几何化）
   - 空间方向（向画面深处 / 远离摄影机 / 始终背对镜头等可视化方向）
   - 情绪动作（简短的情绪状态副词）

4. **删除的镜头层槽位**：
   - ❌ 机位角度
   - ❌ 前景设定
   - ❌ 光位+光色+光质（升级到全局层）
   - ❌ 环境介质（丁达尔/浮尘/水雾 全禁）
   - ❌ 风格修辞（写实/史诗/纪实，已在全局层声明）

5. **禁词清单（服务端正则二次校验）**：
   - A. 灯光文学：丁达尔、可见光束、浮尘、悬浮微尘、漂浮颗粒、高光、表带高光、光束穿透空气、玻璃反射、玻璃拉丝反射、伦勃朗侧光、空气浮尘
   - B. 材质文学：纸纤维、纸纤维压痕、指腹纹理、玻璃拉丝、面料反光、西装面料反光、袖口干净利落
   - C. 影视修辞：暗流涌动、带刺感、压迫式暖调、冷峻氛围、剑拔弩张
   - D. 模糊空间词：向右移动、向左移动、转过去、跑开、走开

6. **空间描述强制规范**（替代模糊空间词）：
   - 向画面深处移动
   - 向远离摄影机方向移动
   - 人物逐渐变小
   - 人物始终背对镜头（配合明确可视锚点）

7. **一镜一核心动作（硬约束）**：
   - 单 △ 镜头主体动作槽位不得出现 ≥2 个并列动作动词
   - 服务端正则检测"且 / 同时 / 又 / 一边…一边…"等连接词，命中则打回重生成

8. **空间方向连续性（v3.12.0 新增衔接规则）**：
   - 相邻片段的人物朝向 / 镜头朝向必须连续，不得跳跃

9. **数据存储**：
   - `seedance_prompts` 表 schema **不变**
   - 仅 `segments[].prompt` 文本内容形式变更
   - 旧项目重新生成阶段三时直接覆盖旧记录

10. **阶段一导演分析的衍生需求**：
    - 阶段一需新增输出字段 `global_style`（全集统一的风格/光照/环境音底）
    - 该字段由阶段一 AI 根据剧本基调动态产出
    - 阶段三分镜编写读取该字段作为第一层"全局风格"内容

### 兼容策略

- **旧项目分镜编写数据**：全量覆盖，不显示"v3.11 旧版"标签（决策 1 = B）
- **旧项目重新生成阶段三**：直接按 v3.12.0 新结构覆盖原 `seedance_prompts` 记录
- **下游阶段四故事分镜**：消费 segments 文本，文本结构变化对阶段四的输入解析无破坏（仍按 beatIndex + segmentIndex 切分）
- **数据库 schema**：完全不动，零迁移成本

### 标准样例（与错误.md:259-284 一致）

```txt
参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率
写实真人影视剧风格。现代现实主义电影镜头语言。
整体采用：
暖白自然光 + 柔和室内补光。整体色调克制压抑。所有镜头保持统一色温与统一光影结构。
【角色绑定】
@图片1 = 陆沉
@图片3 = 方宏
【场景绑定】
@图片7 = 潜水俱乐部办公室
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。
根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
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

### 影响范围（代码侧改造点，本次仅记录不实施）

| 类别 | 文件 | 改动量 |
|------|------|--------|
| 🔴 必改 | `backend/src/services/SeedancePromptService.ts` | 大（重写 system/user prompt + 新增正则二次过滤） |
| 🟡 衍生 | `backend/src/services/DirectorAnalysisService.ts` | 中（新增 `global_style` 输出字段） |
| 🟡 衍生 | `backend/src/models/storyboard-types.ts` | 小（DirectorAnalysis 类型加 `global_style` 字段） |
| 🟢 数据 | `seedance_prompts` schema | 0 改动 |
| 🟢 前端 | `components/StoryboardChatWindowV2.tsx` | 待核查（如有硬编码格式范例需同步） |

### 来源依据

需求来源：`F:\AIshengchanli\.claude\错误.md`（用户提供的提示词重构方案，2026-05-19）
样例锚定：`F:\AIshengchanli\.claude\错误.md:259-284`

---

## [v3.11.0 - Seedance 阶段重排] - 2026-05-14

### 背景
原四阶段分镜流程为：导演分析 → 服化道 → **故事分镜（整集N宫格）** → 分镜编写。
故事分镜放在分镜编写之前，导致两个问题：
1. 故事分镜只参考导演分析的节拍清单，缺少分镜编写中的镜头细节、对白嵌入、片段拆分信息，画面叙事不够具体
2. 整集合并一张N宫格（9/16/32），格数固定，无法精细对应每个节拍内部的多个分镜片段

### 修改
1. **阶段顺序反转**：分镜编写从阶段三 → 提前为阶段三；故事分镜从阶段2.5 → 后置为阶段四
   - 新顺序：导演分析 → 服化道 → 分镜编写 → 故事分镜
2. **故事分镜生成粒度变更**：从"整集合并一张N宫格"改为"每节拍一张分镜"
   - 节拍数 = 故事分镜张数（10节拍 → 10张故事分镜）
   - 每张分镜的格数 = 该节拍在分镜编写阶段产出的 segments 数量（1-3 格浮动）
3. **故事分镜输入数据源调整**：
   - 主输入：分镜编写产出的 SeedancePrompt segments（按 beatIndex 切分）
   - 辅助输入：服化道设计（CharacterPrompt + ScenePrompt）
   - 移除：导演分析的 director_notes（避免重复引入导演讲戏）
4. **审核策略**：故事分镜按整集统一审核（业务+合规各一次），任一节拍命中合规问题则整集打回
5. **点数策略**：故事分镜从原 200 点/集 改为 节拍数 × 30 点（线性计费）
6. **前端 UI**：
   - Tab 顺序反转：[导演分析] [服化道] [分镜编写] [故事分镜]
   - stages 数组顺序反转
   - StoryboardProject.current_stage 枚举值同步反转
7. **数据库**：`storyboard_grids` 表保留旧结构，扩展字段支持按节拍存储
   - 新增 `beat_id` / `beat_index` / `segments_count` / `is_per_beat` / `source_segments_json` 字段
   - `grid_count` CHECK 约束放宽为 BETWEEN 1 AND 32
   - 新增组合唯一约束 (project_id, episode, beat_id)（仅 is_per_beat=true 生效）

### 兼容策略
- 已生成阶段2.5「故事分镜（整集一张）」的旧项目：**只读展示**，不允许重新生成故事分镜
- 旧项目其他阶段功能不受影响（导演分析/服化道/分镜编写仍可正常重生成）
- 用户需走新版按节拍故事分镜，必须新建项目走完整新流程

### 受影响文件（待实现）
- 前端：`components/StoryboardChatWindowV2.tsx`、`services/storyboardService.ts`、`backend/src/models/storyboard-types.ts`
- 后端：`backend/src/services/StoryboardGridService.ts`、`backend/src/controllers/StoryboardController.ts`、`backend/src/routes/storyboard.ts`、`backend/src/models/StoryboardGridModel.ts`
- 数据库：新增迁移脚本 `backend/src/database/migrations/004_storyboard_grid_per_beat.sql`

---

## [深度图权重强化] - 2026-05-07

### 背景
溶图(BLEND)节点生成画面时，AI 模型未完整参考深度图，导致人物前后距离不准确。
### 根因
- 站位图与深度图的职责描述在提示词中存在重叠（都提到"前后远近"）
- 深度图的约束表述偏软（"用于控制…"），而站位图带强限定词（"只用于…"）
- 深度图排在站位图之后，多图场景下视觉权重偏低

### 变更
1. 前端 utils/buildBlendPrompt.ts：
     - buildDepthRuleText 增加"深度图是Z轴唯一依据"的强命令式约束
     - [PRIMARY GOAL] 明确"左右由站位图、前后由深度图"的职责分工
     - [POSITION BINDING] 移除"前后远近"措辞，避免与深度图冲突
     - [DEPTH CONTROL] 升级为 HIGHEST PRIORITY 块
     - [STRICT CONSTRAINTS] "不要忽略深度图" 改为强命令式表述
  2. 后端 backend/src/services/blendPromptBuilder.ts：
     - 深度图绑定说明加入"专用于且唯一用于"
     - 【空间控制规则】明确深度图 > 站位图的Z轴冲突仲裁规则
     - 【图片优先级】深度图前后关系(Z轴) > 站位图左右与朝向(XY轴)
  3. 后端 backend/src/services/blendImageService.ts：
     - 交换站位图与深度图的入队顺序，深度图前置

### 验证方式
使用 3D 站位控制节点生成含多角色的站位图+深度图，接入溶图节点后检查生成画面的人物前后距离是否符合深度图灰度梯度。

---

## [v3.10.4] - 2026-05-05

### 模型升级：溶图(BLEND)节点切换到 gpt-image-2-all 新 API 规范

**变更类型**：API 调用方式升级（仅影响 BLEND 节点，其他节点不受影响）

**变更原因**
- KegeAI 平台新增 `gpt-image-2-all` 多图融合模型，提供更稳定的多参考图融合能力
- 新 API 使用 JSON 端点 `/v1/images/generations`，参考图字段为 URL 数组，相较旧 `/v1/images/edits`（multipart binary）更轻量、易调试
- 旧 `/edits` 路径在多张参考图场景下存在"挑一张当 base、其余被忽略"的退化问题

**变更内容**
1. **API 端点切换**：BLEND 节点从 `POST /v1/images/edits` 切换到 `POST /v1/images/generations`
2. **请求形态**：multipart/form-data → application/json
3. **参考图字段**：binary 文件流 → 公网 URL 数组（`image: string[]`，最大 5 张）
4. **模型字段**：后端发送 `model: 'gpt-image-2-all'`（前端 ID 仍为 `gpt-image-2`，向下兼容已保存工作流）
5. **尺寸支持**：仅支持 `1024x1024 / 1536x1024 / 1024x1536`；4:3 比例自动映射到 1536x1024
6. **自动 URL 化**：参考图为本地 base64 / data URL 时，后端自动调用 cosService 上传到腾讯云 COS 后传 URL 给 KegeAI

**作用范围**
- 影响：溶图(BLEND)节点
- 不影响：分镜(STORYBOARD)、人物(CHARACTER)、场景(SCENE)、物品(ITEM)、宫格生成等节点（均保留旧 `/edits` 路径）

**降级与回滚**
- 仅新增 BLEND 专用分支，未删除任何旧代码
- 回滚方式：删除前端 `scenario: 'blend'` 透传字段即可回退到旧路径

**关联文件**
- 后端：`backend/src/routes/proxy.ts`（新增 BLEND 分支与 `ensurePublicUrl` 工具方法）
- 前端：`services/geminiService.ts`、`services/engines/kegeaiEngine.ts`
- Spec：`Product-Spec.md` 节点能力速览表（溶图节点行更新）

---

## [v3.10.3] - 2026-05-05

### 调试增强：溶图(BLEND)节点完整提示词控制台输出

**变更类型**：开发调试增强（仅控制台输出，无 UI 变更）

**变更原因**
- 用户需求：在浏览器 DevTools Console 实时看到溶图节点发送给 AI 的完整提示词，便于调试与提示词调优
- 现有日志仅打印 prompt 字符数（`提示词长度: N 字符`），无法看到实际发送内容

**变更内容**

在 `BlendNodeParams.handleGenerate` 调用 `generateBlendImage` 之前，新增一组调试输出：

1. **高亮提示行**（console.warn + 紫色 CSS 样式）
   - "🟣 [溶图] 即将发送给 AI 的完整提示词与参数（点击展开复制）"

2. **调用参数对象**（console.log）
   ```
   { model, aspectRatio, promptLength, imageCount, hasUserNote, userNote }
   ```

3. **参考图顺序表**（console.table，结构化展示）
   - 列：# / role / label / priority / urlPreview（前 40 字）

4. **完整提示词文本**（console.log）
   - "📝 [溶图最终提示词 ↓↓↓ 完整内容]\n" + 完整 blendPrompt
   - 末尾再打印一行总字符数标记

**触发时机**
- 用户点击「溶图融合」按钮 → 通过所有前置校验 → 扣点成功 → **打印调试信息** → 发起 AI 调用

**为什么"永远打印"**
- 用户主动操作触发，不属于页面被动行为，不会污染普通用户体验
- 溶图操作通常涉及多张图片与复杂提示词，调试需求高频
- 后续若需关闭，可改成 `localStorage.getItem('debug_blend_prompt')` 开关式

**涉及文件**
- `components/nodes/BlendNode.tsx`（handleGenerate 内新增 console 输出块，约 22 行）

**Spec 影响**：无。仅开发期辅助输出，不影响产品功能与用户流程。

---

## [v3.10.2] - 2026-05-05

### 优化：3D 站位控制角色小人增加正反面方向标识

**变更类型**：UI 微调（视觉增强）

**变更原因**
- 用户反馈：3D 站位控制编辑器内的角色小人虽然有眼睛朝向，但在缩小视角或角色排布密集时，难以快速判断小人正面/背面朝向
- 角色朝向是站位控制的核心信息（直接影响导出图与 AI 生成的镜头关系）
- 加文字标识后用户可在任何视角秒辨方向，无需放大查看眼睛

**变更内容**

1. **角色胸口添加方向标识贴面**
   - 正面（+Z 方向）：白色"前"字 + 黑色描边
   - 背面（-Z 方向）：白色"背"字 + 黑色描边
   - 位置：胸口（bodyY + 0.1），与身体同步旋转
   - 尺寸：0.22 × 0.22，字号 180px（256px 画布）

2. **实现方式**
   - 采用 CanvasTexture（HTML5 Canvas 绘制中文 + 描边 → 转 THREE 纹理）
   - 不依赖外部字体文件，使用系统字体栈：Microsoft YaHei / PingFang SC / Heiti SC / sans-serif
   - 通过 `useMemo` 缓存纹理，每个角色实例只创建一次

3. **未采用方案**：drei `<Text>` 组件需依赖外部字体（troika-three-text 默认 Roboto 不含中文字形），需额外加载字体文件，复杂度高于 CanvasTexture 方案

**用户行为表现（修复后）**
- 打开 3D 站位控制编辑器 → 拖入角色小人 → 角色胸口正面显示白色"前"字、背面显示"背"字
- 旋转角色（绕 Y 轴）时文字跟随身体一起转，始终保持胸口位置
- 任意相机角度下，文字都清晰可读（描边保证浅色背景下也可辨识）

**涉及文件**
- `components/three/StandInCharacterMesh.tsx`（新增 createLabelTexture 工具函数 + 两个 plane 贴面）

**Spec 影响**：无。3D 站位控制的核心交互（拖拽、旋转、姿态切换）未变，仅为视觉增强。

---

## [v3.10.1] - 2026-05-05

### 修复：溶图(BLEND)节点缺失等待进度条

**变更类型**：Bug 修复（实现层缺陷，Spec 已要求该行为）

**问题描述**
- 用户点击溶图节点的「溶图融合」按钮后，画面预览区不显示等待遮罩，无法判断 AI 是否在生成
- 与分镜节点（"AI 正在生成分镜 / 生成3x3九宫格布局..."）形成体验割裂
- Product Spec §ProgressIndicator 章节明确要求 "BLEND节点：溶图生成时显示"，UI 层 `BlendNodeOutput` 也已写好遮罩，但 `isProcessing` 状态从未被置为 true

**根因**
- `components/nodes/BlendNode.tsx` 的 `BlendNodeParams` 只接收 `onProcessingComplete`，缺失 `onProcessingStart` 钩子
- `handleGenerate` 内部点击后从未通知父组件进入"生成中"状态，导致 `BlendNodeOutput` 的 `isProcessing` 永远为 false
- 同时缺少 try/catch/finally 包裹，AI 调用抛异常时遮罩状态无法回收（理论隐患）

**修复内容**
1. **BlendNodeParams 接口新增 `onProcessingStart` 钩子**
   - 在 `onConsumePoints` 扣点成功后立即调用，触发等待遮罩
   - 时机：进入正式 AI 调用阶段才显示，避免前置校验失败时误显示遮罩

2. **handleGenerate 包裹 try/catch/finally**
   - try：原 AI 调用与结果落库流程
   - catch：捕获异常时弹 alert 提示具体错误（"溶图失败：xxx"）
   - finally：无论成功/失败/异常都关闭遮罩，确保不会卡死

3. **NodeCard.tsx 父组件传入新钩子**
   - `onProcessingStart={() => setIsProcessing(true)}`
   - 与既有 `onProcessingComplete={() => setIsProcessing(false)}` 配对

**用户行为表现（修复后）**
- 点击「溶图融合」→ 校验通过 → 扣点成功 → 立即出现遮罩（沿用现有文案 "AI 正在融合 / 确保人物场景一致性..."）
- 出图成功 → 遮罩消失 → 显示融合图
- 出图失败/接口异常 → 遮罩消失 + alert 报错原因

**涉及文件**
- `components/nodes/BlendNode.tsx`（新增 prop + try/catch/finally）
- `components/NodeCard.tsx`（4571 行附近，传入新钩子）

**Spec 影响**：无。Spec §ProgressIndicator 已涵盖该行为，本次仅为实现层补齐。

---

## [v3.7.4] - 2026-03-14

### 优化：Seedance 2.0 分镜片段数量控制与镜头衔接逻辑加强

**变更原因**
- 用户反馈：3-N 个片段生成数量不受控，导致视频素材过多难以管理
- 业界实践：根据 2026 年最新 Seedance 2.0 研究，15 秒视频理想结构是 3-4 个时间片段
- 质量提升：需要更严格的时间顺序和镜头衔接约束，确保生成的提示词连贯性和可用性

**变更内容**

1. **片段数量控制优化**
   - **原逻辑**：每个节拍生成 3-N 个片段（N 不限）
   - **新逻辑**：每个节拍生成 1-3 个片段（由 AI 根据节拍复杂度智能决定）
   - **智能决策规则**：
     - 简单节拍（单一动作）：1-2 段
     - 复杂节拍（多个动作或情绪转折）：2-3 段
     - 最多不超过 3 段，避免过度拆分

2. **严格镜头衔接逻辑（双重约束）**
   - **时间顺序连贯**：
     - 片段 1→2→3 必须按时间线推进，禁止时间跳跃或倒叙
     - 禁止示例：冲进房间 → 站在门外 → 推开门（时间倒流）
   - **镜头衔接流畅**：
     - 片段之间镜头类型必须有合理过渡（远景→中景→特写）
     - 禁止突兀切换（远景→特写→远景的断层式跳跃）
   - **新增衔接规则示例**：
     - ✓ 合理：远景（建立场景）→ 中景（展示动作）→ 特写（捕捉情绪）
     - ✓ 合理：平视（正常视角）→ 低角度（强化气势）→ 仰视（展现压迫感）
     - ✗ 禁止：远景 → 特写 → 中景（缺乏过渡）
     - ✗ 禁止：人物进门 → 人物坐下 → 人物站在门口（时间倒流）

3. **对白嵌入逻辑保持不变**
   - AI 继续自动适应新的片段数量（1-3 个）
   - 智能决定在哪个片段嵌入哪句对白

4. **数据结构变更**
   - **原结构**：
     ```json
     {
       "beatIndex": 1,
       "segments": [
         { "segmentIndex": 1, "prompt": "..." },
         { "segmentIndex": 2, "prompt": "..." },
         ...
         { "segmentIndex": N, "prompt": "..." }
       ]
     }
     ```
   - **新结构**：
     ```json
     {
       "beatIndex": 1,
       "segments": [
         { "segmentIndex": 1, "prompt": "包含镜头类型..." },
         { "segmentIndex": 2, "prompt": "包含镜头类型..." },
         { "segmentIndex": 3, "prompt": "包含镜头类型..." }
       ]
     }
     ```
   - **关键变化**：
     - `segments` 数组长度从 3-N 改为 1-3
     - 每个 `prompt` 必须包含明确的镜头类型信息（远景/中景/特写等）

**影响范围**
- 后端 API：`POST /api/storyboard/projects/:id/seedance-prompts` 的响应数据结构
- 前端 UI：分镜展示页面需适配 1-3 个片段的显示
- AI 提示词：需更新 AI 系统提示词，加强双重约束规则

**兼容性**
- 向后不兼容：旧版本生成的 3-N 个片段数据仍可正常展示，但重新生成时会按新规则执行
- 建议：用户需重新生成分镜提示词以享受新版本的质量优化

---

## [v3.7.3] - 2026-03-13

### 功能重构：Seedance 2.0 分镜编写改为多片段生成

**变更原因**
- 用户需求：每个节拍生成单个提示词无法充分展现连续的动作和情绪变化
- 视频生成需求：视频引擎需要多个连续片段拼接才能完整表现一个节拍的剧情
- AI 能力提升：AI 已具备智能拆分节拍并生成连贯片段的能力

**变更内容**

1. **阶段三（分镜编写）输出逻辑重构**
   - **原逻辑**：每个节拍生成 1 个完整提示词
   - **新逻辑**：每个节拍生成 3-N 个提示词片段（N 由 AI 根据内容复杂度智能决定）
   - **智能拆分规则**：
     - 最少拆分为 3 段
     - 最多不限，由 AI 根据剧情密度、动作数量、情绪转折自动决定
     - AI 需考虑节拍的 `duration_seconds`、`plot_point`、`emotional_arc`、`script_segment` 等信息进行拆分

2. **对白智能嵌入逻辑升级**
   - **原逻辑**：对白统一嵌入到单个提示词中
   - **新逻辑**：AI 读取阶段一的 `scriptSegment` 字段，智能决定在哪个片段嵌入哪句对白
   - **嵌入规则**：
     - AI 根据对白内容和情节发展，自动判断对白应出现在哪个片段
     - 对白格式保持不变："角色名:台词"
     - 无对白场景不强制嵌入

3. **镜头衔接设计新增**
   - **新增功能**：AI 自动设计每个片段的镜头类型（远景/中景/特写）和切换逻辑
   - **衔接规则**：确保片段之间镜头衔接流畅合理
   - **考虑因素**：动作连贯性、情绪转折、视觉节奏

4. **数据结构变更**
   - **原结构**：
     ```json
     {
       "beatIndex": 1,
       "prompt": "单个提示词字符串"
     }
     ```
   - **新结构**：
     ```json
     {
       "beatIndex": 1,
       "segments": [
         {
           "segmentIndex": 1,
           "prompt": "第一段完整提示词"
         },
         {
           "segmentIndex": 2,
           "prompt": "第二段完整提示词"
         },
         {
           "segmentIndex": 3,
           "prompt": "第三段完整提示词"
         }
       ]
     }
     ```
   - **字段说明**：
     - `beatIndex`: 节拍序号（1-10）
     - `segments`: 提示词片段数组（3-N 段）
     - `segmentIndex`: 片段序号（1-N）
     - `prompt`: 完整的分镜提示词（包含 @引用语法、对白、镜头描述）

**影响范围**

- **数据库**：`seedance_prompts` 表存储结构变更
- **后端 API**：`POST /api/storyboard/projects/:id/seedance-prompts` 返回格式变更
- **前端展示**：需要展示多个片段，支持分段预览和视频生成
- **AI 系统提示词**：分镜编写部分需要更新提示词逻辑

**向后兼容性**

- 不兼容旧版数据结构
- 已生成的单提示词数据需要重新生成或手动迁移

---

## [v3.7.2] - 2026-03-11

### 功能优化：Seedance 2.0 分镜生成保留剧本对白

**变更原因**
- 用户反馈：Seedance 2.0 生成的分镜提示词缺少剧本中的对白内容
- 实际需求：分镜提示词需要包含完整的对白信息，帮助 AI 视频生成时更准确地还原剧情
- 业界最佳实践（2026）：结构化提示词应包含"环境、角色动态、对白"三层信息

**变更内容**

1. **阶段一（导演分析）新增剧本片段标注**
   - **节拍数据结构扩展**：
     - 新增字段：`scriptSegment: string`
     - 存储内容：该节拍对应的完整剧本片段原文（包含场景描述、动作、对白）
     - 数据用途：供阶段三提取对白使用
   - **AI 生成任务**：
     - 节拍拆解时，AI 需要同时标注每个节拍对应的原始剧本片段
     - 片段内容应包含完整的场景、动作、对白信息

2. **阶段三（分镜编写）新增对白保留功能**
   - **对白提取逻辑**：
     - 从阶段一保存的 `scriptSegment` 字段中识别对白
     - 识别规则：匹配"角色名:"格式的台词
   - **对白嵌入格式**：
     - 保留完整格式："角色名:台词内容"
     - 嵌入位置：直接嵌入到镜头描述中
     - 示例：
       ```
       @男主 @办公室
       中景镜头，低角度拍摄，男主愤怒地质问"你为什么要这样对我？"，眉头紧锁，双手握拳，办公室灯光昏暗，气氛紧张
       ```
   - **无对白场景处理**：
     - 如果 `scriptSegment` 中没有对白（纯动作场景），则不添加对白
     - 仅生成镜头描述和动作描述

3. **数据存储变更**
   - **director_analyses 表**：
     - 节拍数据 JSON 新增 `scriptSegment` 字段
     - 字段类型：字符串（存储完整剧本片段原文）
     - 向后兼容：已有数据可正常运行，新生成数据包含新字段

**技术实现**

**阶段一（导演分析）**：
- AI 提示词更新：要求 AI 在拆解节拍时，标注每个节拍对应的剧本片段范围
- 数据库存储：director_analyses 表的 beats JSON 数组中，每个节拍对象新增 `scriptSegment` 字段
- 示例数据结构：
  ```json
  {
    "beatIndex": 1,
    "coreAction": "男主走进办公室",
    "emotionalShift": "从平静到愤怒",
    "directorNotes": "中景镜头，低角度拍摄",
    "scriptSegment": "男主走进办公室，看到女主正在整理文件。\n男主：你为什么要这样对我？\n女主：我只是在做我应该做的事。"
  }
  ```

**阶段三（分镜编写）**：
- 对白提取函数：使用正则表达式从 `scriptSegment` 中匹配"角色名:台词"
- 提示词拼接：将对白自然嵌入到镜头描述中
- 生成逻辑：AI 根据提示词生成时，会自动理解对白与动作的关联

**影响范围**
- 文件：`Product-Spec.md`
  - 2.3 Seedance 2.0 核心流程（lines 117-143）
  - 数据存储章节（lines 173-183）
  - 版本号更新（lines 3-4）
- 文件：`Product-Spec-CHANGELOG.md`（新增本条记录）
- 后端实现（待开发）：
  - `backend/src/controllers/StoryboardController.ts`（阶段一生成逻辑）
  - `backend/src/controllers/StoryboardController.ts`（阶段三提取对白逻辑）
  - `backend/src/database/migrate-storyboard.ts`（数据库迁移脚本，可选）

**用户价值**
- ✅ 分镜提示词更完整，包含完整的对白信息
- ✅ AI 视频生成时能更准确地还原剧情对话
- ✅ 符合 2026 年业界最佳实践（提示词结构化设计）
- ✅ 提升分镜可读性，方便人工审核和调整

**预期效果**
- 分镜提示词中自动包含剧本对白
- 对白格式标准："角色名:台词内容"
- 纯动作场景不强制添加对白
- 向后兼容：已有数据不受影响

**部署时间**：2026-03-11
**状态**：✅ Product Spec 已更新、待代码实施

**参考文档**
- [深入实用环节,AI如何让剧本"活起来"?](https://news.qq.com/rain/a/20241014A096R500)
- [做AI短剧和漫画的都该看看:官方Prompt教我如何写剧本、做分镜、出片](https://zhuanlan.zhihu.com/p/1893351501025489868)
- [AI做短剧全流程教程-AI生成分镜图和定角](https://blog.csdn.net/m0_59236602/article/details/142782040)

---

## [v3.6.1] - 2026-03-04

### 模型升级：炫彩溶图模型更换

**变更原因**
- 火山引擎发布新版炫彩溶图模型 Doubao-Seedream-5.0-lite
- 新模型在图片融合质量和细节保留上有明显提升
- API 调用方式保持兼容，只需更换模型 ID

**变更内容**
1. **模型更换**
   - 原模型：`doubao-seedream-4-5-251128`（Doubao-Seedream-4.5）
   - 新模型：`doubao-seedream-5-0-260128`（Doubao-Seedream-5.0-lite）
   - API 端点：`https://ark.cn-beijing.volces.com/api/v3/images/generations`

2. **参数保持不变**
   - `sequential_image_generation: "disabled"`（禁用序列生成）
   - `response_format: "url"`（返回 URL 格式）
   - `size: "2K"`（分辨率配置）
   - `watermark: true`（保留水印）

3. **API KEY 池管理**
   - 继续使用后端已有的 Volcano API KEY 池
   - 轮询机制保持不变

**影响范围**
- **溶图节点**：所有溶图节点默认使用新模型
- **其他节点**：不受影响
- **历史工作流**：已有工作流可继续使用，新提交任务自动使用新模型

**测试验证**
- 确认新模型在人物外观保留、场景融合自然度上是否符合预期
- 对比 4.5 和 5.0-lite 的生成效果差异

---

## [v3.6.0] - 2026-03-04

### 功能优化：超分节点模型更换

**变更原因**
- KegeAI 平台不提供 Google Imagen 4.0 超分模型
- 需要使用图生图模型（gemini-3-pro-image-preview）模拟超分效果
- 原有超分倍率参数不适用于图生图模式

**变更内容**
1. **模型更换**
   - 原模型：传统超分模型（倍率放大）
   - 新模型：gemini-3-pro-image-preview（图生图模拟超分）
   - API 端点：`https://api.kegeai.top/v1beta/models/gemini-3-pro-image-preview:generateContent`

2. **参数调整**
   - **清晰度档位**（替换原超分倍率）：
     - 2K 分辨率
     - 4K 分辨率
     - 8K 分辨率
   - **宽高比选择**（新增）：
     - 16:9 横屏
     - 9:16 竖屏
     - 1:1 正方形
     - 4:3 标准

3. **系统保真提示词更新**
   - 原提示词（v3.1.0）：
     ```
     严格按照原图五官比例放大，禁止面部变形，禁止比例失调，保持人物特征完全一致。
     Upscale with strict facial feature preservation, no distortion, no proportion changes, maintain exact character appearance.
     ```
   - 新提示词（v3.6.0）：
     ```
     严格保持输入图片的所有内容、构图、人物外观、场景布局完全一致。
     仅对图片进行细节优化和清晰度提升，不改变任何主体元素。
     Strictly preserve all content, composition, character appearance, and scene layout from the input image.
     Only enhance details and clarity without changing any subject elements.
     ```

4. **UI 更新**
   - 节点参数区：
     - 移除"超分倍率"下拉框
     - 新增"清晰度档位"下拉框（2K / 4K / 8K）
     - 新增"宽高比"下拉框（16:9 / 9:16 / 1:1 / 4:3）
     - AI模型固定为 gemini-3-pro-image-preview
   - 按钮文案：
     - "超分"按钮 → "清晰度提升"按钮
   - 节点描述：
     - "图片超分辨率放大" → "使用 gemini-3-pro-image-preview 进行图片清晰度提升（图生图模拟超分效果）"

**技术实现**
- 调用方式：POST 请求到 KegeAI API
- 请求参数：
  ```json
  {
    "contents": [
      {
        "role": "user",
        "parts": [
          {"text": "保真提示词"},
          {"inline_data": {"mime_type": "image/jpeg", "data": "base64图片"}}
        ]
      }
    ],
    "generationConfig": {
      "responseModalities": ["TEXT", "IMAGE"],
      "imageConfig": {
        "aspectRatio": "16:9",
        "imageSize": "2K"
      }
    }
  }
  ```

**影响范围**
- 文件：`Product-Spec.md`（5处更新）
  - 2.2 节点化工作流（line 96）
  - 7.2 UI布局 - 超分节点（lines 1564-1573）
  - 九、补充说明 - 节点类型表格（line 2233）
  - 九、补充说明 - AI引擎表格（line 2254）
  - 八、用户使用流程（lines 2095-2102）
- 文件：`Product-Spec-CHANGELOG.md`（新增本条记录）

**用户价值**
- 解决痛点：KegeAI 无真正超分模型，使用图生图模拟实现清晰度提升
- 灵活性提升：支持自定义输出宽高比，适应不同场景需求
- 清晰度档位：2K/4K/8K 三档可选，满足不同质量需求

**预期效果**
- ✅ 图片清晰度提升至 2K/4K/8K
- ✅ 保持原图内容和构图不变
- ✅ 支持自定义宽高比输出
- ✅ 避免过度锐化和人脸崩坏

**部署时间**：2026-03-04
**状态**：✅ Product Spec 已更新、待代码实施

---

## [v3.6.0] - 2026-01-26

### 新增功能：上传下载节点多输出选择

**功能描述**
上传下载节点新增多输出选择功能，用户可指定将不同图片传递给不同下游节点，实现灵活的数据分发。

**核心能力**
1. **图片选择菜单**
   - 拖拽连线时弹出缩略图选择菜单
   - 菜单显示在目标节点输入点附近
   - 缩略图网格布局（120×120px，圆角8px，灰色边框）
   - 每个缩略图左上角显示编号标签（#1、#2、#3...）
   - 悬停时边框变蓝色，轻微放大效果

2. **连接线标签显示**
   - 连接线中间显示图片编号标签（如"#2"）
   - 标签样式：深色半透明背景，蓝色文字，圆角胶囊形状
   - 标签固定显示，不随鼠标悬停变化

3. **数据传递规则**
   - 下游节点通过 `node.content.images` 接收图片数据（数组形式，仅包含一个元素）
   - 未连接的图片不传递给任何下游节点（丢弃）
   - 支持同一上传下载节点连接多个不同下游节点，每条连接传递不同图片

4. **连接线数据结构扩展**
   - Connection 接口新增 `imageIndex?` 可选字段
   - 标准连接线：`{from: "node1", to: "node2"}`
   - 多输出连接线：`{from: "node1", to: "node2", imageIndex: 2}`
   - imageIndex 从 0 开始计数（0=第1张，1=第2张，以此类推）

5. **旧版连接兼容性**
   - 已有的旧版连接（无 imageIndex 字段）加载时提示"需要重新选择图片"
   - 用户点击该连接线时，自动弹出选择菜单
   - 选择后更新连接线数据，保存 imageIndex 字段

**技术实现**
- 修改类型定义：`Connection` 接口新增 `imageIndex?: number` 字段（types.ts）
- 新增 UI 组件：图片选择菜单（缩略图网格弹窗）
- 修改连接逻辑：Workspace.tsx 连接创建和数据传递逻辑
- 新增连接线渲染：连接线标签显示（SVG text 元素）

**用户价值**
- 解决痛点：上游节点输出多张图片时，无法灵活分配到不同下游节点
- 典型场景：
  - 上传下载节点处理2张图片 → #1传给局部重绘节点，#2传给视频生成节点
  - 上传下载节点处理3张图片 → #1传给超分节点，#2传给编辑节点，#3丢弃
- 提升工作流灵活性：一个上传下载节点可服务多个下游分支

**影响范围**
- 文件：`types.ts`（Connection 接口更新）
- 文件：`components/Workspace.tsx`（连接创建逻辑、菜单显示、连接线渲染）
- 文件：`components/NodeCard.tsx`（上传下载节点输出逻辑）
- 文件：`Product-Spec.md`（5处章节更新）

**UI 交互细节**
1. 用户从上传下载节点拖拽连线到目标节点
2. 松开鼠标时，在目标节点输入点附近弹出图片选择菜单
3. 菜单显示所有图片的缩略图网格（带编号）
4. 用户点击某个缩略图，菜单关闭
5. 连接线创建完成，中间显示编号标签（如"#2"）
6. 点击菜单外部或按 ESC 键取消连接

**效果**
- ✅ 支持将不同图片传递给不同下游节点
- ✅ 连接线标签清晰展示数据流向
- ✅ 旧版连接兼容性处理完善
- ✅ Connection 接口向后兼容

**部署时间**：2026-01-26
**状态**：✅ 已设计、待实施

---

## [v3.6.0] - 2026-01-26

### 技术文档完善：系统概述与架构补充

**变更描述**
基于《系统概述-完整版1月26.md》(v3.6)逆向更新Product Spec,补充完整的系统架构、技术实现和部署细节。

**变更内容**
1. **版本号更新**
   - Product Spec版本: v3.4.0 → v3.6.0
   - 更新日期: 2026-01-18 → 2026-01-26
   - 新增备份文件引用: `炫彩智星ai短剧工作站-backup-20260121-211713.tar.gz` (112MB)

2. **系统架构概览补充** (三、技术架构)
   - 新增整体架构图 (用户浏览器 → Nginx → 前端/后端 → 数据库/存储/AI引擎)
   - 新增MVC架构图 (前端组件层/服务层 + 后端路由/控制器/模型/服务层)
   - 前端技术栈版本精确化 (React 19.1.0, TypeScript 5.x, Vite 6.x, Tailwind CSS 3.4.17等)
   - 后端技术栈详细清单 (Node.js 18+, Express 4.21.2, PostgreSQL 14+, pg 8.13.3等)

3. **完整文件结构补充** (3.5节)
   - 开发环境文件结构 (120+行完整树状图,包含所有关键文件和行数标注)
   - 生产环境文件结构 (服务器部署目录完整路径)
   - 关键文件标注 (⭐ 核心文件, ⚠️ 敏感文件)

4. **数据库结构详细说明** (3.6节)
   - 数据库基本信息 (连接字符串、字符编码、时区)
   - 4个核心数据表完整DDL:
     - users表 (用户表): id/username/email/password_hash/points_balance/role
     - points_transactions表 (点数交易记录): id/user_id/amount/type/balance_after
     - render_tasks表 (云渲染任务): id/user_id/status/engine/input_key/output_url等
     - workflows表 (工作流保存): id/user_id/name/nodes/connections/canvas_state等
   - 状态机说明 (render_tasks表状态转换流程)
   - 索引设计说明

5. **API接口完整列表** (3.7节)
   - 认证相关 (`/api/auth`): register/login/me (3个接口)
   - 点数相关 (`/api/points`): balance/consume/transactions (3个接口)
   - 上传相关 (`/api/upload`): image/base64 (2个接口)
   - 工作流相关 (`/api/workflows`): CRUD完整接口 (5个接口)
   - 云渲染任务 (`/api/render-tasks`): create/query/list/retry (4个接口)
   - 代理相关 (`/api/proxy`): volcano (1个接口)

6. **部署架构详细说明** (3.8节)
   - 服务器信息 (域名juxian12345.cn, IP 43.154.80.163, 宝塔面板)
   - 端口分配 (80/443/3001/3002/5432/8888)
   - PM2进程管理 (当前运行进程列表, PM2常用命令)

7. **环境变量配置完整清单** (3.9节)
   - 前端.env (20+个环境变量,包含Gemini/KegeAI/Volcano/Pollo/COS/数据库/JWT/API地址)
   - 后端.env (30+个环境变量,包含数据库/JWT/服务器端口/AI引擎/COS/RunningHub/CORS/并发控制)

**技术实现**
- 文档结构: 从功能描述 → 功能+架构完整说明
- 新增章节: 6个完整技术章节 (3.5 ~ 3.9)
- 新增内容: 约500行详细技术规格
- 参考文档: 系统概述-完整版1月26.md (1072行)

**影响范围**
- Product Spec文档完整性: 从产品功能描述 → 产品功能+技术实现+部署架构完整说明
- 开发参考价值: 开发人员可直接基于Product Spec完整了解系统架构、数据库设计、API接口、部署方式
- 文档与代码一致性: 确保Product Spec准确反映当前系统实现 (基于系统概述v3.6逆向生成)
- 新开发人员入职: 可快速理解系统整体架构和技术栈

**用户价值**
- ✅ 开发人员: 快速理解系统架构,无需翻阅多个文档
- ✅ 运维人员: 完整的部署架构和环境变量清单,快速搭建环境
- ✅ 新成员入职: 一份文档了解产品功能+技术实现+部署方式
- ✅ 灾难恢复: 结合系统概述和备份文件,可快速恢复完整系统

**配置文件变更**
- `Product-Spec.md`:
  - 版本号: v3.4.0 → v3.6.0 (line 3)
  - 更新日期: 2026-01-18 → 2026-01-26 (line 4)
  - 新增备份文件引用 (line 5)
  - 新增6个技术章节 (3.1 ~ 3.9, 约500行)

**部署时间**：2026-01-26
**状态**：✅ 已完成

**备注**
- 本次更新不涉及功能变更,纯技术文档完善
- v3.5.0功能(错误恢复与暂停/重启)已在CHANGELOG记录,但Product Spec中保持待实施状态
- 系统实际运行版本可能介于v3.4.x ~ v3.5.x之间,文档版本号统一为v3.6.0以保持一致性

---

## [v3.4.1] - 2026-01-18

### 新增功能：任务管理抽屉面板

**功能描述**
新增顶部导航栏任务管理按钮和抽屉式面板，用于查看当前用户所有云端渲染任务的实时状态。

**核心能力**
1. **任务管理按钮**
   - 位置：顶部导航栏中间区域，位于个人中心按钮右侧
   - 样式：List图标 + "任务管理"文字，圆角方形容器
   - 状态：默认灰色，激活时蓝色背景
   - 点击行为：打开/关闭任务管理抽屉面板

2. **抽屉式面板**
   - 布局：从顶部导航栏下拉，宽度100%，固定高度400px
   - 动画：滑动动画(300ms)，打开时从上方滑入，关闭时滑出
   - 背景：深色半透明(bg-gray-900/98)，轻微模糊效果
   - z-index：55（位于导航栏之下，画布之上）

3. **任务列表显示**
   - 表格形式：7列（任务ID、类型、引擎、状态、进度、创建时间、耗时）
   - 状态标签：7种状态彩色标签（排队/已提交/运行中/上传中/完成/失败/已取消）
   - 进度条：running状态显示实时进度条和百分比
   - 空状态：无任务时显示"暂无任务"提示

4. **实时刷新机制**
   - 自动刷新：面板打开时每3秒自动轮询
   - 手动刷新：标题栏刷新按钮，点击立即刷新
   - 刷新提示：刷新中显示旋转动画

5. **数据筛选**
   - 用户筛选：仅显示当前登录用户的任务（后端根据Token/Session解析userId）
   - 状态筛选：显示所有状态的任务（queued/submitted/running/uploading/succeeded/failed/cancelled）
   - 排序规则：按创建时间倒序（最新的在最前）
   - 数量限制：最多显示50条任务

6. **遮罩层交互**
   - 背景：黑色半透明(bg-black/30)
   - 位置：覆盖整个画布区域
   - 点击行为：关闭抽屉面板
   - 动画：淡入淡出效果

**技术实现**
- 新增 UI 组件：`components/TaskManagementDrawer.tsx`
- 新增类型定义：扩展 `types/cloudRender.ts`（RenderTaskListItem接口）
- API 调用：`GET /api/render-tasks?status=queued,submitted,running,uploading,succeeded,failed,cancelled&limit=50`
- 轮询机制：React useEffect + setInterval（3秒轮询，仅在面板打开时）
- 状态管理：React useState（抽屉开关状态、任务列表数据）

**UI 布局规范**
详见 Product-Spec.md 第7.2节"任务管理抽屉面板布局（v3.4.1新增）"

**用户价值**
- 统一查看所有云端渲染任务的实时状态
- 无需进入具体节点即可监控任务进度
- 支持查看历史任务记录（成功/失败）
- 为未来扩展更多云端渲染类型预留接口

**影响范围**
- 文件：`App.tsx`（新增任务管理按钮、抽屉面板集成）
- 文件：`Product-Spec.md`（新增任务管理抽屉面板布局规范）
- 文件：`components/TaskManagementDrawer.tsx`（新增）
- API：复用现有 `GET /api/render-tasks` 接口

**效果**
- ✅ 提供统一的任务监控入口
- ✅ 实时显示任务状态和进度
- ✅ 支持自动和手动刷新
- ✅ 响应式设计，适配不同屏幕尺寸

### UI优化：细节重绘节点显示改进

**变更描述**
优化细节重绘节点的输入输出图片显示方式，提升用户体验。

**变更内容**
1. **输入图片缩略图**（新增）
   - 位置：节点卡片外部左上角，像角标一样贴在卡片上
   - 尺寸：120×120px
   - 样式：圆角8px，边框2px（灰色或蓝色），轻微阴影效果
   - 绝对定位：relative to 节点容器，left: -60px, top: -60px
   - 显示内容：从上游节点接收的输入图片

2. **输出图片显示**（优化）
   - 位置：节点画面预览框中心，占据主要区域
   - 显示内容：修复后的完整图片
   - 样式：参考溶图节点，完整填充预览框（object-fit: cover 或 contain）
   - 占位符：未修复时显示灰色 Image 图标(40px) + "等待画面"灰色大写文字（统一界面文案风格）

3. **参考风格**
   - 溶图节点（输入图片缩略图 + 输出图片主显示）

**用户价值**
- 清晰展示输入图片，用户可随时查看修复前的原图
- 修复后的结果图以完整形式展示在节点中心，方便预览效果
- 输入输出分离显示，界面更清晰，操作更直观

**影响范围**
- 文件：`Product-Spec.md`（更新细节重绘节点 UI 显示规范）
- 文件：`components/nodes/DetailRefineNode.tsx`（实现输入缩略图和输出图片显示）

**效果**
- ✅ 输入图片以角标形式显示在节点外部左上角
- ✅ 修复后的图片完整显示在节点画面预览框中心
- ✅ 参考溶图节点的显示风格，保持界面一致性

---


## [v3.4.0] - 2026-01-18

### 新增功能：细节重绘节点

**功能描述**
新增基于云端 ComfyUI 工作流的细节重绘节点，解决分镜图中多人图像导致的人脸崩坏和细节模糊问题。

**核心能力**
1. **云端渲染**
   - 基于 RunningHub + ComfyUI 实现
   - 使用 wan 2.2 超强细节重绘工作流模板
   - 支持轻度/中度/重度三档修复强度

2. **任务管理**
   - 状态机：queued → submitted → running → uploading → succeeded/failed/cancelled（小写枚举）
   - 前端轮询任务状态（每 2 秒）
   - 支持刷新页面后任务恢复
   - 失败重试机制

3. **并发控制**
   - 全局最多 10 个任务同时运行（统计 `status IN ('submitted', 'running')`）
   - 单用户最多 2 个任务同时运行
   - IO（下载上传）最多 3 个并发（统计 `status = 'uploading'`）
   - 超出限制自动排队

4. **可靠性保障**
   - 幂等性：支持 idempotencyKey 防止重复提交（唯一索引）
   - 超时回收：任务超过 10 分钟自动标记失败
   - 存储策略：COS 作为唯一交付源

**技术实现**
- 新增类型定义：`types/cloudRender.ts`
- 新增抽象接口：`services/cloudRender/CloudRenderEngine.ts`
- 新增 RunningHub 实现：`services/cloudRender/engines/RunningHubEngine.ts`
- 新增任务管理：`services/cloudRender/RenderTaskService.ts`
- 新增轮询调度器：`services/cloudRender/RenderTaskPoller.ts`（轮询 queued/submitted/running/uploading 四种状态）
- 新增 COS 服务：`services/cosService.ts`
- 新增 UI 组件：`components/nodes/DetailRefineNode.tsx`
- 新增数据库表：`render_tasks`（PostgreSQL，启用 pgcrypto 扩展）

**后端 API**
- `POST /api/render-tasks`：创建渲染任务（userId 从 Token 解析，workflowId 后端配置）
- `GET /api/render-tasks/:taskId`：查询任务状态
- `GET /api/render-tasks`：查询任务列表（userId 从 Token 解析）
- `POST /api/render-tasks/:taskId/retry`：重试失败任务

**架构升级：云端渲染抽象层**
设计了 `CloudRenderEngine` 抽象接口，支持未来扩展多个云端 GPU 平台：
- 当前实现：RunningHub
- 未来扩展：Replicate、Modal、自建 ComfyUI 服务器等
- 接口调整：`fetchResult` 变为可选方法（某些平台 getStatus 已包含输出）

**用户价值**
- 解决九宫格分镜中多人图像的人脸崩坏问题
- 提升超分后的细节清晰度
- 修复低质量输入图片的质量问题

**存储变更**
- 从阿里云 OSS 迁移到腾讯云 COS（统一存储方案）

**安全增强**
- userId 由后端从鉴权 Token/Session 解析，前端不传递
- workflowId 由后端 RunningHubEngine 配置提供，前端不传递
- 防止越权访问和工作流滥用

**数据库优化**
- PostgreSQL DDL 语法修正（INDEX 需单独创建）
- 添加唯一索引：idempotency_key
- user_id 类型改为 BIGINT
- 状态枚举统一为小写（queued/submitted/running/uploading/succeeded/failed/cancelled）

**轮询器完善**
- 轮询范围扩展：queued、submitted/running、uploading 三类任务
- 并发闸门基于数据库统计：`status IN ('submitted', 'running')` 和 `status = 'uploading'`
- 避免状态推进阻塞和 IO 并发失控

---


## [v3.5.0] - 2026-01-18

### 新增功能：AI分镜生成暂停/重启与错误恢复

**问题描述**
- 用户反馈：AI分镜生成耗时长（3-10分钟），一旦中途出错需要完全重新生成，浪费时间和点数
- 典型场景：
  - 步骤2（九宫格）超时失败，需要从步骤1重新开始
  - 步骤3（四宫格）网络异常，已生成的步骤1+2结果丢失
  - 生成到一半临时有事需要暂停，无法保存进度
- 原因分析：
  - 三步生成流程是串行执行，任一步骤失败则全部丢弃
  - 没有中间状态保存机制
  - 用户无法主动暂停生成
  - 失败后只能点击"重新生成"，从头开始

**解决方案**

### 1. 暂停触发机制

#### 自动暂停（错误触发）
当以下情况发生时，系统自动暂停生成：
- API错误（500/503等服务器错误）
- 请求超时（300秒超时触发）
- 网络异常（网络断开、请求失败）
- AI引擎返回错误（速率限制、参数错误等）

**实现位置**：`components/StoryboardChatWindow.tsx`
```typescript
// handleGenerate函数中的错误捕获
catch (error: any) {
  console.error('❌ 生成失败:', error);

  // 找到当前正在执行的步骤并标记为失败
  const currentStep = steps.find(s => s.status === 'loading');
  if (currentStep) {
    updateStepStatus(currentStep.name, 'failed', 0, error.message);
  }

  // 保留已成功步骤的数据
  // beatBreakdown、beatBoardPrompt等state保持不变

  alert(`生成失败：${error.message}\n\n已保留成功步骤的结果，点击"从断点重试"可继续生成`);
}
```

#### 手动暂停（用户触发）
用户可在生成过程中主动暂停：
- UI显示"暂停生成"按钮（仅在生成中显示）
- 点击后终止当前API请求
- 保留当前步骤之前的所有成功结果

**实现位置**：`components/StoryboardChatWindow.tsx`
```typescript
// 新增暂停状态
const [isPaused, setIsPaused] = useState(false);
const abortControllerRef = useRef<AbortController | null>(null);

// 生成按钮逻辑
<button
  onClick={isPaused ? handleResumeGeneration : handleGenerate}
  disabled={steps.some(s => s.status === 'loading')}
  className="w-full mt-3 bg-gradient-to-r from-purple-600 to-blue-600..."
>
  {steps.some(s => s.status === 'loading') ? (
    <>
      <span>生成中...</span>
      <button onClick={handlePause} className="ml-2 text-xs">暂停</button>
    </>
  ) : isPaused ? '继续生成' : '读取并生成（九宫格）'}
</button>

// 暂停函数
const handlePause = useCallback(() => {
  if (abortControllerRef.current) {
    abortControllerRef.current.abort(); // 终止API请求
    setIsPaused(true);

    // 将当前loading步骤标记为idle
    setSteps(prev => prev.map(step =>
      step.status === 'loading' ? { ...step, status: 'idle', progress: 0 } : step
    ));
  }
}, []);
```

### 2. 状态保留机制

#### React State保留
已生成的数据通过React state持久化：
- `beatBreakdown`：步骤1（节拍拆解）结果
- `beatBoardPrompt`：步骤2（九宫格）结果
- `sequenceBoardPrompt`：步骤3（四宫格）结果
- `motionPromptResult`：步骤4（动态提示词）结果

失败或暂停时，只清除当前步骤的loading状态，不清除已完成步骤的数据。

#### 本地缓存（可选增强）
为防止页面意外刷新导致数据丢失，可选择性使用localStorage缓存：
```typescript
// 每次步骤完成后保存到localStorage
useEffect(() => {
  if (beatBreakdown) {
    localStorage.setItem('storyboard_cache_breakdown', JSON.stringify(beatBreakdown));
  }
  if (beatBoardPrompt) {
    localStorage.setItem('storyboard_cache_beatboard', JSON.stringify(beatBoardPrompt));
  }
  // ... 其他步骤类似
}, [beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, motionPromptResult]);

// 组件初始化时尝试恢复
useEffect(() => {
  const cachedBreakdown = localStorage.getItem('storyboard_cache_breakdown');
  if (cachedBreakdown) {
    setBeatBreakdown(JSON.parse(cachedBreakdown));
    updateStepStatus('beatBreakdown', 'completed', 100);
  }
  // ... 其他步骤类似
}, []);
```

**注意**：页面刷新后失败状态清除，localStorage只保留completed步骤的数据。

### 3. 智能续传机制

#### 自动检测失败步骤
系统根据steps数组状态自动判断从哪里继续：
```typescript
const getNextStepToRun = useCallback(() => {
  // 如果步骤1未完成或失败，从步骤1开始
  if (!beatBreakdown || steps[0].status === 'failed') {
    return 'beatBreakdown';
  }

  // 如果步骤2未完成或失败，从步骤2开始
  if (!beatBoardPrompt || steps[1].status === 'failed') {
    return 'beatBoard';
  }

  // 如果步骤3未完成或失败，从步骤3开始
  if (!sequenceBoardPrompt || steps[2].status === 'failed') {
    return 'sequenceBoard';
  }

  // 如果步骤4未完成或失败，从步骤4开始
  if (!motionPromptResult || steps[3].status === 'failed') {
    return 'motionPrompts';
  }

  return null; // 全部完成
}, [beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, motionPromptResult, steps]);
```

#### 从断点重试
"从断点重试"按钮逻辑：
```typescript
const handleRetryFromBreakpoint = useCallback(async () => {
  const nextStep = getNextStepToRun();

  if (!nextStep) {
    alert('所有步骤已完成');
    return;
  }

  try {
    if (nextStep === 'beatBreakdown') {
      // 从步骤1开始（完全重新生成）
      await handleGenerate();
    } else if (nextStep === 'beatBoard') {
      // 从步骤2开始（复用步骤1结果）
      updateStepStatus('beatBoard', 'loading', 10);
      const beatBoard = await generateBeatBoardPrompt(beatBreakdown!, scriptText);
      setBeatBoardPrompt(beatBoard);
      updateStepStatus('beatBoard', 'completed', 100);
    } else if (nextStep === 'sequenceBoard') {
      // 从步骤3开始（复用步骤1+2结果）
      updateStepStatus('sequenceBoard', 'loading', 0);
      const sequenceBoard = await generateSequenceBoardPrompt(
        beatBoardPrompt!,
        scriptText,
        selectedSequenceGrids
      );
      setSequenceBoardPrompt(sequenceBoard);
      updateStepStatus('sequenceBoard', 'completed', 100);
    } else if (nextStep === 'motionPrompts') {
      // 从步骤4开始（复用步骤1+2+3结果）
      updateStepStatus('motionPrompts', 'loading', 0);
      const motionPrompts = await generateMotionPrompts(
        beatBoardPrompt!,
        sequenceBoard!,
        scriptText
      );
      setMotionPromptResult(motionPrompts);
      updateStepStatus('motionPrompts', 'completed', 100);
    }
  } catch (error: any) {
    console.error('重试失败:', error);
    updateStepStatus(nextStep, 'failed', 0, error.message);
  }
}, [getNextStepToRun, beatBreakdown, beatBoardPrompt, sequenceBoardPrompt, scriptText, selectedSequenceGrids]);
```

### 4. UI交互设计

#### 生成中状态（显示暂停按钮）
```jsx
{steps.some(s => s.status === 'loading') && (
  <button
    onClick={handlePause}
    className="absolute top-4 right-4 px-3 py-1 bg-yellow-600 hover:bg-yellow-500 text-white text-xs rounded"
  >
    ⏸ 暂停生成
  </button>
)}
```

#### 失败状态（显示重试按钮）
```jsx
{steps.some(s => s.status === 'failed') && (
  <div className="mt-3 p-3 bg-red-900/20 border border-red-700 rounded-lg">
    <div className="flex items-center justify-between">
      <span className="text-xs text-red-400">
        生成失败，已保留成功步骤的结果
      </span>
      <button
        onClick={handleRetryFromBreakpoint}
        className="px-3 py-1 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded"
      >
        🔄 从断点重试
      </button>
    </div>
  </div>
)}
```

#### 单步重试
在进度列表中，失败步骤显示重试图标：
```jsx
{step.status === 'failed' && (
  <button
    onClick={() => handleRetrySingleStep(step.name)}
    className="ml-2 text-xs text-blue-400 hover:text-blue-300"
    title="重试此步骤"
  >
    🔄 重试
  </button>
)}
```

### 5. 典型使用场景

#### 场景1：步骤2（九宫格）超时失败
1. 用户点击"读取并生成"
2. 步骤1（节拍拆解）成功完成 ✅
3. 步骤2（九宫格）运行到150秒时超时 ❌
4. 系统自动暂停，显示错误信息
5. 用户点击"从断点重试"按钮
6. 系统直接从步骤2重新开始，不重跑步骤1
7. 步骤2成功完成，继续执行步骤3

**节省时间**：原本需要重新生成步骤1（约60秒），现在直接跳过

#### 场景2：步骤3（四宫格）网络异常
1. 步骤1、步骤2已成功完成 ✅✅
2. 步骤3（四宫格）运行时网络断开 ❌
3. 系统自动暂停，保留步骤1+2结果
4. 用户修复网络后，点击步骤3旁的"🔄 重试"
5. 仅重跑步骤3，步骤1+2结果保留

**节省时间**：原本需要重新生成步骤1+2（约120秒），现在直接跳过

#### 场景3：用户手动暂停
1. 生成进行到步骤2时，用户临时有事
2. 点击"⏸ 暂停生成"按钮
3. 系统停止当前API请求，保留步骤1+2结果
4. 用户随时回来点击"继续生成"按钮
5. 系统从步骤3继续执行

**节省时间**：用户可灵活控制生成节奏，不必担心中途中断导致重来

### 技术实现细节

**AbortController集成**
使用浏览器原生API终止fetch请求：
```typescript
const abortControllerRef = useRef<AbortController | null>(null);

// 在API调用中使用
const generateBeatBreakdown = async (...args) => {
  const controller = new AbortController();
  abortControllerRef.current = controller;

  const response = await fetch(url, {
    signal: controller.signal,
    // ... 其他配置
  });

  // 请求完成后清除引用
  abortControllerRef.current = null;
};
```

**状态机管理**
步骤状态转换：
- `idle` → `loading`（开始生成）
- `loading` → `completed`（成功）
- `loading` → `failed`（失败）
- `loading` → `idle`（手动暂停）
- `failed` → `loading`（重试）

### 影响范围

**修改文件（1个）**：
- `components/StoryboardChatWindow.tsx`（lines 96-177）
  - 新增暂停/继续按钮UI
  - 新增abortController逻辑
  - 新增智能续传函数（getNextStepToRun、handleRetryFromBreakpoint、handleRetrySingleStep）
  - 修改错误处理逻辑（保留已成功步骤数据）
  - 新增localStorage缓存机制（可选）

**新增功能（3个）**：
- 手动暂停：用户主动暂停生成
- 自动暂停：错误时自动暂停
- 智能续传：从失败步骤继续

**UI变更（4处）**：
- 生成按钮：支持"生成"/"暂停"/"继续"三种状态
- 暂停按钮：生成中显示
- 从断点重试按钮：失败后显示
- 单步重试按钮：每个失败步骤旁显示

### 预期效果

✅ **大幅节省时间成本**：步骤2失败时，节省60秒（无需重跑步骤1）
✅ **提高成功率**：网络抖动不再导致全部重来，可单独重试失败步骤
✅ **增强用户控制感**：支持手动暂停，灵活安排生成时间
✅ **降低点数浪费**：保留成功步骤结果，避免重复消耗API调用点数
✅ **提升稳定性**：300秒超时 + 智能续传，长时间生成也能稳定完成

### 用户体验改善

**优化前**：
- 步骤2失败 → 必须从步骤1重新开始 → 浪费60秒+点数
- 无法暂停 → 生成到一半必须等待完成
- 失败提示不明确 → 不知道哪一步失败
- 只能"重新生成" → 全部重来

**优化后**：
- 步骤2失败 → 点击"从断点重试" → 直接从步骤2继续 → 节省60秒
- 可手动暂停 → 临时有事可暂停，随时继续
- 失败步骤清晰标记 → 红色标记+错误信息+重试按钮
- 支持单步重试 → 精准重试失败步骤，最大化复用已成功结果

### 部署时间
- 2026-01-18 - 功能设计与Product Spec更新
- 待实施：代码实现和测试

### 状态
✅ 已设计、待实施

---


---

## [v3.3.5] - 2026-01-17

### 新增：分镜生成确认与动态提示词扩展

**变更原因**
- 四宫格生成前需要用户确认与选择，避免误触与浪费
- 动态提示词需要覆盖九宫格与已生成四宫格

**变更内容**
1. **九宫格后确认生成四宫格**：
   - 九宫格生成完成后，用户必须确认并选择格子才可生成四宫格
2. **九宫格格子可选**：
   - 支持多选九宫格格子生成对应四宫格
3. **动态提示词覆盖范围扩大**：
   - 动态提示词包含全部九宫格 + 已生成四宫格

**影响范围**
- 文件：`components/StoryboardChatWindow.tsx`
- 文件：`services/storyboardGenerationService.ts`
- 文件：`types/storyboard.ts`

**效果**
- ✅ 四宫格生成更可控
- ✅ 动态提示词覆盖更完整

---


---

## [v3.3.4] - 2026-01-17

### 优化：性能与并发调度升级

**变更原因**
- 多用户同时操作时需要更稳定的并发与队列控制
- 首屏加载与资源体积需要进一步优化
- 生产环境日志过多影响性能与可读性

**变更内容**
1. **前端分包与懒加载**：
   - Vite `manualChunks` 拆分 `react-vendor`/`vendor`
   - `App.tsx` 对 `Workspace`/`Auth`/`AdminPanel`/`ProfileCenter`/`StoryboardChatWindow` 懒加载
2. **生产日志降噪**：
   - 生产环境禁用 `console.log/warn`
   - `safeLog`/`safeError` 仅在 dev 输出
3. **后端代理队列化（每用户2 + 全局60）**：
   - 后端代理改为排队等待，不再直接返回 429
   - 以 userId/IP 为维度限制并发，确保多用户公平

**影响范围**
- 文件：`vite.config.ts`
- 文件：`App.tsx`
- 文件：`index.tsx`
- 文件：`services/errorHandler.ts`
- 文件：`backend/src/routes/proxy.ts`

**效果**
- ✅ 首屏加载更快、资源拆分更清晰
- ✅ 日志噪音显著降低
- ✅ 多用户场景下并发更稳定

---


---

## [v3.3.3] - 2026-01-16

### 修复与优化：KEGEAI高并发稳定性与超时

**变更原因**
- 同时触发多路KEGEAI请求时，出现400/500与502
- 分镜生成链路耗时较长，需要更稳的超时与并发策略

**变更内容**
1. **前端队列化KEGEAI请求**：
   - 统一将KEGEAI文生图/图生图/分镜文本请求加入队列
   - 通过节点级并发限制，防止同一批请求并发过高
2. **KEGEAI并发限制**：
   - `kegeai` 节点最大并发固定为 2
   - 其他节点不受影响，仍沿用默认并发值
3. **分镜文本超时提升**：
   - 分镜生成调用超时统一提升到 300 秒
   - 代理服务 `upload-server` 的文本超时同步提升到 300 秒

**影响范围**
- 文件：`services/queue/TaskQueueManager.ts`
- 文件：`services/queue/index.ts`
- 文件：`services/engines/kegeaiEngine.ts`
- 文件：`services/storyboardGenerationService.ts`
- 文件：`server/upload-server.cjs`

**效果**
- ✅ KEGEAI并发请求更加稳定
- ✅ 分镜生成超时显著降低

---


---

## [v3.3.2] - 2026-01-15

### 修改：全面改用KEGEAI gpt-5.2

**变更原因**
- 统一AI模型调用，简化系统架构
- KEGEAI gpt-5.2性能稳定，输出质量符合要求
- 移除对Gemini API的依赖

**变更内容**
1. **所有生成步骤改用KEGEAI gpt-5.2**：
   - 步骤1：节拍拆解 - Gemini 2.0 Flash Exp → KEGEAI gpt-5.2
   - 步骤2：Beat Board九宫格提示词 - Gemini 2.0 Flash Exp → KEGEAI gpt-5.2
   - 步骤3：Sequence Board四宫格提示词 - Gemini 2.0 Flash Exp → KEGEAI gpt-5.2
   - 步骤4：动态提示词生成 - 保持使用KEGEAI gpt-5.2

2. **代码清理**：
   - 移除 `storyboardGenerationService.ts` 中的 `callGeminiAPI` 函数（lines 127-174）
   - 所有API调用统一使用 `callKegeAIAPI` 函数
   - 更新文件头注释，标注v3.3.2版本说明

**影响范围**
- 文件：`services/storyboardGenerationService.ts`
- 变更：3处API调用替换 + 1个废弃函数移除

**技术细节**
- API端点：`https://api.kegeai.top/v1/chat/completions`
- 模型：`gpt-5.2`
- 参数：temperature=0.7, max_tokens=2000
- 请求格式：OpenAI兼容格式

**效果**
- ✅ 系统架构简化，统一使用KEGEAI
- ✅ 减少外部API依赖
- ✅ 代码更易维护

---


---

## [v3.3.1] - 2026-01-15

### 新增功能：动态提示词生成（第四步）

**功能描述**
在AI分镜对话窗口的三步生成流程基础上，新增第四步：动态提示词生成。

**核心能力**
1. **自动生成36个动态提示词**
   - 基于Sequence Board的36个场景（9组×4格）
   - 每个场景生成一个简洁的动态描述（20-80字符）
   - 遵循专业的Motion Prompt方法论

2. **Motion Prompt方法论**
   - **第一性原则**：
     - 图片已见原则：只描述变化，不描述静态元素
     - 简洁优先：20-80字符最佳，最多150字符
     - 具体动作原则：用具体物理动作，不用抽象概念
     - 运动限制原则：最多1-2个镜头运动，1-2个主体动作
   - **基本公式**：镜头运动 + 主体动作 + 速度/节奏 + 氛围/风格

3. **UI集成**
   - 新增第4个步骤进度显示："动态提示词"
   - 新增第3个标签页："动态提示词"
   - 支持复制和导出为Markdown文件

4. **输出格式**
   - 36个动态提示词按9组展示（每组4个）
   - 每个提示词包含：来源格子编号、全局编号、动态描述
   - 完整文本包含项目信息和所有提示词

**技术实现**
- 新增类型定义：`MotionPrompt`, `MotionPromptResult` (types/storyboard.ts)
- 新增生成函数：`generateMotionPrompts` (services/storyboardGenerationService.ts)
- 新增文本生成函数：`generateMotionPromptsFullText`
- AI模型：使用KEGEAI gpt-5.2
- 调用方式：循环36次，每次生成1个提示词

**用户价值**
- 快速生成视频动态提示词，无需手动编写
- 遵循专业方法论，输出质量符合AI视频生成要求
- 支持导出标准格式，可直接用于AI视频生成工具

---


---

## [v3.3.0] - 2026-01-15

### 新增功能：AI分镜对话窗口

**功能描述**
新增固定在画布左侧的AI对话窗口，支持用户输入剧本后自动生成分镜提示词（九宫格 + 四宫格）。

**核心能力**
1. **剧本输入**
   - 支持多行文本输入
   - 可选择视觉风格（国漫/日漫/韩漫/3D CG/真人写实）
   - 可选择目标媒介（漫剧/短剧/电影/MV）
   - 可选择画幅比例（16:9横屏/9:16竖屏）

2. **三步生成流程**
   - 步骤1：节拍拆解（识别10个关键节拍，选取9个锚点）
   - 步骤2：Beat Board九宫格提示词（9个场景的详细描述）
   - 步骤3：Sequence Board四宫格提示词（9组×4格=36个场景）

3. **生成进度显示**
   - 实时显示3个步骤的执行状态（idle/loading/completed/failed）
   - 进度条动画
   - 错误信息提示

4. **提示词输出**
   - 标签页切换（九宫格/四宫格）
   - 复制全部提示词到剪贴板
   - 导出为Markdown文件

5. **UI交互**
   - 折叠/展开机制（100px ↔ 400px）
   - 固定在画布左侧，不影响现有工作流
   - 响应式布局，支持全屏高度

**技术实现**
- 新增类型定义：`types/storyboard.ts`
- 新增API服务：`services/storyboardGenerationService.ts`
- 新增UI组件：`components/StoryboardChatWindow.tsx`
- 集成到：`components/Workspace.tsx`

**AI能力调用**
- 使用 Gemini 2.0 Flash Exp 模型
- 三次独立API调用（节拍拆解 → 九宫格 → 四宫格）
- 四宫格生成采用循环调用（9次），每次生成1组4格

**用户价值**
- 快速生成专业的分镜提示词，无需手动编写
- 遵循影视分镜专业方法论（节拍拆解 → Beat Board → Sequence Board）
- 支持导出为标准格式，可直接用于AI图像生成

---

## [v3.2.1] - 2026-01-17

### 优化：超分图片质量提升 - 减少锐化与崩坏

**问题描述**
- 用户反馈超分后的图片质量存在问题：
  - 线条过于锐利、生硬，失去原图的柔和绘画感
  - 人脸容易崩坏，特别是眼睛、鼻子、嘴巴边缘出现变形
  - 纹理过度增强，画面过度锐化，出现明显的锐化光晕
  - 对比原图：原图柔和自然，超分后过于"硬"
- 典型症状：
  - 边缘出现白色或彩色锐化光晕
  - 人脸细节重绘导致五官变形
  - 插画质感丢失，变成过度锐化的照片质感

**根本原因**
- 超分使用的是 **火山引擎的图生图模型** `doubao-seedream-4-5-251128`，不是专业超分模型
- 提示词中包含 `Refine subtle details and textures`（细化纹理），导致过度锐化
- 图生图模型倾向于**重新绘制**而非放大，容易改变人物五官

**解决方案**

### 1. 优化提示词（services/geminiService.ts）

**基础提示词优化**（line 427）：
```typescript
// 修改前 (v3.1.0):
const basePrompt = `Upscale this image to ${scale}x resolution while keeping a natural look. Refine subtle details and textures without over-sharpening. Maintain original style and lighting for a clean, high-quality ${scale === 2 ? '2K' : '4K'} output.`;

// 修改后 (v3.2.1):
const basePrompt = `Upscale this image to ${scale}x resolution with natural, smooth details. Preserve the original soft painting style and gentle textures. Avoid over-sharpening edges. Maintain the original artistic look and lighting for a natural ${scale === 2 ? '2K' : '4K'} output with soft, organic quality.`;
```

**关键变化**：
- ✅ 移除 `Refine subtle details and textures` → 添加 `Preserve the original soft painting style`
- ✅ 添加 `Avoid over-sharpening edges` 明确禁止锐化
- ✅ 强调 `soft, organic quality` 柔和自然质感

**系统保真提示词强化**（line 430）：
```typescript
// 修改前 (v3.1.0):
const systemFidelityPrompt = `严格按照原图五官比例放大，禁止面部变形，禁止比例失调，保持人物特征完全一致。Upscale with strict facial feature preservation, no distortion, no proportion changes, maintain exact character appearance.`;

// 修改后 (v3.2.1):
const systemFidelityPrompt = `严格保持原图绘画风格，禁止增加不存在的细节，禁止锐化边缘，禁止改变人物五官，保持柔和自然的插画质感。Only upscale, do not redraw. Strictly preserve original illustration style with soft edges. No face reconstruction, no edge enhancement, no additional details. Keep the gentle, natural painting quality.`;
```

**关键变化**：
- ✅ 添加 `Only upscale, do not redraw` 明确禁止重绘
- ✅ 添加 `No edge enhancement, no additional details` 禁止边缘增强
- ✅ 强调 `Keep the gentle, natural painting quality` 保持柔和插画质感

### 2. 更新日志版本号（line 440）
```typescript
console.log('\n🔍 ========== 超分处理请求 (v3.2.1 柔和优化版) ==========');
```

**影响范围**
- 文件：`services/geminiService.ts` (lines 426-430, 440)
- 修改：2处提示词优化 + 1处日志版本更新

**技术细节**
- **超分模型**：doubao-seedream-4-5-251128（火山引擎图生图模型）
- **提示词长度**：基础提示词约 200 字符，系统保真提示词约 250 字符
- **API 调用**：通过 `generateImage()` 函数调用，传递参考图和提示词
- **提示词拼接逻辑**：基础提示词 + 系统保真提示词 + 用户补充说明(userNote)

**预期效果**
- ✅ 线条不再生硬，保持原图的柔和度
- ✅ 人脸崩坏率显著降低（禁止重绘、禁止边缘增强）
- ✅ 保持原图的绘画风格和插画质感
- ✅ 避免过度锐化和锐化光晕
- ✅ 细节提升但不失自然

**用户操作**
1. 清除浏览器缓存（Ctrl + Shift + Delete）或强制刷新（Ctrl + F5）
2. 重新测试超分功能
3. 对比超分前后效果，验证柔和度和保真度

**部署时间**：2026-01-17 22:30
**状态**：✅ 已编译、已部署、前端已更新

---


---

## [v3.2.0] - 2026-01-14

### 优化：批量并发生成

**功能描述**
优化分镜节点的批量生成功能，支持按节点分组的独立并发控制。

**核心改进**
1. **任务队列重构**
   - 从全局队列改为按节点ID分组的队列
   - 每个节点独立管理自己的任务队列
   - 每个节点最多3个并发任务

2. **实时反馈**
   - 分镜节点显示小角标（运行中数量、排队数量）
   - 支持取消当前节点的所有任务
   - 实时轮询更新（每2秒）

3. **失败处理**
   - 失败格子显示红色标记
   - 点击失败格子可重试
   - 失败提示词保存到localStorage

4. **展开面板自动排列**
   - 横向优先布局
   - 超出视口自动换行
   - 支持多级展开

**技术实现**
- 重构：`services/queue/TaskQueueManager.ts`
- 更新：`components/NodeCard.tsx`（分镜节点）
- 更新：`components/StoryboardExpandPanel.tsx`
- 更新：`components/Workspace.tsx`（自动排列算法）

---

## [v3.1.0] - 2026-01-10

### 新增功能：分镜展开面板和递归展开

**功能描述**
支持右键点击分镜节点的九宫格格子，展开为独立的四宫格面板，并支持递归展开。

**核心能力**
1. **分镜展开面板**
   - 右键点击九宫格格子，创建独立的展开面板
   - 展开面板显示四宫格细化内容
   - 支持拖拽移动和调整大小
   - 紫色虚线连接源格子和展开面板

2. **递归展开**
   - 右键点击展开面板的格子，继续展开
   - 支持多级展开，无限递归
   - 每次展开可选择4宫格或9宫格
   - 自动切割父面板图片作为参考图

3. **展开面板连接**
   - 支持从展开面板拖拽连线到其他节点
   - 橙色实线表示展开面板到节点的连接
   - 传递完整宫格图到目标节点

**技术实现**
- 新增类型：`StoryboardExpandPanel`
- 新增组件：`components/StoryboardExpandPanel.tsx`
- 更新：`components/Workspace.tsx`（展开面板管理）
- 新增工具：`utils/imageCrop.ts`（图片切割）

---

## [v3.0.0] - 2026-01-05

### 基础功能：节点化工作流

**功能描述**
建立完整的节点化分镜创作工作流，支持从剧本到视频的全流程。

**核心能力**
1. **10种节点类型**
   - 剧本节点：输入剧本，AI解析角色和场景
   - 角色节点：生成角色外观图
   - 场景节点：生成场景图
   - 溶图节点：融合角色和场景
   - 导演节点：调整镜头语言
   - 分镜节点：生成九宫格分镜图
   - 编辑节点：裁切、调整图片
   - 超分节点：图片超分辨率放大
   - 上传下载节点：上传到OSS或下载到本地
   - 视频节点：图片转视频

2. **节点连接和数据流**
   - 拖拽连线传递数据
   - 自动检测循环依赖
   - 支持多输入多输出

3. **素材面板**
   - 视频节点自动创建素材面板
   - 支持素材排序和选择
   - 拖拽调整面板位置和大小

4. **AI引擎集成**
   - KegeAI：文生图、图生图
   - Gemini：文生图、图生图
   - MiniMax：图生视频
   - Pollo：图生视频
   - Volcano：图生视频

**技术实现**
- 核心类型：`types/index.ts`
- 主工作区：`components/Workspace.tsx`
- 节点卡片：`components/NodeCard.tsx`
- 素材面板：`components/MaterialPanel.tsx`
- AI服务：`services/geminiService.ts`、各引擎服务文件

---


## [v3.0.8] - 2026-01-11
### 删除
- **移除API配置功能**:
  - **变更原因**: API密钥写死在代码中，用户不需要在UI中配置
  - **删除内容**:
    - 顶部导航栏的API配置按钮（Database图标）
    - 整个API配置设置窗口（包含KegeAI、Volcano、MiniMax、Pollo四个引擎配置）
  - **影响范围**:
    - `Product-Spec.md` (line 62-67): 删除API配置按钮描述
    - `Product-Spec.md` (line 503-567): 删除API配置界面布局完整章节
  - **API密钥配置方式变更**:
    - 修改前: 用户在UI中通过弹窗配置API密钥
    - 修改后: API密钥写死在代码中（constants.tsx或.env文件），用户完全不可修改
  - **效果**:
    - ✅ 简化用户操作，移除不必要的配置步骤
    - ✅ 减少UI复杂度
    - ✅ API密钥统一管理在代码层面

### 配置文件变更
- `Product-Spec.md`: 删除API配置相关章节，简化顶部导航栏描述

---


---

## [v3.0.7] - 2026-01-09
### 优化
- **分镜节点提示词生成逻辑更新**:
  - **背景描述**:
    - 分镜节点现已实现两个独立的提示词输入源
    - 参数区"补充说明"文本框（`userNote`字段）：用于快速填写简短的分镜要求
    - "编辑提示词"弹窗（`prompt`字段）：用于输入详细的场景描述和完整提示词
  - **提示词拼接规则**:
    - 最终提示词 = 固定模板 + 用户补充说明(`userNote`) + 编辑提示词内容(`prompt`)
    - 固定模板："Based on the reference image, generate a professional storyboard grid. All panels must maintain consistent character appearance, clothing, and environment with the reference image. 16:9 aspect ratio for all panels. No text, no subtitles, no captions in the image. consistent character design, visual continuity across all panels, highly detailed, professional storyboard, 8K resolution."
  - **用户交互**:
    - 用户可以在参数区文本框快速填写简短说明（如"俯视角度、全景镜头"）
    - 也可以点击"编辑提示词"按钮打开弹窗，输入详细的场景描述
    - 两个输入源的内容都会被拼接到最终提示词中
  - **影响范围**:
    - 文件:`Product-Spec.md` (lines 189-199, 1525-1556, 1753-1775)
  - **效果**:
    - ✅ 提供更灵活的提示词输入方式
    - ✅ 支持简短说明和详细描述的组合使用
    - ✅ 最终提示词更丰富，生成效果更精准


---

## [v3.0.6] - 2026-01-08 晚
### 修复
- **分镜展开面板交互逻辑修复**:
  - **问题描述**:
    - 左键点击展开面板中的格子打开递归编辑窗口,应该是放大预览图片
    - 缺少右键触发递归展开的交互方式
    - 递归展开编辑窗口点击生成后等待AI完成才关闭,用户体验差
  - **解决方案**:
    - **左键预览,右键展开**:
      - 左键点击格子 → 放大显示完整宫格图(全屏预览)
      - 右键点击格子 → 打开递归展开编辑窗口
      - 悬停提示:"左键放大 / 右键展开"
    - **编辑窗口立即关闭**:
      - 点击"生成展开面板"按钮后,编辑窗口立即关闭
      - AI生成任务在后台继续执行,不阻塞用户操作
      - 用户可继续其他操作,无需等待
  - **影响范围**:
    - 文件:`components/StoryboardExpandPanel.tsx` (lines 159-169)
    - 文件:`components/Workspace.tsx` (lines 282-283)
  - **效果**:
    - ✅ 交互逻辑更符合用户直觉
    - ✅ 编辑窗口立即响应,提升用户体验
    - ✅ 后台生成不影响前端操作流畅度

- **展开面板连接功能实现**:
  - **问题描述**:
    - 展开面板无法像普通节点一样连接到其他节点
    - 用户需要手动裁切展开面板中的图片才能传递到下游节点
    - 缺少视觉连接线,无法清晰展示数据流向
  - **解决方案**:
    - **添加输入/输出连接点**:
      - 左侧蓝色输入点:接收上游数据(保留扩展性)
      - 右侧绿色输出点:可拖拽连接到编辑节点、视频节点等
    - **连接线可视化**:
      - 橙色虚线连接展开面板与目标节点
      - 连接状态持久化存储(expandPanelConnections)
      - 删除展开面板时自动清理连接关系
    - **数据传递优化**:
      - 连接到IMAGE_EDIT节点:传递完整宫格图到`node.content.image`
      - 连接到VIDEO节点:创建或更新素材管理弹窗,添加宫格图
      - 连接到其他节点:传递完整宫格图
  - **影响范围**:
    - 文件:`components/StoryboardExpandPanel.tsx` (lines 213-236):添加连接点UI
    - 文件:`components/Workspace.tsx` (lines 114-118, 890-1034, 1594-1629):连接逻辑和连接线绘制
  - **效果**:
    - ✅ 展开面板支持完整的节点连接功能
    - ✅ 橙色虚线清晰展示数据流向
    - ✅ 直接传递完整宫格图,无需手动裁切

- **连接线显示修复**:
  - **问题描述**:
    - 控制台显示连接成功,但画布上看不到橙色连接线
    - 坐标计算错误:展开面板使用屏幕绝对坐标,但SVG在transform容器内需要画布坐标
  - **解决方案**:
    - **坐标系统转换**:
      - 展开面板位置:`position: absolute, left: Xpx, top: Ypx` (屏幕坐标)
      - SVG连接线:`transform: translate(panX, panY) scale(scaleVal)` (画布坐标)
      - 转换公式:`canvasX = (screenX - pan.x) / scale`
    - **修复代码**:
      ```typescript
      const panelCanvasX = (expandPanel.position.x - pan.x) / scale;
      const panelCanvasY = (expandPanel.position.y - pan.y) / scale;
      const panelX = panelCanvasX + expandPanel.size.width / scale + 5000;
      const panelY = panelCanvasY + (expandPanel.size.height / scale / 2) + 5000;
      ```
  - **影响范围**:
    - 文件:`components/Workspace.tsx` (lines 1601-1612)
  - **效果**:
    - ✅ 橙色虚线正确显示在展开面板和目标节点之间
    - ✅ 连接线位置随画布缩放和平移动态调整

- **IMAGE_EDIT节点图片显示修复**:
  - **问题描述**:
    - 从展开面板连接到IMAGE_EDIT节点后,图片不显示
    - 显示逻辑只检查`sourceImages`数组和上游节点,未检查节点自己的`image`字段
  - **解决方案**:
    - **优先级调整**:
      1. 优先检查`node.content.image` (展开面板连接传递的图片)
      2. 次优检查`node.content.sourceImages`数组 (备用格式)
      3. 最后检查上游节点`inputIds`的图片
    - **显示来源提示**:
      - 显示"📷 图片来源: 展开面板连接"
      - 控制台日志:`📷 IMAGE_EDIT显示节点自己的图片`
  - **影响范围**:
    - 文件:`components/NodeCard.tsx` (lines 2260-2287)
  - **效果**:
    - ✅ IMAGE_EDIT节点正确显示来自展开面板的完整宫格图
    - ✅ 用户可直接在宫格图上勾选格子进行编辑

- **数据传递策略修正**:
  - **问题描述**:
    - 展开面板连接到编辑节点时,系统自动裁切所有格子为单张图片
    - 用户反馈:"不需要这样,我只需要把一整张传输给图片编辑节点"
    - 控制台显示:`✂️ 图片切割成功 × 4次`,浪费计算资源
  - **解决方案**:
    - **移除图片裁切逻辑**:
      - 删除`cropGridCell`循环调用
      - 删除`for (let i = 1; i <= totalCells; i++)` 切割逻辑
      - 直接传递`expandPanel.imageUrl`完整宫格图
    - **简化数据流**:
      - IMAGE_EDIT节点:传递`image: fullGridImage`
      - VIDEO节点:传递`materials: [{ url: fullGridImage }]`
      - 其他节点:传递`image: fullGridImage`
  - **影响范围**:
    - 文件:`components/Workspace.tsx` (lines 960-1029)
  - **效果**:
    - ✅ 不再执行4次或9次图片裁切操作
    - ✅ 控制台日志简化为:`✅ 从展开面板传递完整宫格图到节点`
    - ✅ 数据传递更直接,性能更优

### 技术实现
- **连接点UI设计**:
  - 左侧输入点:蓝色圆形(w-3 h-3),悬停放大(hover:scale-150),2px蓝色边框
  - 右侧输出点:绿色圆形(w-3 h-3),悬停放大(hover:scale-150),2px绿色边框
  - 连接点定位:绝对定位,left-0/right-0,top-1/2,-translate-y-1/2
  - 鼠标事件:onMouseDown触发连线,onMouseUp接收连线

- **连接状态管理**:
  ```typescript
  const [expandPanelConnections, setExpandPanelConnections] = useState<Array<{
    expandPanelId: string;
    targetNodeId: string;
  }>>([]);
  ```

- **异步连接处理**:
  - `endConnection`改为async函数,支持异步图片处理
  - 检测连接源:`sourceId.startsWith('expand-panel-')`
  - 记录连接关系用于绘制连接线
  - 根据目标节点类型执行不同的数据传递逻辑

- **坐标转换工具**:
  - 屏幕坐标 → 画布坐标:`(screenX - pan.x) / scale`
  - 画布坐标 → SVG坐标:画布坐标 + 5000 (SVG偏移量)

### 配置文件变更
- `components/StoryboardExpandPanel.tsx`:
  - lines 159-169:修改onClick为预览,onContextMenu为递归展开
  - lines 213-236:添加左侧输入点和右侧输出点UI
- `components/Workspace.tsx`:
  - lines 114-118:新增expandPanelConnections状态
  - lines 282-283:编辑窗口立即关闭(setRecursiveExpandState(null))
  - lines 960-1029:移除图片裁切,直接传递完整宫格图
  - lines 1601-1629:修复连接线坐标转换逻辑
- `components/NodeCard.tsx`:
  - lines 2260-2287:IMAGE_EDIT优先检查node.content.image字段

### 用户体验提升
- 交互直觉性:左键预览符合常规操作习惯,右键展开符合高级功能触发方式
- 即时反馈:编辑窗口立即关闭,减少等待焦虑
- 数据流可视化:橙色连接线清晰展示展开面板到下游节点的数据流向
- 操作简化:无需手动裁切,直接连线传递完整宫格图

---


---

## [v3.0.5] - 2026-01-08
### 新增
- **分镜节点展开模式功能** - 解决关键帧需要再次细化展开的痛点:
  - **业务场景**:
    - 原痛点: 生成9宫格分镜后,关键帧需要再次生成4/9宫格时,需要经过"裁剪→超分→分镜"三个节点的繁琐流程
    - 新方案: 直接点击9宫格中任意一格即可展开,一键生成新的4宫格或9宫格,大幅简化操作流程

  - **触发方式** (Product-Spec.md lines 195-202):
    - 点击分镜节点9宫格中的任意一格
    - 自动弹出"编辑提示词"窗口(复用现有组件)
    - 窗口顶部新增"宫格数量"下拉框(4宫格/9宫格可选)
    - 提示词输入框预填原分镜节点的提示词(用户可修改)
    - 编辑完成后点击"生成"按钮
    - 弹出独立的分镜展开面板,显示新生成的宫格图

  - **分镜展开面板规格** (Product-Spec.md lines 203-220):
    - **形态设计**: 类似素材管理弹窗,可拖拽移动、可调整大小(右下角缩放手柄)、可右键删除
    - **视觉连接**: 展开面板与被点击的源格子之间用紫色虚线连接,表明展开来源关系
    - **生命周期**: 一直存在直到用户右键删除,不会自动消失
    - **面板内容**:
      - 标题栏: "分镜展开 - 第X格"(X为被点击的格子编号)
      - 新生成的4宫格或9宫格图片
      - 每一格同样支持点击展开(支持多级递归展开)
    - **UI实现细节**:
      - 标题栏: 高度40px,深色半透明背景(bg-gray-800/80),紫色标题"分镜展开 - 第X格"(text-purple-400,14px,粗体),可拖拽(cursor-move)
      - 宫格图显示区: 内边距12px,支持滚动(overflow-auto),保持16:9宽高比,圆角8px
      - 缩放手柄: 右下角16×16px,西北-东南双向箭头光标,最小尺寸限制宽度≥400px,高度≥300px
      - 整体容器: absolute定位,紫色边框(border-2 border-purple-500/50),深灰色背景(bg-gray-900),圆角12px,阴影shadow-2xl,z-index: 50
      - 连接线: 从面板指向源格子,紫色细线(stroke-purple-400),虚线样式(stroke-dasharray)
    - **多级展开逻辑**:
      - 第1级: 原9宫格 → 点击第5格 → 展开面板A(显示第5格的4/9宫格)
      - 第2级: 展开面板A的宫格 → 点击第3格 → 展开面板B(显示第3格的4/9宫格)
      - 第N级: 理论上支持无限层级展开,每个展开面板独立存在,可同时查看多个层级

### 影响范围
- **用户体验优化**: 将原本需要3个节点(裁剪→超分→分镜)的操作流程简化为1次点击交互
- **工作流效率**: 关键帧细化展开时间从约30秒降低到约5秒(估算)
- **视觉可追溯性**: 通过紫色连接线清晰展示展开层级关系,方便理解分镜演化路径
- **灵活性提升**: 支持无限层级递归展开,适应复杂分镜设计需求

### 技术细节
- **UI模式复用**: 展开面板的交互模式完全复用素材管理弹窗(MaterialPanel)的实现模式
  - 拖拽移动: 标题栏cursor-move
  - 尺寸调整: 右下角缩放手柄
  - 删除操作: 右键菜单
  - z-index层级管理: 50(与素材弹窗一致)
- **视觉区分**: 使用紫色主题色(purple-400/500)区别于素材弹窗的翠绿色(emerald-400/500)
- **数据结构**: 每个展开面板独立存储:
  - 源格子索引(sourceGridIndex)
  - 生成的宫格数量(gridCount: 4 | 9)
  - 新生成的图片URL
  - 父级面板引用(parentPanelId)
- **性能考虑**:
  - 使用useRef保存scale和回调,避免闭包问题
  - 滚轮事件阻止冒泡(stopPropagation),避免触发画布缩放
  - 连接线SVG采用虚线样式(stroke-dasharray),降低渲染复杂度

### 配置文件变更
- `Product-Spec.md` (lines 189-220): 分镜节点章节新增"**展开模式**(v3.0.5新增)"完整规格说明,共32行详细技术规格

### 设计决策记录
- **为什么选择独立面板而非嵌入节点?**
  - 避免节点尺寸无限增大导致画布拥挤
  - 独立面板可自由移动和关闭,提供更灵活的空间管理
  - 面板可叠加显示,方便对比不同层级的展开结果
- **为什么支持无限层级展开?**
  - 分镜设计是迭代优化过程,无法预测需要几层展开
  - 无限层级给予用户完全自主权,不做人为限制
  - 技术实现上递归逻辑清晰,无性能瓶颈
- **为什么使用紫色而非其他颜色?**
  - 系统已用颜色: 蓝色(主色调)、翠绿色(素材弹窗)、橙色/绿色(引擎标识)
  - 紫色在色谱中独特且未被占用,视觉识别度高
  - 紫色传达"高级功能"的心理暗示,符合展开模式的定位

---


---

## [v3.0.4] - 2026-01-08
### 新增
- **Product Spec UI布局章节补充** - 根据已实现的系统代码逆向补充缺失的UI布局文档:
  - **顶部导航栏布局** (lines 39-86):
    - 问题描述: Product Spec 中只有简单的"顶部节点库"描述,但实际代码中已实现完整的导航栏系统
    - 补充内容:
      - 整体结构: 固定高度64px,深色背景,z-index: 50
      - 左侧区域: Logo图标(40×40px蓝色容器) + 品牌名称(渐变文字 + 副标题)
      - 中间区域: 点数显示容器(剩余点数 + 充值按钮 + 个人中心按钮)
      - 右侧区域: API配置按钮 + 后台管理按钮 + 用户菜单(下拉)
    - 技术细节: 详细说明每个元素的尺寸、颜色、字体、边框、悬停效果、Tooltip提示

  - **素材管理弹窗UI实现细节** (lines 258-296):
    - 问题描述: 素材管理弹窗功能描述完整,但UI实现细节缺失
    - 补充内容:
      - 标题栏: 高度40px,翠绿色标题"素材管理",右侧选中计数"X/Y 已选定"
      - 素材网格容器: 2列布局,间距8px,支持滚动,滚轮事件阻止冒泡
      - 素材缩略图卡片: 16:9宽高比,选中状态翠绿色2px粗边框,拖拽中半透明,悬停高亮
      - 选中标记: 右上角翠绿色圆形背景,Check图标(12px,白色)
      - 序号标记: 左下角黑色半透明背景,白色文字"#1"(10px)
      - 拖拽排序: onDragStart/onDragOver/onDrop事件,阻止事件冒泡
      - 缩放手柄: 右下角16×16px,西北-东南双向箭头光标,最小尺寸限制300×200px
      - 整体容器样式: absolute定位,深灰色背景,翠绿色边框,圆角12px,阴影2xl,z-index: 50
      - 性能优化: 使用useRef保存scale和回调,避免闭包问题

  - **API配置界面布局** (lines 446-509):
    - 问题描述: 只有简单的"API配置按钮"描述,但实际已实现完整的配置窗口
    - 补充内容:
      - 触发方式: 点击顶部导航栏的Database图标按钮
      - 窗口整体: 宽度800px,最大高度80vh,深色背景,灰色边框,圆角16px,z-index: 9999
      - 标题栏: 蓝色图标容器 + "API配置"标题 + 副标题 + 关闭按钮
      - AI引擎配置卡片(4个): KegeAI(蓝色)/Volcano(橙色)/MiniMax(绿色)/Pollo(紫色)
      - 每个卡片包含: 卡片头(彩色圆点 + 标题) + Base URL输入框 + API Key输入框(密码类型)
      - 底部按钮区: 保存配置按钮(蓝色) + 取消按钮(深灰)
      - 警告提示框: 黄色半透明背景,"⚠️ 配置仅在当前会话生效"

  - **性能监控面板布局** (lines 511-669):
    - 问题描述: 性能监控系统已实现,但Product Spec只提到文件名,无UI细节
    - 补充内容:
      - **统计面板(PerformanceStatsPanel)**:
        - 整体布局: 深色背景,圆角16px,每5秒自动刷新
        - 标题栏: "性能统计"标题 + 时间范围过滤器(最近1小时/6小时/24小时/7天/30天) + 刷新按钮 + 关闭按钮
        - 统计卡片网格(4个核心指标): 总任务数/成功率/平均等待时间/最近任务
        - 引擎分布表格: 引擎名称 | 任务数 | 成功数 | 失败数 | 成功率,带颜色标记
        - 类型分布表格: 类型 | 任务数 | 成功数 | 失败数 | 成功率,带对应图标
        - 最近任务列表: 时间 | 类型 | 引擎 | 状态 | 耗时,最大高度300px滚动
      - **告警面板(AlertPanel)**:
        - 整体布局: 边框颜色根据告警级别(无告警绿色/警告黄色/严重红色)
        - 标题栏: AlertTriangle图标 + "性能告警"标题 + 告警状态徽章
        - 告警规则列表(3个默认规则): 成功率低于80%(严重)/等待时间超过300秒(警告)/错误率高于20%(严重)
        - 告警详情: 触发原因 + 当前值vs阈值 + 建议操作
      - **任务队列面板(TaskQueuePanel)**:
        - 整体布局: 深色背景,每2秒自动刷新
        - 标题栏: List图标 + "任务队列管理"标题 + 并发控制 + 刷新按钮 + 清空队列按钮
        - 并发控制器: 下拉选择1-5个,默认3个
        - 统计卡片网格(6个指标): 总任务/队列中/运行中/已完成/已失败/已取消
        - 运行中任务列表: 类型 | 引擎 | 优先级 | 已运行时间,最多3行
        - 队列中任务列表: 类型 | 引擎 | 优先级 | 创建时间 | 操作(取消按钮)
        - 最近任务列表: 类型 | 引擎 | 状态 | 耗时 | 错误信息,最多100条

  - **进度反馈系统UI** (lines 670-709):
    - 问题描述: types.ts中已定义progressInfo数据结构,但Product Spec缺少ProgressIndicator组件UI描述
    - 补充内容:
      - ProgressIndicator组件(节点加载状态时显示):
        - 整体布局: flex纵向排列,居中对齐,间距12px
        - 位置: 替换原有的简单loading动画,显示在节点画面预览区
        - 加载动画: Loader2图标,旋转动画,20px,蓝色
        - 阶段描述文本: 14px,灰色,包含3行(阶段描述 + 已等待时间 + 预计剩余时间)
        - 进度条: 外层灰色背景,内层蓝色进度条,高度8px,圆角,过渡动画,宽度0-100%
        - 阶段类型映射: submitting/queued/processing/finalizing → 中文描述
        - 自动更新机制: useEffect监听isProcessing和startTime,每1000ms更新elapsedTime
        - 应用位置: BLEND/DIRECTOR/STORYBOARD/SUPER_RES/VIDEO节点

### 影响范围
- Product Spec文档完整性: 从部分描述 → 全面覆盖已实现的UI细节
- 开发参考价值: 补充的章节提供精确的尺寸、颜色、交互逻辑、性能优化要点
- 文档与代码一致性: 逆向工程确保文档准确反映当前系统实现

### 技术细节
- 所有补充章节基于实际代码实现逆向生成
- 关键代码参考:
  - App.tsx (lines 100-349): 导航栏和API配置窗口
  - MaterialPanel.tsx: 素材管理弹窗完整实现
  - PerformanceStatsPanel.tsx/AlertPanel.tsx/TaskQueuePanel.tsx: 性能监控三大面板
  - types.ts: progressInfo数据结构定义
- 样式规范:
  - Tailwind CSS类名详细标注
  - 颜色方案: 深色主题(#1a1a1a, #0a0a0a, bg-gray-900)
  - 强调色: 蓝色(blue-400/500/600),翠绿色(emerald-400/500),橙色/绿色/紫色(引擎标识)
  - z-index层级: 50(导航栏) → 60(下拉菜单) → 9999(模态窗口)
  - 交互反馈: 悬停变色,点击状态,过渡动画(duration-300ms)

### 配置文件变更
- `Product-Spec.md`: 新增5个UI布局章节,共约300行详细规格说明

---


---

## [v3.0.3] - 2026-01-07
### 删除
- 移除炫彩提示词功能:
  - **变更原因**: 功能定位不清晰，使用频率低，增加系统复杂度
  - **删除内容**:
    - 功能需求章节：删除"炫彩提示词生成"功能描述
    - UI布局 - 顶部节点库：从节点列表移除"炫彩提示词"
    - UI布局 - 卡片式节点设计：删除"炫彩提示词节点"完整样式规范
    - 用户使用流程：删除"炫彩提示词辅助生成流程"整个章节
    - 节点类型与输入输出表格：删除炫彩提示词行
    - AI系统提示词：删除"炫彩提示词生成"完整功能定义（包含模板库规则、6段式结构、5种子模板）
  - **影响范围**: 不影响其他节点功能，炫彩提示词是独立辅助工具，无数据流依赖
  - **替代方案**: 用户直接在各节点的"编辑提示词"弹窗中编辑提示词

### 配置文件变更
- `Product-Spec.md`:
  - 功能需求 (line 10): 删除炫彩提示词功能描述
  - UI布局 - 顶部节点库 (line 35): 从节点类型列表移除"炫彩提示词"
  - UI布局 - 卡片式节点设计 (lines 121-130): 删除炫彩提示词节点样式描述
  - 用户使用流程 (lines 454-491): 删除"炫彩提示词辅助生成流程"章节
  - 节点类型与输入输出表格 (line 540): 删除炫彩提示词表格行
  - AI系统提示词 - [AI 功能] (lines 922-1006): 删除"炫彩提示词生成"完整定义

---


---

## [v3.0.2] - 2026-01-07 15:09
### 新增
- **30人团队优化 - 第一阶段部署**：
  - **数据库连接池优化**（backend/src/database/pool.ts）：
    - 问题描述：当前max=20连接数无法支持30人并发使用
    - 解决方案：
      - max: 20 → 50（最大连接数提升150%）
      - min: 0 → 10（保持10个常驻连接）
      - connectionTimeoutMillis: 2000 → 5000（连接超时从2秒增加到5秒）
      - 新增 statement_timeout: 60000（SQL查询超时60秒）
      - 新增 query_timeout: 60000（查询超时60秒）
    - 部署时间：2026-01-07 15:05
    - 状态：✅ 已编译、已部署、Backend服务已重启

  - **Nginx限流配置**（30人团队流量管理）：
    - 问题描述：30人同时请求可能导致后端崩溃，需要速率限制和并发控制
    - 解决方案：
      - **http块限流区域定义**（/www/server/nginx/conf/nginx.conf）：
        - `limit_req_zone api` - API通用接口：30r/m（每分钟30个请求）
        - `limit_req_zone video_api` - 视频生成API：5r/m（视频生成更耗资源，严格限制）
        - `limit_req_zone image_api` - 图片生成API：15r/m（图片生成相对快，中等限制）
        - 注：`limit_conn_zone perip` 已存在，复用现有定义

      - **站点配置限流规则**（/www/server/panel/vhost/nginx/juxian12345.cn.conf）：
        - `/api/` - 后端API：20并发，30r/m，burst=10
        - `/api/upload/` - 上传服务：10并发
        - `/api/download/` - 下载服务：10并发
        - `/api/proxy/(kegeai|minimax|pollo|volcano)/video` - 视频API：5并发，5r/m，burst=2
        - `/api/proxy/(kegeai|volcano)/image` - 图片API：10并发，15r/m，burst=5
        - `/api/proxy/(kegeai|volcano)/text` - 文本API：10并发
        - `/api/tokens/` - 令牌池统计：5并发

      - **限流策略依据**（30人团队）：
        - 估算：30人 × 每人每小时10-20次请求 = 300-600次/小时
        - 平均每分钟5-10次请求
        - API通用：30r/m满足高峰需求
        - 视频生成：5r/m严格限制（生成耗时长）
        - 图片生成：15r/m中等限制（相对快）
        - 突发处理：burst=2~10允许短时间突发流量
        - nodelay：立即处理，不影响用户体验

      - **超限响应**：
        - HTTP 429 Too Many Requests
        - limit_req_status 429 / limit_conn_status 429

    - 部署时间：2026-01-07 15:09
    - 状态：✅ 配置已添加、Nginx已重启、限流已生效

  - **辅助工具**：
    - 新增 `server/nginx-rate-limit.conf`：完整的Nginx限流配置模板和部署指南
    - 新增 `server/add_rate_limits.py`：自动化限流规则添加脚本

  - **令牌池扩容**（server/tokenConfig.cjs）：
    - 问题描述：19个API令牌无法满足30人团队高并发需求，容易触发速率限制
    - 解决方案：
      - **KegeAI**: 10个 → 30个（+200%，扩容20个）
      - **Volcano**: 6个 → 20个（+233%，扩容14个）
      - **MiniMax**: 3个 → 9个（+200%，扩容6个）
      - **总计**: 19个 → 59个（+210%，扩容40个）
    - 部署时间：2026-01-07 15:35
    - 状态：✅ 已上传、upload-server已重启、令牌池验证通过
    - 估算依据：30人 × 每人每小时10-20次请求 = 300-600次/小时，需要3倍令牌冗余应对高峰

### 技术实现
- **数据库连接池**：
  - 使用PostgreSQL Pool连接池
  - 支持30+人并发连接
  - 自动连接超时和释放机制
  - 新增SQL查询超时保护

- **Nginx限流机制**：
  - `limit_conn_zone`：限制每个IP的并发连接数
  - `limit_req_zone`：限制每个IP的请求速率（令牌桶算法）
  - `burst`：允许突发流量，平滑处理高峰
  - `nodelay`：立即处理请求，不排队

### 影响范围
- 数据库性能：支持50个并发连接（150%提升）
- 网络流量控制：防止单用户/IP占用过多资源
- 系统稳定性：避免后端过载崩溃
- 用户体验：限流时返回429错误，前端可友好提示

### 效果
- ✅ 数据库连接池容量提升150%
- ✅ 7个location块完整限流覆盖
- ✅ Nginx配置测试通过
- ✅ Nginx已重启，限流规则已生效
- ✅ API健康检查正常

### 配置文件变更
- `backend/src/database/pool.ts`：数据库连接池配置优化
- `/www/server/nginx/conf/nginx.conf`：新增3个limit_req_zone定义
- `/www/server/panel/vhost/nginx/juxian12345.cn.conf`：7个location块添加限流规则
- `server/nginx-rate-limit.conf`：限流配置模板和文档（新增）
- `server/add_rate_limits.py`：自动化部署脚本（新增）

### 30人团队优化进度更新
| 优化项 | 状态 | 完成时间 |
|--------|------|---------|
| 硬件升级（CPU/内存/硬盘） | ✅ | 2026-01-05 |
| PM2集群模式 | ✅ | 2026-01-05 |
| 性能监控系统 | ✅ | 2026-01-07 |
| **数据库连接池优化** | ✅ | **2026-01-07 15:05** |
| **Nginx限流配置** | ✅ | **2026-01-07 15:09** |
| **令牌池扩容** | ✅ | **2026-01-07 15:35** |
| 用户配额限制系统 | ❌ | 待实施 |
| 请求队列管理 | ❌ | 待实施 |

**总进度**: 6/8 (75%) ✅

---


---

## [v3.0.1] - 2026-01-07
### 修复
- 性能监控集成缺失问题修复:
  - **问题描述**:
    - 系统检查发现5个关键性能监控集成缺失
    - polloEngine.ts 未集成性能监控系统
    - upload-server.cjs 后端代理缺少响应时间追踪
  - **解决方案**:
    - **polloEngine.ts 完整集成** (lines 8-177):
      - 添加 safeLog, safeError, performanceMonitor 导入
      - generateVideo 方法添加全部7个监控检查点:
        1. startTask - 任务开始 (line 37)
        2. recordSubmitAttempt - 提交尝试 (line 52, 重试循环中)
        3. recordSubmitSuccess - 提交成功 (line 90)
        4. failTask - 提交失败 (lines 104, 112, 154)
        5. recordPoll - 轮询查询 (line 128)
        6. completeTask - 任务完成 (lines 142, 148)
        7. timeoutTask - 任务超时 (line 170)
      - 替换所有 console.log/console.error 为 safeLog/safeError
    - **upload-server.cjs 响应时间追踪** (7个代理端点):
      - KegeAI 图片代理 (lines 751, 860-861): 添加 startTime 和 responseTime 计算
      - Volcano 图片代理 (lines 897, 989-990): 添加 startTime 和 responseTime 计算
      - KegeAI 视频创建 (lines 1027, 1119-1120): 添加 startTime 和 responseTime 计算
      - KegeAI 视频查询 (lines 1176, 1222-1223): 添加 startTime 和 responseTime 计算
      - KegeAI 文本代理 (lines 1323, 1403-1404): 添加 startTime 和 responseTime 计算
      - Volcano 文本代理 (lines 1450, 1530-1531): 添加 startTime 和 responseTime 计算
      - Volcano 视频代理 (lines 434, 637, 640): 已有响应时间追踪 ✅
  - **技术实现**:
    - 前端引擎 (polloEngine.ts):
      - 使用 performanceMonitor 追踪任务生命周期
      - 数据存储在 localStorage (最多1000条记录)
      - 支持实时统计面板和告警系统
    - 后端代理 (upload-server.cjs):
      - 使用 tokenPoolManager 记录响应时间
      - 响应时间用于健康评分算法 (0-30分扣除)
      - 支持智能令牌调度和速率限制检测
  - **影响范围**:
    - 4个AI引擎完全集成性能监控: KegeAI, MiniMax, Pollo, Volcano
    - 7个后端代理端点完整追踪响应时间
    - 健康评分系统数据完整性提升
  - **效果**:
    - ✅ 前端性能监控系统数据完整
    - ✅ 后端令牌池健康评分准确
    - ✅ 监控可观测性达到100%覆盖

### 配置文件变更
- `services/engines/polloEngine.ts`: 完整集成性能监控 (添加7个检查点 + safeLog/safeError)
- `server/upload-server.cjs`: 为7个代理端点添加响应时间追踪

---


---

## 版本说明

- **v3.3.0**：新增AI分镜对话窗口，支持剧本输入和提示词生成
- **v3.2.0**：优化批量并发生成，支持按节点分组和失败重试
- **v3.1.0**：新增分镜展开面板和递归展开功能
- **v3.0.0**：建立基础节点化工作流，支持10种节点类型

---

## 使用示例

### v3.3.0 AI分镜对话窗口

**场景：快速生成短剧分镜提示词**

1. **准备剧本**
   ```
   一个年轻的程序员在深夜加班，突然发现代码中出现了一个神秘的bug。
   他追踪bug的过程中，意外发现这个bug背后隐藏着一个惊天秘密...
   （建议至少200字以上的完整剧本）
   ```

2. **打开AI分镜对话窗口**
   - 点击画布左侧的展开按钮
   - 或直接在左侧看到展开的对话窗口

3. **输入基本信息**
   - 剧本内容：粘贴完整剧本
   - 视觉风格：选择"国漫"
   - 目标媒介：选择"短剧"
   - 画幅比例：选择"16:9横屏"

4. **点击"读取并生成"**
   - 等待3-5分钟
   - 观察三个步骤的进度：
     - ✓ 节拍拆解（10个节拍 → 9个锚点）
     - ✓ 九宫格提示词（9个场景）
     - ✓ 四宫格提示词（36个场景）

5. **查看和导出结果**
   - 切换标签页查看九宫格/四宫格提示词
   - 点击"复制全部"复制到剪贴板
   - 点击"导出"保存为Markdown文件

6. **使用提示词**
   - 将提示词复制到AI图像生成工具（Midjourney、Stable Diffusion等）
   - 按照九宫格顺序生成关键帧
   - 按照四宫格顺序生成细化场景

### v3.2.0 批量并发生成

**场景：批量生成分镜图**

1. **创建分镜节点**
   - 从工具栏拖拽"分镜"节点到画布
   - 连接上游节点（溶图节点或导演节点）

2. **配置生成参数**
   - 选择AI引擎（KegeAI或Gemini）
   - 输入提示词
   - 设置宫格数量（4或9）

3. **批量生成**
   - 点击"批量生成"按钮
   - 观察小角标显示：运行中3个、排队6个
   - 等待所有格子生成完成

4. **处理失败格子**
   - 失败格子显示红色标记
   - 右键点击失败格子
   - 选择"重试"重新生成

### v3.1.0 递归展开

**场景：细化某个关键场景**

1. **右键点击九宫格格子**
   - 在分镜节点的九宫格中找到需要细化的格子
   - 右键点击该格子
   - 选择"展开为四宫格"

2. **查看展开面板**
   - 展开面板自动出现在节点右侧
   - 紫色虚线连接源格子和展开面板
   - 展开面板显示四宫格细化内容

3. **继续递归展开**
   - 右键点击展开面板的某个格子
   - 在弹出窗口中编辑提示词
   - 选择宫格数量（4或9）
   - 点击"生成展开面板"

4. **连接到其他节点**
   - 从展开面板右侧拖拽连线
   - 连接到视频节点或编辑节点
   - 橙色实线表示连接成功

---

## 环境配置

### 必需的环境变量

**v3.3.0 AI分镜对话窗口**
```env
VITE_GEMINI_API_KEY=your_gemini_api_key_here
```
- 用途：调用Gemini 2.0 Flash Exp模型生成分镜提示词
- 获取方式：访问 https://aistudio.google.com/app/apikey

**v3.0.0 基础AI引擎**
```env
# KegeAI
VITE_KEGE_API_KEY=your_kege_api_key_here

# Gemini（图像生成）
VITE_GEMINI_API_KEY=your_gemini_api_key_here

# MiniMax
VITE_MINIMAX_API_KEY=your_minimax_api_key_here
VITE_MINIMAX_GROUP_ID=your_group_id_here

# Pollo
VITE_POLLO_API_KEY=your_pollo_api_key_here

# Volcano
VITE_VOLCANO_ACCESS_KEY=your_access_key_here
VITE_VOLCANO_SECRET_KEY=your_secret_key_here

# 阿里云OSS
VITE_OSS_REGION=your_region_here
VITE_OSS_ACCESS_KEY_ID=your_access_key_id_here
VITE_OSS_ACCESS_KEY_SECRET=your_access_key_secret_here
VITE_OSS_BUCKET=your_bucket_name_here
```

### 后端服务

**Volcano代理服务器**（v3.0.0+）
- 端口：3002
- 用途：解决Volcano API的CORS跨域问题
- 启动命令：`node server/upload-server.cjs`
- 自动检测：前端会自动检测环境并切换代理地址

---

## 已知问题和限制

### v3.3.0

**AI分镜对话窗口**
1. **生成时间较长**
   - 完整生成（节拍拆解 + 9宫格 + 36格）需要3-5分钟
   - 原因：需要调用11次Gemini API（1次节拍 + 1次9宫格 + 9次4宫格）

2. **点数系统未集成**
   - 当前版本不扣除点数
   - 计划在v3.4.0中集成

3. **提示词质量依赖剧本质量**
   - 剧本过于简短可能导致生成质量下降
   - 建议提供至少200字以上的剧本内容

### v3.2.0

**批量并发生成**
1. **并发限制**
   - 每个节点最多3个并发任务
   - 避免API限流和内存溢出

2. **失败重试**
   - 失败提示词保存在localStorage
   - 浏览器清除缓存会丢失失败记录

### v3.0.0

**基础工作流**
1. **图片格式限制**
   - 仅支持Base64和HTTP(S) URL格式
   - 不支持本地文件路径

2. **视频生成时间**
   - 图生视频通常需要1-3分钟
   - 依赖第三方API响应速度

---

## 下一步计划

### v3.4.0（计划中）
1. **点数扣除集成**：将AI分镜生成接入点数系统
2. **提示词质量优化**：根据用户反馈优化生成质量
3. **批量导出功能**：支持一键导出所有提示词

### v3.5.0（计划中）
1. **提示词编辑功能**：支持手动编辑生成的提示词
2. **自定义模板**：支持保存和复用提示词模板
3. **多语言支持**：支持英文提示词生成

### 长期规划
1. **生成历史记录**：保存生成历史，支持快速复用
2. **协作功能**：支持多人协作编辑分镜
3. **云端同步**：支持工作流云端保存和同步
