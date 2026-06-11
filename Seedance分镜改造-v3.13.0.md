# Seedance 2.0 四阶段专业分镜生成 v3.13.0 改造执行文档

**目标文件**：`F:\AIshengchanli\.claude\gongzuozhan\backend\src\services\SeedancePromptService.ts`
**对应 Spec**：`Product-Spec.md` 2.3 节 / 3.1-3.10 节
**对应 CHANGELOG**：`Product-Spec-CHANGELOG.md` v3.13.0 条目
**改造依据**：`F:\AIshengchanli\.claude\错误.md`

---

## 0. 使用说明

本文档供「新开会话的 Claude Code」按步骤落地代码改动。本会话因系统约束无法直接修改 `SeedancePromptService.ts`，故输出本文档作为执行规范。

**执行入口**（在新会话中）：

> 请按 `F:\AIshengchanli\.claude\gongzuozhan\Seedance分镜改造-v3.13.0.md` 执行 Seedance 分镜编写 v3.13.0 改造，目标文件 `backend\src\services\SeedancePromptService.ts`。

---

## 1. 改造概览

| 项 | 改造前 | 改造后 |
|----|--------|--------|
| 第一层全局风格 | 1 个段落（混写导演意图 + 风格） | 3 个子段（导演意图 / 全集风格 / 生成声明） |
| 镜头层禁词 | 4 类（灯光/材质/修辞/模糊空间） | 4 类 + 第一层连续性词收编 |
| 不可达死代码 | 行 575-841 残留 | 删除 |
| 重复函数声明 | 两份 `buildSeedanceUserPrompt` | 仅保留新版 |
| Mock 拼接顺序 | v3.12.0 三层 | v3.13.0 三层 + 三子段分隔 |

---

## 2. 文件改造清单

### 2.1 删除范围：行 575 - 行 841

**原因**：
- 行 575-781 是 v3.7.6 旧版 systemPrompt 的 Markdown 裸文本，写在类体内但**不属于任何函数**，TypeScript 编译应已忽略或报错
- 行 784-841 是旧版 `buildSeedanceUserPrompt` 函数，与行 511 同名重复声明
- 包含的提示词模板（"光位+光色+光质"、"丁达尔光束"、"伦勃朗侧光"、"剑拔弩张"等）正是 `错误.md` 明令禁用的写法

**删除操作**：

```
保留：行 1   - 行 574  （v3.12.0 新版逻辑 + 新版 buildSeedanceUserPrompt）
删除：行 575 - 行 841  （全部删除，包括行间空行）
保留：行 842 - 行 904  （parseSeedanceSegments + 类闭合 }）
```

**校验**：删除后 `SeedancePromptService` 类应仅有以下成员：

| 成员 | 类型 | 行号区间（删后） |
|------|------|------------------|
| `generatePrompts` | static method | 33-89 |
| `buildAssetMapping` | private static | 96-127 |
| `generateBeatSegmentsAI` | private static | 136-198 |
| `lastBannedHits` | private static field | 201 |
| `BANNED_WORDS` | private static readonly | 207-223 |
| `MULTI_ACTION_CONNECTORS` | private static readonly | 229 |
| `validateSegmentPrompt` | static method | 234-273 |
| `stripBannedWords` | private static | 279-295 |
| `generateBeatSegmentsMock` | private static | 301-349 |
| `buildSeedanceSystemPrompt` | private static | 355-501 |
| `buildSeedanceUserPrompt` | private static | 511-574 |
| `parseSeedanceSegments` | private static | 575-633（原 843-903 上移） |

### 2.2 修改 `buildSeedanceSystemPrompt`（行 355-501）

定位关键改动点：

#### 2.2.1 第一层描述更新（约行 378）

**原文**：

```ts
## 【第一层】全局风格（每个 segment 只写一次，原样复制 user prompt 中的 globalStyle，不得改写）
```

**改为**：

```ts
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
```

#### 2.2.2 镜头层禁词补充（约行 410 4 类禁词后追加）

**追加新约束**：

```ts
E. **第一层连续性词收编**（镜头层禁止重复书写）：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率
```

