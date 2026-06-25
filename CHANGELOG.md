# 炫彩智星AI短剧工作站 - 更新日志

## [sync] - 2026-06-25 以线上系统为权威源同步源码

### 🔄 源码同步

以线上生产服务器（43.154.80.163，`/www/wwwroot/dazzling-star/`）为唯一权威源，覆盖更新本地工作区源码。

#### 同步内容
- **前端**：70 项修改 + 16 项新增（App.tsx、components/、services/、types/ 等），含新组件 `MentionInput.tsx`
- **后端**：采用线上重构后的新架构
  - 新增统一退点服务 `services/unifiedRefund/`（UnifiedRefundService、PointsRefundService、OrphanConsumeRefundChecker、SyncRefundChecker）
  - 新增 `config/priceTable.ts`、`middlewares/rateLimiter.ts`、`middlewares/concurrencyMonitor.ts`、`controllers/ApiMonitorController.ts`、`routes/apiMonitor.ts`、`routes/refundNotifications.ts`、`routes/runninghub.ts`、`services/cloudRender/RenderTaskTimeoutScanner.ts` 等
  - `routes/kegeImageEdit.ts`、`routes/internalSync.ts` 在新架构中已精简为 stub（功能迁移至统一服务）

#### 构建修复（使本地可正常编译）
- 删除误放在后端目录的孤立前端文件 `backend/src/services/geminiService.ts`（使用浏览器 API、后端无引用，导致 23 个编译错误）
- 修复 `routes/sd2.ts` 退点调用：`PointsModel.refundPoints` 新签名要求传入 `source_consume_record_id`，反查原始扣点流水补齐第 5 参数 + 幂等错误码识别

#### 验证
- ✅ 后端 `tsc --noEmit`：0 错误
- ✅ 前端 `vite build`：构建成功

#### 备份与回滚
- 同步前快照分支：`backup/local-before-online-sync-20260625`（commit c999436）
- 物理备份（位于 gongzuozhan 之外）：`各类文件/本地备份_20260625/gongzuozhan_源码与git历史_20260625.tar.gz`
- 回滚：`git checkout backup/local-before-online-sync-20260625 -- <文件>` 或整体切回备份分支

---

## [v3.10.4] - 2026-05-05

### 🟣 模型升级：溶图(BLEND)节点切换到 gpt-image-2-all 新规范

#### 变更内容
- **API 端点**：BLEND 节点从旧 `POST /v1/images/edits`（multipart/form-data + binary）切换到新 `POST /v1/images/generations`（application/json + URL 数组）
- **后端模型字段**：`gpt-image-2-all`（前端 ID 仍为 `gpt-image-2`，向下兼容已保存工作流）
- **参考图自动 URL 化**：base64 / dataURL 由后端 `ensurePublicUrl()` 自动上传到腾讯云 COS 后取得公网 URL，再传给 KegeAI（最大 5 张）
- **尺寸支持**：仅 `1024x1024 / 1536x1024 / 1024x1536`；4:3 比例自动映射到 `1536x1024`
- **scenario 标识**：前端 BlendNode → `generateBlendImage` 透传 `scenario: 'blend'` 经 `kegeaiEngine.generateImageWithBlend` 抵达后端 `routes/proxy.ts` 的 BLEND 分支

#### 影响范围
- ✅ 影响：溶图(BLEND)节点
- ⛔ 不影响：分镜(STORYBOARD)、人物(CHARACTER)、场景(SCENE)、物品(ITEM)、宫格生成等节点（继续走旧 `/edits` 路径）

#### 涉及文件
- `backend/src/routes/proxy.ts`：新增 `ensurePublicUrl()` 工具方法 + `gpt-image-2 + scenario === 'blend'` 专用分支
- `services/apiConfig.ts`：`ImageGenerationParams` 新增可选 `scenario?: 'blend'`
- `services/geminiService.ts`：`generateImage` 新增 `options.scenario`，`generateBlendImage` 透传 `{ scenario: 'blend' }`
- `services/engines/kegeaiEngine.ts`：新增 `generateImageWithBlend()` 方法，BLEND 分支不压缩参考图
- `Product-Spec.md` / `Product-Spec-CHANGELOG.md`：同步功能说明

#### 回滚
- 仅新增分支，未删除旧代码。删除前端 `scenario: 'blend'` 透传即可立即回退到 `/edits` 路径。

