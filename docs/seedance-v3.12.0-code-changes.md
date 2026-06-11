# Seedance 2.0 v3.12.0 代码改造点清单

> 配套文档：
> - 需求依据：`Product-Spec.md` 阶段三章节（3.1 ~ 3.8）
> - 变更记录：`Product-Spec-CHANGELOG.md` v3.12.0 条目
> - 原始需求：`F:\AIshengchanli\.claude\错误.md`（样例锚定 `:259-284`）
>
> 本文档仅作为**实施清单**归档，由后续代码执行者按清单落地。

---

## 一、改造目标

将分镜编写阶段（阶段三）的提示词结构从「电影摄影散文化」重构为「AI 视频动作驱动结构」，落地以下 5 个决策：

| # | 决策 | 落地点 |
|---|------|--------|
| 1 | 旧数据全量覆盖 | 不加兼容标签，重新生成直接覆盖原记录 |
| 2 | 视角槽位保留不强制 | system prompt 移出 5 大核心槽位硬约束 |
| 3 | 音效升级到全局层 | 由阶段一 `global_style` 承载 |
| 4 | 全局风格由阶段一动态产出 | DirectorAnalysis 新增 `global_style` 字段 |
| 5 | 一镜一动作硬约束 | system prompt 文字约束 + 服务端正则二次过滤 |

---

## 二、文件改造矩阵

| 优先级 | 文件 | 改动量 | 类型 |
|--------|------|--------|------|
| 🔴 必改 | `backend/src/services/SeedancePromptService.ts` | 大 | 核心 |
| 🟡 衍生 | `backend/src/services/DirectorAnalysisService.ts` | 中 | 衍生需求 |
| 🟡 衍生 | `backend/src/models/storyboard-types.ts` | 小 | 类型 |
| 🟡 衍生 | `backend/src/models/DirectorAnalysisModel.ts` | 小 | 持久化 |
| 🟢 核查 | `components/StoryboardChatWindowV2.tsx` | 待定 | 前端 |
| 🟢 核查 | `components/NodeCard.tsx` | 待定 | 前端 |
| 🟢 零改 | `seedance_prompts` 表 schema | 0 | 数据库 |

---

## 三、详细改造点

### 3.1 🔴 `backend/src/services/SeedancePromptService.ts`

#### 3.1.1 `buildSeedanceSystemPrompt()` (227-450) — 整段重写

**删除（必须）**：

- L264-282：旧版"固定前缀 + 9 段结构公式"模板
- L296-336：摄影机参数 / 景别视角运镜 / 动态光影叙事法（光位光色光质 / 环境介质丁达尔）
- L367-427：三个散文化范例（生活对话 / 武打 / 紧张对峙），全部包含丁达尔、悬浮微尘、伦勃朗侧光、纸纤维等禁词
- L439-447：旧输出检查清单（强调光影描述独立丰富）

**新增（必须）**：

```
# 三层结构（强约束，不得相互渗透）

## 【第一层】全局风格（每个 segment 只写一次）
从 user prompt 提供的 globalStyle 字段直接复制，禁止重新表述。

## 【第二层】角色/场景绑定（每个 segment 只写一次）
固定格式：
【角色绑定】
@图片N = 角色名
【场景绑定】
@图片N = 场景名
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

## 【第三层】镜头层（每个 △ 只允许保留 5 大核心槽位）
1. 景别（全景/中景/近景/特写）
2. 镜头运动（焦距 + 运镜方式，如"85mm镜头，静止"）
3. 主体动作（@角色 + 一个核心动作）
4. 空间方向（向画面深处 / 远离摄影机 / 始终背对镜头）
5. 情绪动作（克制稳定 / 平静沉稳）

# 4 类禁词（绝对不得出现）
A. 灯光文学：丁达尔、可见光束、浮尘、悬浮微尘、漂浮颗粒、高光、表带高光、光束穿透空气、玻璃反射、玻璃拉丝反射、伦勃朗侧光、空气浮尘
B. 材质文学：纸纤维、纸纤维压痕、指腹纹理、玻璃拉丝、面料反光、西装面料反光、袖口干净利落
C. 影视修辞：暗流涌动、带刺感、压迫式暖调、冷峻氛围、剑拔弩张
D. 模糊空间词：向右移动、向左移动、转过去、跑开、走开

# 一镜一动作（硬约束）
单 △ 镜头主体动作中不得出现 ≥2 个并列动作动词
禁止出现连接词：且 / 同时 / 又 / 一边…一边…
```

**保留（与新版兼容）**：

- L316-323 法则一：词汇脱敏与动作几何化（与新版一致）
- L326-330 法则二：空间实体化锚定（新版核心，强化保留）

**关键样例（必须放进 system prompt）**：

完整复制 `Product-Spec.md:402-426` 的标准样例（即 `错误.md:259-284`）。