#### 2.2.3 标准样例更新（约行 463-487）

**原文**：

```
写实真人影视剧风格。现代现实主义电影镜头语言。
暖白自然光 + 柔和室内补光。整体色调克制压抑。
所有镜头保持统一色温与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。
环境音以室内空调低频与远处隐约水声为底。

【角色绑定】
@图片1 = 沈惟舟
...
```

**改为**（新版分层样例，与 Spec 3.7 节一致）：

```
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

△ 中景，85mm镜头，静止。
@沈惟舟 端起茶杯抿了一口。
向画面深处。
克制稳定。

△ 近景，50mm镜头，静止。
@林知夏 微低下颌。
始终背对镜头。
平静沉稳。
```

#### 2.2.4 自检清单更新（约行 491-498）

**追加 2 项**：

```ts
7. ✅ 第一层包含完整 3 子段（导演意图声明 / 全集风格段 / 生成声明），且分隔规则正确
8. ✅ 镜头层未重复书写连续性词（动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率）
```

### 2.3 修改 `buildSeedanceUserPrompt`（行 511-574）

#### 2.3.1 拼接 globalSection 时强制注入 1.1 与 1.3

**原代码**（行 517-519）：

```ts
const globalSection = (globalStyle && globalStyle.trim().length > 0)
  ? globalStyle.trim()
  : '【⚠️ 阶段一未产出 global_style，请基于导演讲戏自行总结 1 段全集统一风格段并固定使用】';
```

**改为**：

```ts
// v3.13.0：第一层固定子段
const DIRECTOR_INTENT = '参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。\n保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。';
const GENERATION_DECLARATION = '根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：';

const styleSection = (globalStyle && globalStyle.trim().length > 0)
  ? globalStyle.trim()
  : '【⚠️ 阶段一未产出 global_style，请基于导演讲戏自行总结 1 段全集统一风格段并固定使用】';

// v3.13.0：第一层 = 子段 1.1 + 空行 + 子段 1.2 + 空行 + 子段 1.3
const globalSection = `${DIRECTOR_INTENT}\n\n${styleSection}\n\n${GENERATION_DECLARATION}`;
```

#### 2.3.2 输出规则部分追加约束（约行 564-571）

在严格输出规则列表中**追加**：

```ts
7. 第一层必须包含完整 3 子段（导演意图声明 / 全集风格段 / 生成声明），按分隔规则书写
8. 子段 1.1 与 1.3 必须原样复制（模板写死，禁止改写一字）
9. 镜头层禁止重复书写第一层的连续性词（动作连续性 / 空间连续性 / 视线方向统一 / 光影统一 / 角色一致性 / 无字幕 / 无水印 / 无UI / 高细节 / 高分辨率）
```

### 2.4 修改 `generateBeatSegmentsMock`（行 301-349）

#### 2.4.1 globalSection 拼装更新（约行 319-321）

**原代码**：

```ts
const globalSection = (globalStyle && globalStyle.trim().length > 0)
  ? globalStyle.trim()
  : '写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光，整体色调克制。\n所有镜头保持统一色温与统一光影结构。无字幕，无UI，无水印。高细节，高分辨率。';
```

**改为**：

```ts
// v3.13.0：第一层固定子段（与 buildSeedanceUserPrompt 保持一致）
const DIRECTOR_INTENT = '参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。\n保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。';
const GENERATION_DECLARATION = '根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：';

const styleSection = (globalStyle && globalStyle.trim().length > 0)
  ? globalStyle.trim()
  : '写实真人影视剧风格。现代现实主义电影镜头语言。\n暖白自然光，整体色调克制。\n所有镜头保持统一色温与统一光影结构。';

const globalSection = `${DIRECTOR_INTENT}\n\n${styleSection}\n\n${GENERATION_DECLARATION}`;
```

#### 2.4.2 `buildSegment` 内的拼接更新（约行 327-342）

**原代码**：

```ts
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
${atmosphere}。`;
```

**改为**（保证子段 1.3 与第二层紧贴，无空行）：

```ts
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
${atmosphere}。`;
```