---

## [v3.7.1] - 2026-03-09

### ✨ 新增功能

#### Seedance 2.0 三阶段专业分镜生成（v3.7.0新增）
- **功能描述**: 专业的三阶段分镜生成系统,从剧本到最终分镜提示词,分步骤生成导演分析、服化道设计、分镜编写
- **三个阶段**:
  1. 阶段一:导演分析（剧情拆解 + 导演讲戏 + 人物场景清单）
  2. 阶段二:服化道设计（人物设定 + 场景环境 + 素材引用ID分配）
  3. 阶段三:分镜编写（Seedance 2.0 提示词生成 + 自动引用语法 + 连贯性检查）
- **数据存储**: PostgreSQL 数据库 (`director_analyses`, `character_prompts`, `scene_prompts`, `seedance_prompts`, `review_logs` 表)
- **审核机制**: 每个阶段都包含业务审核和合规审核,必须通过审核才能进入下一阶段
- **点数消耗**:
  - 导演分析: 500点/集
  - 服化道设计: (人物数 + 场景数) × 100点
  - 分镜编写: 节拍数 × 50点

#### 历史记录检测与智能展示（v3.7.1新增）
- **智能检测逻辑**:
  - 阶段一:检查数据库中是否存在该项目+集数的导演分析记录
  - 阶段二:检查该集涉及的所有角色和场景是否都已生成提示词
  - 阶段三:检查数据库中是否存在该项目+集数的分镜编写记录
- **自动展示历史内容**:
  - 有历史记录:直接返回并展示,不重新生成,不扣除点数
  - 无历史记录:执行生成逻辑,扣除对应点数
  - 部分生成(仅阶段二):已生成的角色/场景直接展示,缺失的补生成
- **刷新页面后仍保留**:数据持久化存储在 PostgreSQL 数据库中,刷新不丢失
- **重新生成按钮**:
  - 每个阶段都显示"重新生成"按钮
  - 点击后删除旧数据,重新执行生成逻辑,重新扣除点数
  - 重新生成时提示用户确认,避免误操作

### 🛠️ 技术实现

#### 后端检测逻辑
- **文件**: `backend/src/controllers/StoryboardController.ts`
- **导演分析接口** (`generateDirectorAnalysis`):
  - 添加历史记录检测:查询 `director_analyses` 表
  - 存在记录:直接返回历史数据,不调用 AI 生成,不扣点
  - 不存在:执行完整生成流程
  - 支持 `force=true` 参数强制重新生成
- **服化道设计接口** (`generateArtDesign`):
  - 从导演分析中提取角色和场景清单
  - 检查 `character_prompts` 和 `scene_prompts` 表
  - 已生成的角色/场景:直接返回
  - 未生成的:补生成
  - 支持 `force=true` 参数强制重新生成全部
- **分镜编写接口** (`generateSeedancePrompts`):
  - 添加历史记录检测:查询 `seedance_prompts` 表
  - 存在记录:直接返回历史数据
  - 不存在:执行完整生成流程
  - 支持 `force=true` 参数强制重新生成

#### 前端交互优化
- **文件**: `components/StoryboardChatWindowV2.tsx`
- **点击项目自动加载历史记录**:
  - `handleLoadProject` 函数:加载项目后自动调用三个阶段的查询接口
  - 有历史记录:自动填充对应阶段的数据和状态
  - 无历史记录:保持"未开始"状态
- **重新生成按钮 UI**:
  - 每个阶段卡片添加"重新生成"按钮
  - 点击时弹出确认对话框,避免误操作
  - 确认后调用带 `force=true` 参数的接口
  - 生成完成后更新状态和数据

### 📝 文档更新
- **Product Spec**: 新增章节 2.3 "Seedance 2.0 三阶段专业分镜生成"
- **CHANGELOG**: 记录本次功能迭代和技术实现细节

### 🎯 典型使用场景
- **场景1:首次生成**
  用户创建项目 → 上传剧本 → 选择集数 → 打开节点 → 依次完成三个阶段 → 获得完整分镜提示词

- **场景2:查看历史记录**
  用户打开之前生成过的项目+集数 → 系统检测到历史记录 → 直接展示三个阶段的已生成内容 → 不扣点数