#### 3.1.2 `buildSeedanceUserPrompt()` (457-508) — 调整注入字段

**删除注入**：
- `directorNote.lighting`（光影氛围）
- `directorNote.color_tone`（色彩基调）
- 仅在镜头层禁止注入；不删除字段本身（向后兼容）

**新增注入**：
- `globalStyle: string` — 从阶段一导演分析读取
- 强化"空间方向连续性"提示（替代 v3.7.4 的"景别衔接"单一逻辑）

**保留注入**：
- `vision_description`、`camera_movement`、`character_action`
- `atmosphere`（仅取动作情绪，剥离光影氛围）
- `script_segment`（对白）
- `previousBeat`（连续性）

#### 3.1.3 `generateBeatSegmentsMock()` (151-219) — 重写

按三层结构 + 5 槽位重新拼装 Mock 文本，参考样例：

```
[第一层 globalStyle]
【角色绑定】@图片1 = ...
【场景绑定】@图片N = ...
△ [景别]，[焦距+运镜]。
@角色 [主体动作]。
[空间方向 / 情绪动作]。
[特殊音效（可选）]。
```

#### 3.1.4 🆕 新增 `validateSegmentPrompt(prompt: string): ValidationResult`

服务端二次校验，命中即打回：

```typescript
// 伪代码示意（实施者按 TS 规范实现）
const BANNED_WORDS = {
  lighting: ['丁达尔', '可见光束', '浮尘', '悬浮微尘', '漂浮颗粒', '高光',
             '表带高光', '光束穿透空气', '玻璃反射', '玻璃拉丝反射',
             '伦勃朗侧光', '空气浮尘'],
  material: ['纸纤维', '纸纤维压痕', '指腹纹理', '玻璃拉丝', '面料反光',
             '西装面料反光', '袖口干净利落'],
  rhetoric: ['暗流涌动', '带刺感', '压迫式暖调', '冷峻氛围', '剑拔弩张'],
  vagueSpace: ['向右移动', '向左移动', '转过去', '跑开', '走开'],
};

// 一镜一动作检测：连接词
const MULTI_ACTION_CONNECTORS = ['且', '同时', '又', '一边'];
```

**调用时机**：在 `parseSeedanceSegments()` 解析成功后，对每个 segment 的 prompt 跑一遍 validator；命中则：
- 选项 A：直接重试（最多 2 次）让 AI 重生成
- 选项 B：剥离禁词后保留（保守策略）
- 推荐：A 优先，A 失败降级 B

#### 3.1.5 `parseSeedanceSegments()` (514-569) — 接入校验

在 L562 `return segments` 之前调用：

```typescript
const validated = segments.map(seg => {
  const result = validateSegmentPrompt(seg.prompt);
  if (!result.valid) {
    console.warn(`[v3.12.0 校验] segment ${seg.segmentIndex} 命中禁词:`, result.hits);
    // 决定重试或剥离
  }
  return seg;
});
```

---

### 3.2 🟡 `backend/src/services/DirectorAnalysisService.ts` — 新增 global_style 产出

#### 3.2.1 在导演分析 system prompt 中新增产出指令

要求 AI 在分析剧本后产出一段「全集统一全局风格说明」，覆盖：

1. **风格定位**（如"写实真人影视剧风格。现代现实主义电影镜头语言。"）
2. **全集统一光照基调**（如"暖白自然光 + 柔和室内补光。整体色调克制压抑。"）
3. **全集统一约束**（如"所有镜头保持统一色温与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。"）
4. **全局音效氛围**（如"全集整体安静，环境音以室内空调低频与远处隐约水声为底"）

#### 3.2.2 输出 JSON 结构新增字段

```json
{
  "beats": [...],
  "global_style": "写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光 + 柔和室内补光。整体色调克制压抑。\n所有镜头保持统一色温与统一光影结构。\n无字幕，无UI，无水印。高细节，高分辨率。\n环境音以室内空调低频与远处隐约水声为底。"
}
```

#### 3.2.3 解析与存储

- 解析 AI 返回时取出 `global_style` 字段
- 写入 `director_analyses` 表（需新增列）

---

### 3.3 🟡 `backend/src/models/storyboard-types.ts` — 类型新增

```typescript
// DirectorAnalysis 接口新增
export interface DirectorAnalysis {
  // ... existing fields
  global_style?: string; // v3.12.0 新增：全集统一风格段
}
```

---

### 3.4 🟡 `backend/src/models/DirectorAnalysisModel.ts` — 持久化

- 新增数据库列：`director_analyses.global_style TEXT NULL`
- 迁移脚本：`backend/src/database/migrations/005_add_global_style_to_director_analyses.sql`