注意：`${globalSection}` 末尾是子段 1.3 文本（以"："结尾），下一行直接跟【角色绑定】，符合 Spec 3.7 节分隔规则。

### 2.5 新增校验：检测第一层是否完整（可选增强）

在 `validateSegmentPrompt`（行 234-273）末尾**追加**：

```ts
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
```

> 此项为 Spec 3.10 节校验用例 C6/C7 的实现。属于建议项，落地时可选择是否启用（启用后该 segment 若缺失模板会触发重试）。

---

## 3. 完整新版提示词参考

### 3.1 单 segment 完整结构（标准最终输出）

```
参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

[此处插入阶段一 global_style 全集风格段，含风格定位 / 光照基调 / 全集统一约束 / 全局音效氛围]

根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
【角色绑定】
@图片1 = 角色名A
@图片N = 角色名B
【场景绑定】
@图片M = 场景名
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ [景别]，[焦距+运镜]。
@角色名 [一个核心动作]。
[空间方向]。
[情绪动作]。

△ [景别]，[焦距+运镜]。
@角色名 [一个核心动作]。
[空间方向]。
[情绪动作]。
```

### 3.2 实例（陆沉/方宏 办公室推协议场景）

```
参考@分镜图生成完整视频。严格按照分镜中的：镜头顺序、运镜、景别、人物调度、动作节奏、构图、情绪推进进行还原。
保持：动作连续性、空间连续性、视线方向统一、光影统一、角色一致性、无字幕、无水印、无UI、高细节、高分辨率。

写实真人影视剧风格。现代现实主义电影镜头语言。
暖白自然光 + 柔和室内补光。整体色调克制压抑。
所有镜头保持统一色温与统一光影结构。
环境音以室内空调低频与远处隐约水声为底。

根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：
【角色绑定】
@图片1 = 陆沉
@图片3 = 方宏
【场景绑定】
@图片7 = 潜水俱乐部办公室
所有角色脸型、五官、发型、服装、年龄感、肤色、体型保持完全一致。

△ 特写，85mm镜头，静止。
@陆沉 用右手按住协议边缘，将协议沿桌面缓慢推向对面。
向画面深处。
动作稳定克制。

△ 中景，35mm镜头，缓慢后拉。
@陆沉 坐姿挺直。
视线停在协议上。
保持平静沉稳。

△ 中景，35mm镜头，静止。
@方宏 坐在对面。
正对镜头。
神情凝重。
```

---

## 4. 回归测试用例

### 4.1 正向用例（必须通过）

| ID | 输入 | 期望 |
|----|------|------|
| T1 | 完整三子段 + 5 槽位 △ | `validateSegmentPrompt` 返回 `valid: true` |
| T2 | 含中文标点的全集风格段 | 拼装函数空行规则正确 |
| T3 | `globalStyle` 为空 | 走兜底文案，仍保证三子段结构完整 |

### 4.2 反向用例（必须命中）

| ID | 输入特征 | 期望命中词 |
|----|----------|------------|
| C1 | 镜头层包含"丁达尔" | `丁达尔` |
| C2 | 镜头层包含"纸纤维压痕" | `纸纤维压痕` |
| C3 | 镜头层包含"暗流涌动" | `暗流涌动` |
| C4 | 镜头层包含"向右移动" | `向右移动` |
| C5 | 单 △ 含"按住协议且推向对面" | `连接词:且` |
| C5b | 单 △ 含"一边推一边看" | `一边…一边…` |
| C6 | 提示词缺少子段 1.1 | `缺失第一层固定段:参考@分镜图生成完整视频` |
| C7 | 提示词缺少子段 1.3 | `缺失第一层固定段:根据以下分镜头脚本生成视频` |

### 4.3 验证脚本（人工跑一遍）

