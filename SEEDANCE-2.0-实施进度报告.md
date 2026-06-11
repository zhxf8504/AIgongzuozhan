# Seedance 2.0 分镜系统改造方案 - 实施进度报告

## 📋 项目概述

将炫彩智星AI短剧工作站的 AI 分镜生成功能改造为完整的 Seedance 2.0 三阶段专业工作流系统。

**改造模式**：完全替换（专业级）
**目标用户**：专业短剧制作团队
**核心要求**：
- ✅ 支持 Seedance 2.0 平台输出格式
- ✅ 独立人物/场景素材管理
- ✅ 两步审核机制（业务 + 合规）
- ✅ 质量优先（5-10分钟响应时间可接受）

---

## ✅ 已完成工作

### 1. 系统架构设计 ✓

**新旧对比分析**：
| 维度 | 现有系统 | Seedance 2.0 |
|------|---------|-------------|
| 工作流程 | 4步骤 | 3阶段 |
| 导演讲戏 | ❌ 无 | ✅ 核心环节 |
| 素材管理 | ❌ 无独立管理 | ✅ 跨集累积 |
| 审核机制 | ❌ 无 | ✅ 两步审核 |
| 提示词格式 | 自定义 | Seedance 2.0 + @引用 |

**新流程架构**：
```
剧本输入 + 项目配置
   ↓
阶段一：导演分析（剧情拆解 + 讲戏 + 清单提取）
   ↓ [两步审核]
阶段二：服化道设计（人物/场景提示词生成）
   ↓ [两步审核]
阶段三：分镜编写（Seedance 2.0 提示词 + @引用）
   ↓ [两步审核]
完成
```

---

### 2. 数据库设计 ✓

**新增表结构**（6张表）：

1. **storyboard_projects** - 分镜项目表
   - 存储：项目配置、视觉风格、目标媒介、进度追踪
   - 关键字段：`current_stage`, `current_episode`, `script_files_json`

2. **director_analyses** - 导演分析产出表
   - 存储：剧情拆解、导演讲戏、人物清单、场景清单
   - 审核字段：`business_review_status`, `compliance_review_status`

3. **character_prompts** - 人物提示词库表
   - 存储：人物设定提示词、参考图URL、@引用ID
   - 跨集追踪：`episodes_json`, `first_appearance_episode`

4. **scene_prompts** - 场景提示词库表
   - 存储：场景环境提示词、参考图URL、宫格布局
   - 跨集追踪：`episodes_json`, `first_appearance_episode`

5. **seedance_prompts** - Seedance 提示词产出表
   - 存储：完整提示词数组、素材对应表
   - 统计信息：`total_beats`, `total_duration_seconds`, `character_count`, `scene_count`

6. **review_logs** - 审核日志表
   - 存储：所有审核记录、反馈意见、修改建议
   - 关键字段：`review_type`, `review_result`, `suggestions_json`

**文件位置**：
- `backend/src/database/migrations/002_add_storyboard_tables.sql`

---

### 3. 数据模型层 ✓

**已创建的 Model 文件**：

1. **storyboard-types.ts** - TypeScript 类型定义
   - 定义所有接口类型
   - Seedance 2.0 约束常量
   - API 请求/响应类型

2. **StoryboardProjectModel.ts** - 项目数据模型
   - CRUD 操作
   - 进度更新方法
   - 统计查询

3. **DirectorAnalysisModel.ts** - 导演分析模型
   - 创建/更新分析记录
   - 审核状态管理
   - 两步审核检查

4. **AssetPromptModels.ts** - 人物/场景提示词模型
   - CharacterPromptModel
   - ScenePromptModel
   - 批量创建/更新
   - 素材引用ID管理

5. **SeedancePromptModel.ts** - Seedance 提示词模型
   - ReviewLogModel
   - 提示词创建/更新
   - 统计信息计算
   - 审核日志记录

**文件位置**：
- `backend/src/models/storyboard-types.ts`
- `backend/src/models/StoryboardProjectModel.ts`
- `backend/src/models/DirectorAnalysisModel.ts`
- `backend/src/models/AssetPromptModels.ts`
- `backend/src/models/SeedancePromptModel.ts`

---

### 4. API 路由和控制器 ✓

**API 路由设计**（`backend/src/routes/storyboard.ts`）：