```sql
ALTER TABLE director_analyses
ADD COLUMN IF NOT EXISTS global_style TEXT NULL;

COMMENT ON COLUMN director_analyses.global_style IS
  'v3.12.0: 全集统一风格段（风格定位+光照基调+全局约束+音效氛围），供阶段三分镜编写第一层使用';
```

- 读取：`DirectorAnalysisModel.findByProjectAndEpisode()` 返回数据带上 `global_style`
- 写入：`create()` / `update()` 支持 `global_style` 入库

---

### 3.5 🟢 `components/StoryboardChatWindowV2.tsx` — 前端核查

**核查项**：
1. 是否硬编码"### 片段N：标题"展示样式 → 移除
2. 是否硬编码"丁达尔/光位/光色"示例 → 替换为新样例（错误.md:259-284）
3. 阶段三卡片的"格式说明"是否提及旧版九段结构 → 同步为三层结构

---

### 3.6 🟢 `components/NodeCard.tsx` — 前端核查

**核查项**：
1. 视频节点上若有"提示词模板"硬编码 → 同步
2. 分镜节点的展示是否依赖旧 △ 段落分隔规则 → 验证新结构展示效果

---

### 3.7 🟢 数据库 schema

- `seedance_prompts` 表：**0 改动**
- `director_analyses` 表：新增 `global_style TEXT NULL` 列（见 3.4）

---

## 四、实施顺序建议

```
Step 1：类型与数据库
  └─ storyboard-types.ts 加字段
  └─ migration 005 加列
  └─ DirectorAnalysisModel 持久化支持

Step 2：阶段一改造
  └─ DirectorAnalysisService 加 global_style 产出
  └─ Controller 返回该字段
  └─ 测试：导演分析能稳定产出 global_style

Step 3：阶段三主战场
  └─ SeedancePromptService.buildSeedanceSystemPrompt() 重写
  └─ SeedancePromptService.buildSeedanceUserPrompt() 接入 globalStyle
  └─ generateBeatSegmentsMock() 重写
  └─ validateSegmentPrompt() 新增
  └─ parseSeedanceSegments() 接入校验

Step 4：前端核查与同步
  └─ StoryboardChatWindowV2.tsx
  └─ NodeCard.tsx
  └─ 端到端测试

Step 5：旧项目验证
  └─ 旧项目重新生成阶段三，验证直接覆盖逻辑
  └─ 下游阶段四（故事分镜）消费新结构 segments，验证无破坏
```

---

## 五、验收清单（实施完成后逐项核查）

- [ ] 阶段一返回的 DirectorAnalysis 包含非空 `global_style` 字段
- [ ] 阶段三生成的每个 segment.prompt 严格分三层（全局风格 / 角色绑定 / 镜头层）
- [ ] 每个 △ 镜头只包含 5 大核心槽位（景别/镜头运动/主体动作/空间方向/情绪动作）
- [ ] 输出文本经服务端 validator 校验通过（无 4 类禁词，无并列动作连接词）
- [ ] 输出样例视觉上与 `错误.md:259-284` 一致
- [ ] 旧项目重新生成阶段三 → 直接覆盖原 `seedance_prompts` 记录
- [ ] 阶段四故事分镜消费新结构 segments，UI 展示无破坏
- [ ] 前端阶段三卡片中无残留"丁达尔/光位/光色"硬编码示例
- [ ] 数据库 `director_analyses.global_style` 列已创建，读写正常
- [ ] 验证服务端 validator：故意提交含禁词的 prompt，能正确打回

---

## 六、风险与回滚

### 风险

1. **AI 模型适应**：KegeAI gpt-5.2 是否能稳定输出新结构，需 5-10 次实测验证
2. **旧项目数据视觉差异**：用户若重新生成阶段三，旧 prompt 直接覆盖，无任何 UI 提示，可能造成困惑（但已按决策 1=B 明确）
3. **下游阶段四**：故事分镜消费 segments 文本，新结构对其解析逻辑无破坏，但视觉风格变化大

### 回滚

- 文档回滚：CHANGELOG 中删除 v3.12.0 条目，Product-Spec.md 阶段三恢复 v3.11.0 版本
- 代码回滚：保留 `SeedancePromptService.ts.bak.v3.11.0` 备份；migration 005 可保留（global_style 列允许 NULL，无害）
- 数据回滚：阶段三 prompt 文本不可逆，已覆盖的旧项目无法恢复；建议实施前做一次全表备份

---

## 七、来源依据

- 需求文档：`F:\AIshengchanli\.claude\错误.md`
- 标准样例：`F:\AIshengchanli\.claude\错误.md:259-284`
- Product Spec：`F:\AIshengchanli\.claude\gongzuozhan\Product-Spec.md` 阶段三章节 3.1-3.8
- 变更记录：`F:\AIshengchanli\.claude\gongzuozhan\Product-Spec-CHANGELOG.md` v3.12.0

---

*本文档生成日期：2026-05-19*