- **场景3:修改后重新生成**
  用户查看历史记录 → 发现某个阶段不满意 → 点击该阶段的"重新生成"按钮 → 确认后删除旧数据 → 重新生成并扣点数

---

## [v3.4.2] - 2026-01-21

### ✨ 新增功能

#### 局部重绘提示词功能
- 在 `NodeCard.tsx` 添加正向提示词输入框 (line 3638-3665)
- 添加负向提示词输入框 (line 3667-3688)
- 提示词默认值：
  - 正向：`丰富的细节，8k，细节明确`
  - 负向：`丑陋的，残缺的，低质量`
- 映射到 RunningHub 工作流节点：
  - 正向提示词 → 节点28 (PrimitiveString)
  - 负向提示词 → 节点5 (CLIPTextEncode)
  - 重绘强度 → 节点7 (KSampler denoise: light=0.08, medium=0.12, heavy=0.15)

#### 图片点击放大功能
- `DetailRefineNode.tsx` 添加 `onImageClick` 回调 (line 25, 37)
- 添加悬浮放大按钮 (line 78-91)
- `DetailRefineNodeWrapper.tsx` 传递点击回调 (line 17, 28, 47)
- `NodeCard.tsx` 集成图片预览 (line 3096)
- 支持点击输出图片全屏预览

### 🐛 Bug 修复

#### 修复 Detail Refine 输出显示问题
- **问题**: PostgreSQL 返回 snake_case 字段名 (`output_key`)，TypeScript 访问 camelCase (`outputKey`) 导致 `undefined`
- **影响**: 渲染完成的任务无法显示输出图片，API返回 `{taskId: 25, status: "succeeded", progress: 100}` 但无 `outputUrl`
- **修复**: `backend/src/routes/renderTasks.ts` (line 120-131)
  ```typescript
  outputUrl: taskData.output_key || taskData.outputKey, // 优先使用 snake_case
  ```
- **验证**:
  - 数据库查询确认有 `output_key: https://rh-images.xiaoyaoyou.com/...`
  - API 现在正确返回 `outputUrl` 字段
  - 前端成功显示渲染结果

#### 修复 localStorage 配额超限
- **问题**: 分镜节点生成 Base64 图片时触发 `Failed to execute 'setItem' on 'Storage': Setting the value of 'workspace_nodes' exceeded the quota.`
- **根因**: Base64 图片体积大（数 MB），超过 localStorage 5-10MB 限制
- **修复**: `components/Workspace.tsx` (line 160-217)
  - 保存前过滤所有 Base64 图片数据
  - 只保留 URL 格式的图片地址
  - 添加异常处理和自动清理机制
- **过滤字段**: `image`, `uploadedUrls`, `croppedImages`, `upscaledImages`, `videos`
- **策略**: 保留节点结构和任务状态，移除临时图片数据

### 📝 文档完善

#### 新增文档文件
1. **项目配置清单.md** - 完整的配置信息
   - 环境变量模板（前端 + 后端）
   - 数据库连接信息
   - API 密钥配置说明
   - 部署配置详情
   - 核心功能模块说明
   - 已知问题和修复记录

2. **快速恢复指南.md** - 部署和恢复流程
   - 从备份恢复项目步骤
   - 环境变量配置指南
   - 数据库恢复方法
   - 本地开发启动流程
   - 生产服务器部署步骤
   - 常见问题排查
   - 健康检查清单

3. **备份文件清单.md** - 备份管理
   - 备份文件说明
   - 恢复方法
   - 数据库备份指南
   - 关键文件路径

4. **README.md** - 项目主文档（重写）
   - 项目简介和功能概览
   - 快速开始指南
   - 项目架构说明
   - 节点类型和功能
   - 开发和部署指南

#### 项目完整备份
- 创建备份文件: `炫彩智星ai短剧工作站-backup-20260121-211713.tar.gz` (112MB)
- 包含所有源代码和配置文件
- 排除: node_modules, dist, .git

### 🚀 部署记录

#### 前端部署
- 构建时间: 2026-01-21 21:17
- 构建产物: `Workspace-5r-mt6yD.js` (235.33 kB)
- 部署到: `/www/wwwroot/juxian12345.cn/`
- 状态: ✅ 已部署

#### 后端部署
- PM2 进程: PID 840158
- 服务名称: dazzling-star-backend
- 状态: ✅ 运行中