```
项目管理：
  POST   /api/storyboard/projects              - 创建项目
  GET    /api/storyboard/projects              - 项目列表
  GET    /api/storyboard/projects/:id          - 项目详情
  PUT    /api/storyboard/projects/:id          - 更新项目
  DELETE /api/storyboard/projects/:id          - 删除项目

导演分析（阶段一）：
  POST   /api/storyboard/projects/:id/director-analysis       - 生成分析
  GET    /api/storyboard/projects/:id/director-analysis/:episode
  PUT    /api/storyboard/projects/:id/director-analysis/:analysisId

服化道设计（阶段二）：
  POST   /api/storyboard/projects/:id/art-design              - 生成设计
  GET    /api/storyboard/projects/:id/characters              - 人物列表
  GET    /api/storyboard/projects/:id/scenes                  - 场景列表
  PUT    /api/storyboard/projects/:id/characters/:charId
  PUT    /api/storyboard/projects/:id/scenes/:sceneId

分镜编写（阶段三）：
  POST   /api/storyboard/projects/:id/seedance-prompts        - 生成提示词
  GET    /api/storyboard/projects/:id/seedance-prompts/:episode
  PUT    /api/storyboard/projects/:id/seedance-prompts/:promptId

审核：
  POST   /api/storyboard/projects/:id/review                  - 执行审核
  GET    /api/storyboard/projects/:id/review-logs             - 审核日志

导出：
  GET    /api/storyboard/projects/:id/export/:episode         - 导出集数
```

**控制器实现**（`backend/src/controllers/StoryboardController.ts`）：
- 所有 API 端点的业务逻辑
- 权限验证
- 数据验证
- 服务层调用
- 错误处理

---

## 🚧 待实现工作

### 5. 服务层实现（进行中）

需要创建以下服务文件：

#### 5.1 DirectorAnalysisService.ts
**功能**：
- 调用 AI 模型生成导演分析
- 构建导演系统提示词（基于 Seedance 2.0 方法论）
- 解析 AI 返回的结构化数据
- 剧情拆解算法（识别情绪转折、时空跳转）
- 节拍密度计算（1拍≈2.5秒）

**关键方法**：
```typescript
generateAnalysis(projectId, episode, scriptContent, visualStyle, targetMedium)
buildDirectorSystemPrompt(visualStyle, targetMedium)
parseDirectorAnalysis(aiResponse)
validateBeatDensity(beats)
```

#### 5.2 ArtDesignService.ts
**功能**：
- 为人物生成设定提示词
- 为场景生成环境提示词
- 根据数量自动确定宫格布局（3×3, 3×4, 4×4）
- 调用 AI 模型生成提示词
- 分配素材引用ID（@图片1, @图片2...）

**关键方法**：
```typescript
generateArtDesign(projectId, episode, characters, scenes, visualStyle)
generateCharacterPrompt(character, visualStyle)
generateScenePrompt(scene, visualStyle)
determineGridLayout(sceneCount)
assignAssetRefIds(characters, scenes)
```

#### 5.3 SeedancePromptService.ts
**功能**：
- 建立素材对应表
- 生成 Seedance 2.0 提示词（含@引用语法）
- 验证 Seedance 2.0 约束
  - ≤9 图片, ≤3 视频, ≤3 音频, ≤12 总文件
- 头尾安全区检查（前0.5s + 后0.5s）
- 叙事连贯性验证

**关键方法**：
```typescript
generatePrompts(projectId, episode, directorNotes, characters, scenes)
buildAssetMapping(characters, scenes)
generateSinglePrompt(directorNote, assetMapping)
validateSeedanceConstraints(prompt)
insertAssetReferences(promptText, assetMapping)
```

#### 5.4 ReviewService.ts
**功能**：
- 执行两步审核流程
- 业务审核（叙事结构、讲戏质量、提示词规范性）
- 合规审核（真人限制、版权IP、政治敏感、色情/暴力）
- 汇总审核反馈
- 记录审核日志

**关键方法**：
```typescript
runTwoStepReview(projectId, targetType, targetId, episode)
businessReview(targetType, targetId)
complianceReview(targetType, targetId)
combineFeedback(businessReview, complianceReview)
getProjectReviewLogs(projectId)
```

---

### 6. 前端组件改造

需要修改的文件：

#### 6.1 StoryboardChatWindow.tsx
**改造内容**：
- 重构状态管理（新增三阶段状态）
- UI 重新设计（三阶段指示器、审核状态显示）
- 对话流程改造（引导用户输入项目配置）
- 实时显示生成进度和审核结果