```ts
// 在 Node REPL 或临时测试文件中执行
import { SeedancePromptService } from './SeedancePromptService';

const cases = [
  { id: 'C1', text: '△ 特写。@A 推协议。向画面深处。克制稳定。丁达尔光照射。' },
  { id: 'C2', text: '△ 特写。@A 推协议，纸纤维压痕清晰。向画面深处。' },
  { id: 'C3', text: '△ 中景。@A 看向对方，暗流涌动。' },
  { id: 'C4', text: '△ 中景。@A 向右移动。' },
  { id: 'C5', text: '△ 特写。@A 按住协议且推向对面。向画面深处。' },
];
for (const c of cases) {
  const r = SeedancePromptService.validateSegmentPrompt(c.text);
  console.log(c.id, r);
}
```

---

## 5. 落地步骤（新会话按此顺序执行）

1. **备份**：`copy SeedancePromptService.ts SeedancePromptService.ts.v3.12.0.bak`
2. **删除冗余**：删除行 575 - 行 841（参 §2.1）
3. **修改 systemPrompt**：按 §2.2 改 `buildSeedanceSystemPrompt`
4. **修改 userPrompt 拼接**：按 §2.3 改 `buildSeedanceUserPrompt`
5. **同步 Mock**：按 §2.4 改 `generateBeatSegmentsMock`
6. **新增完整性校验**（可选）：按 §2.5 增强 `validateSegmentPrompt`
7. **TS 编译检查**：`npm run type-check`（应无 TS2300/TS1128 报错）
8. **跑校验脚本**：按 §4.3 执行
9. **跑后端单测**（如有）：`npm test -- SeedancePromptService`
10. **手动端到端测试**：在前端新建一个项目跑完阶段一→阶段三，验证 segment.prompt 文本结构与 §3.2 一致
11. **同步 dist**：如 `backend/dist` 有 JS 编译产物，需重新 `npm run build`

---

## 6. 风险与回滚

### 6.1 风险点

| 风险 | 缓解 |
|------|------|
| AI 不遵守"原样复制"模板，仍改写子段 1.1/1.3 | 服务端 §2.5 完整性校验兜底；命中重试 2 次 |
| `globalStyle` 为空，兜底文案不够"克制压抑" | 业务无回归影响，仅风格弱化；阶段一 AI 输出 `global_style` 后自动覆盖 |
| 旧项目重新生成阶段三时被覆盖（v3.12.0 已决策 B = 全量覆盖） | 已在 Spec 3.6 节明确，无需额外处理 |
| 删除 575-841 行后 TS 编译可能有连锁 import 报错 | §5 步骤 7 type-check 拦截 |

### 6.2 回滚

- 备份文件 `SeedancePromptService.ts.v3.12.0.bak` 直接覆盖即回滚
- 数据库 schema 未变，无需 down migration
- Product Spec 与 CHANGELOG 中的 v3.13.0 条目需手工回退到 v3.12.0 描述

---

## 7. 验收标准（DoD）

- [ ] `SeedancePromptService.ts` 行数 ≤ 700（v3.12.0 ~904 行，删除 267 行）
- [ ] `npm run type-check` 0 错误
- [ ] §4.2 反向用例全部命中（C1-C7）
- [ ] §4.1 正向用例全部通过（T1-T3）
- [ ] 前端真实跑一个新项目，阶段三生成的 segment.prompt 第一行严格为 `参考@分镜图生成完整视频。...`
- [ ] 前端真实跑一个新项目，segment.prompt 中含且仅含一次 `根据以下分镜头脚本生成视频（有音效、有台词、无背景音乐）：`
- [ ] 镜头层无任何 4 类禁词命中（人工抽检 3 个 segment）
- [ ] 镜头层无连续性词重复（"动作连续性 / 角色一致性 / 高细节 / 高分辨率" 等）

---

## 8. 关联文档

- Product Spec 主文档：`F:\AIshengchanli\.claude\gongzuozhan\Product-Spec.md`（2.3 节、3.1-3.10 节）
- Product Spec 变更日志：`F:\AIshengchanli\.claude\gongzuozhan\Product-Spec-CHANGELOG.md`（v3.13.0 条目）
- 改造原始依据：`F:\AIshengchanli\.claude\错误.md`
- 目标文件：`F:\AIshengchanli\.claude\gongzuozhan\backend\src\services\SeedancePromptService.ts`