---

## [v1.12] - 2025-12-29

### 修复

#### 编辑提示词按钮点击问题（多次修复）

**问题描述**：
用户报告编辑提示词按钮在多节点场景下无法点击，表现为：
1. 单个节点时可以点开编辑提示词
2. 多个节点时无法点开
3. 有剧本节点时所有编辑提示词都点不开

**根本原因**：
1. **z-index 层级冲突**：
   - 未选中节点的参数配置区（z-index: 50）被选中节点的主体（z-index: 100）遮挡
   - 导致按钮无法接收点击事件

2. **自动隐藏延迟过短**：
   - 鼠标离开节点后，参数配置区 1 秒后自动隐藏
   - 用户移动鼠标到按钮时参数区已经隐藏

3. **handleClickOutside 逻辑错误**：
   - 点击任何其他节点时，当前节点的参数配置区会被误判为"点击外部"而隐藏
   - 导致按钮的 onClick 事件无法正常触发

**解决方案**：

1. **优化 z-index 策略**（components/NodeCard.tsx:1701）
   ```typescript
   // 修改前：基于选中状态
   zIndex: isSelected ? 110 : 50

   // 修改后：基于显示状态
   zIndex: showParams ? 200 : 50
   ```
   确保参数配置区显示时始终在所有节点之上（z-index: 200 > 节点最大 z-index: 100）

2. **延长自动隐藏时间**（components/NodeCard.tsx:409）
   ```typescript
   // 修改前：1 秒后隐藏
   setTimeout(() => setShowParams(false), 1000)

   // 修改后：3 秒后隐藏
   setTimeout(() => setShowParams(false), 3000)
   ```
   给用户更多时间移动鼠标到按钮

3. **修复 handleClickOutside 逻辑**（components/NodeCard.tsx:426-453）
   ```typescript
   // 修改前：点击非当前节点就隐藏
   if (!clickedCurrentNode && !clickedPromptEditor && showParams) {
     setShowParams(false);
   }

   // 修改后：只有点击画布空白区域才隐藏
   const clickedAnyNode = target.closest('[data-node-id]');
   if (!clickedCurrentNode && !clickedPromptEditor && !clickedAnyNode && showParams) {
     setShowParams(false);
   }
   ```
   区分"点击其他节点"和"点击画布空白区域"，只在后者隐藏参数区

4. **添加提示词编辑窗口识别类名**（components/NodeCard.tsx:2291）
   ```typescript
   className="prompt-editor-window absolute bg-[#1a1a1a] ..."
   ```
   让 handleClickOutside 能够识别提示词编辑窗口，避免误隐藏

**影响的文件**：
- `components/NodeCard.tsx`
  - 第 409 行：自动隐藏延迟时间
  - 第 426-453 行：handleClickOutside 逻辑
  - 第 1701 行：参数配置区 z-index
  - 第 2291 行：提示词编辑窗口类名

**测试结果**：
- ✅ 单个节点可以点击编辑提示词
- ✅ 多个节点可以点击编辑提示词
- ✅ 有剧本节点时所有节点的编辑提示词都可以点击
- ✅ 点击画布空白区域会隐藏参数配置区
- ✅ 点击其他节点时参数配置区保持显示

---

### 其他修改

#### 后端请求日志控制

**修改文件**：`backend/src/server.mock.ts`

**功能**：
- 可通过注释/取消注释中间件来控制后端 API 请求日志的开关
- 方便调试时减少控制台输出

---

## 开发环境

- Node.js: v18+
- React: 18.3.1
- TypeScript: 5.6.2
- Vite: 6.0.5
- Express: 4.21.2

---

## 下次开发建议

1. **考虑重构 NodeCard 组件**：
   - 组件过于庞大（2348 行），建议拆分为更小的子组件
   - 将不同类型节点的参数配置提取为独立组件

2. **优化 z-index 管理**：
   - 考虑使用 CSS 变量或常量统一管理 z-index
   - 避免硬编码，便于维护

3. **增强交互反馈**：
   - 考虑在鼠标悬停时显示提示文字
   - 为按钮添加禁用状态的视觉反馈

4. **测试覆盖**：
   - 为 NodeCard 组件添加单元测试
   - 特别关注 z-index 和事件处理逻辑