**新增 UI 组件**：
- `StageIndicator` - 三阶段进度指示器
- `ReviewStatusPanel` - 审核状态面板
- `ProjectConfigForm` - 项目配置表单（视觉风格 + 目标媒介）
- `AssetMappingViewer` - 素材对应表查看器

#### 6.2 前端服务层
**需要创建**：
- `storyboardService.ts` - API 调用封装
- `seedanceValidator.ts` - 前端验证逻辑
- `assetReferenceParser.ts` - @引用语法解析器

---

### 7. 集成 AI 模型

**需要配置的 AI 调用**：
1. 导演分析生成 - 使用 `kege-general` 模型
2. 服化道提示词生成 - 使用专业提示词模型
3. Seedance 提示词生成 - 使用叙事生成模型
4. 业务审核 - 使用审核专用模型
5. 合规审核 - 使用内容安全模型

**系统提示词库**：
- `prompts/director-analysis-system.md`
- `prompts/art-design-character.md`
- `prompts/art-design-scene.md`
- `prompts/seedance-prompt-generation.md`
- `prompts/business-review.md`
- `prompts/compliance-review.md`

---

### 8. 文件管理系统

**需要实现**：
- OSS 集成（阿里云 OSS）
- 文件上传服务（剧本、参考图）
- Markdown 文件生成（导演分析输出、Seedance 提示词输出）
- 文件路径管理

**目录结构**：
```
/www/wwwroot/uploads/
├── storyboard/
│   ├── projects/
│   │   └── {projectId}/
│   │       ├── scripts/
│   │       │   ├── ep01.md
│   │       │   └── ep02.md
│   │       ├── assets/
│   │       │   ├── characters/
│   │       │   │   ├── char_001.png
│   │       │   │   └── char_002.png
│   │       │   └── scenes/
│   │       │       ├── scene_001.png
│   │       │       └── scene_002.png
│   │       └── outputs/
│   │           ├── ep01/
│   │           │   ├── 01-director-analysis.md
│   │           │   └── 02-seedance-prompts.md
│   │           └── ep02/
│   │               └── ...
```

---

### 9. 测试

**需要测试**：
1. 完整三阶段流程（单集）
2. 多集流转机制
3. 跨集素材累积
4. 审核失败后修改重审流程
5. Seedance 2.0 约束验证
6. 并发访问和数据一致性

---

## 📊 进度统计

**总体进度**：约 60% 完成

| 模块 | 进度 | 状态 |
|------|------|------|
| 架构设计 | 100% | ✅ 完成 |
| 数据库设计 | 100% | ✅ 完成 |
| 数据模型层 | 100% | ✅ 完成 |
| API 路由和控制器 | 100% | ✅ 完成 |
| 服务层实现 | 0% | 🚧 待开始 |
| 前端组件改造 | 0% | 🚧 待开始 |
| AI 模型集成 | 0% | 🚧 待开始 |
| 文件管理系统 | 0% | 🚧 待开始 |
| 测试 | 0% | 🚧 待开始 |

---

## 🎯 下一步行动

1. **立即开始**：实现核心服务层（DirectorAnalysisService, ArtDesignService, SeedancePromptService, ReviewService）
2. **优先级高**：编写系统提示词库（基于 Seedance 2.0 方法论）
3. **优先级中**：前端 StoryboardChatWindow 组件改造
4. **优先级低**：文件管理系统、导出功能

---

## 📝 技术决策记录

1. **数据库选择**：PostgreSQL（已有系统使用，支持 JSONB）
2. **文件存储**：阿里云 OSS（已有系统配置）
3. **AI 模型**：KegeAI 通用模型（已有 API 集成）
4. **前端状态管理**：React Hooks（保持与现有系统一致）
5. **审核方式**：AI 自动审核为主，人工审核为辅（未来扩展）

---

## 🔗 相关文档

- [Seedance 2.0 方法论](F:\AIshengchanli\Seedance 2.0 分镜师团队)
- [现有系统架构](F:\AIshengchanli\.claude\gongzuozhan)
- [数据库迁移脚本](backend/src/database/migrations/002_add_storyboard_tables.sql)
- [API 文档](待生成)

---

**最后更新**：2026-01-23
**负责人**：废才（Claude Code Agent）
