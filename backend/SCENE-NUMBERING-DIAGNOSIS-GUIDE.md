# Seedance 2.0 场景编号一致性诊断指南

## 问题描述

Seedance 2.0 在生成分镜提示词时，场景编号与服化道场景��号不一致。

## 问题根源分析

场景编号不一致可能出现在以下环节：

1. **原始场景列表顺序错误**：`director_analyses.scenes_json` 中场景顺序与预期不符
2. **九宫格位置映射错误**：`buildAssetMapping` 中九宫格位置与场景名称对应关系错误
3. **素材引用ID分配顺序错误**：`assignAssetRefIds` 中 `@图片N` 的分配顺序与���景顺序不一致
4. **历史数据缓存问题**：已有数据被历史记录覆盖，导致编号错乱

---

## 诊断工具

### 1. 命令行诊断脚本

**位置**：`backend/scripts/diagnoseSceneNumbering.ts`

**用法**：
```bash
cd backend
npx ts-node scripts/diagnoseSceneNumbering.ts <projectId> <episode>
```

**示例**：
```bash
npx ts-node scripts/diagnoseSceneNumbering.ts 123 Episode1
```

**输出内容**：
- 原始场景列表顺序及名称
- 九宫格位置映射（位置1-9对应的场景名和角度）
- 角色和场景引用ID分配日志

---

### 2. HTTP诊断接口

**接口地址**：`GET /api/diagnose/scene-numbering`

**请求参数**：
- `projectId` (必填): 项目ID
- `episode` (必填): 剧集名称

**请求示例**：
```bash
curl "http://localhost:3001/api/diagnose/scene-numbering?projectId=123&episode=Episode1"
```

**返回示例**：
```json
{
  "originalScenes": [
    { "position": 1, "id": "scene_01", "name": "古城墙" },
    { "position": 2, "id": "scene_02", "name": "铁匠铺" },
    { "position": 3, "id": "scene_03", "name": "城根战场" }
  ],
  "gridPositions": [
    { "position": 1, "sceneName": "古城墙", "angleDescription": "主视角" },
    { "position": 2, "sceneName": "铁匠铺", "angleDescription": "主视角" },
    { "position": 3, "sceneName": "城根战场", "angleDescription": "主视角" }
  ],
  "characters": [
    { "id": 1, "name": "张三", "asset_ref_id": "@图片1" },
    { "id": 2, "name": "李四", "asset_ref_id": "@图片2" }
  ],
  "scenes": [
    { "id": 1, "name": "场景九宫格", "asset_ref_id": "@图片3" }
  ],
  "message": "诊断成功，详细日志请查看后台控制台"
}
```

---

## 排查步骤

### 步骤1：验证原始场景列表顺序

**SQL查询**：
```sql
SELECT
  jsonb_array_length(scenes_json::jsonb) AS scene_count,
  scenes_json
FROM director_analyses
WHERE project_id = :projectId AND episode = :episode;
```

**检查项**：
- 场景数量是否正确（最多9个）
- 场景顺序是否符合预期
- 场景ID和名称是否完整

**预期结果**：
```json
[
  { "scene_id": "scene_01", "name": "古城墙", "description": "..." },
  { "scene_id": "scene_02", "name": "铁匠铺", "description": "..." },
  { "scene_id": "scene_03", "name": "城根战场", "description": "..." }
]
```

---

### 步骤2：检查九宫格位置映射

**方法**：运行诊断脚本或调用HTTP接口

**检查项**：
- 九宫格位置1-9是否与原始场景顺序一致
- 如果场景数<9，重复场景的角度描述是否正确
- `gridPositions` 数组长度是否为9

**日志示例**（控制台输出）：
```
【buildAssetMapping】原始Scenes顺序:
  位置1: id=scene_01 名称=古城墙
  位置2: id=scene_02 名称=铁匠铺
  位置3: id=scene_03 名称=城根战场

【buildAssetMapping】生成的九宫格映射:
  位置1: 场景名=古城墙, 角度描述=主视角
  位置2: 场景名=铁匠铺, 角度描述=主视角
  位置3: 场景名=城根战场, 角度描述=主视角
  位置4: 场景名=古城墙, 角度描述=左侧视角
  位置5: 场景名=铁匠铺, 角度描述=左侧视角
  位置6: 场景名=城根战场, 角度描述=左侧视角
  位置7: 场景名=古城墙, 角度描述=右侧视角
  位置8: 场景名=铁匠铺, 角度描述=右侧视角
  位置9: 场景名=城根战场, 角度描述=右侧视角
```

---

### 步骤3：验证素材引用ID分配顺序

**SQL查询（角色）**：
```sql
SELECT id, character_id, character_name, asset_ref_id
FROM character_prompts
WHERE project_id = :projectId
ORDER BY id ASC;
```

**SQL查询（场景）**：
```sql
SELECT id, scene_id, scene_name, asset_ref_id
FROM scene_prompts
WHERE project_id = :projectId
ORDER BY id ASC;
```

**检查项**：
- 角色引用ID是否从 `@图片1` 开始连续分配
- 场景引用ID是否紧接角色ID继续分配
- 引用ID与角色/场景顺序是否一致

**日志示例**（控制台输出）：
```
【assignAssetRefIds】开始为角色和场景分配引用ID
分配: 角色 张三 -> @图片1
分配: 角色 李四 -> @图片2
分配: 场景 场景九宫格（共3个场景） -> @图片3
【assignAssetRefIds】完成引用ID分配
```

---

### 步骤4：检查Seedance提示词中的引用

**SQL查询**：
```sql
SELECT
  id,
  episode,
  prompts_json,
  asset_mapping_json
FROM seedance_prompts
WHERE project_id = :projectId AND episode = :episode;
```

**检查项**：
- `asset_mapping_json` 中九宫格的 `gridPositions` 是否正确
- `prompts_json` 中 `@图片N（使用九宫格位置X）` 的位置编号是否与 `gridPositions` 一致
- 所有引用是否都能在 `asset_mapping_json` 中找到对应项

**验证方法**：
1. 从 `asset_mapping_json` 中找到九宫格的 `gridPositions`
2. 在 `prompts_json` 中搜索所有 `@图片` 引用
3. 对于九宫格引用，确认位置编号与 `gridPositions` 中的映射一致

**示例分析**：
```json
// asset_mapping_json
{
  "@图片3": {
    "type": "scene",
    "id": "all_scenes_grid",
    "name": "场景九宫格",
    "gridPositions": [
      { "position": 1, "sceneName": "古城墙", "angleDescription": "主视角" },
      { "position": 2, "sceneName": "铁匠铺", "angleDescription": "主视角" }
    ]
  }
}

// prompts_json 中的引用
"场景参考 @图片3（使用九宫格位置1，即古城墙）" ✅ 正确
"场景参考 @图片3（使用九宫格位置5）" ❌ 错误（位置5不在gridPositions中）
```

---

## 常见��题及解决方案

### 问题1：九宫格位置与原始场景顺序不一致

**原因**：传入 `buildAssetMapping` 的 `originalScenes` 参数顺序错误

**排查**：
1. 检查 `StoryboardController.generateSeedancePrompts` 中传入的 `analysis.scenes_json` 是否正确
2. 确认 `director_analyses` 表中 `scenes_json` 字段的顺序

**解决方案**：
- 如果是数据库数据问题，重新生成导演分析（使用 `force=true` 参数）
- 如果是代码问题，确保传入的是 `analysis.scenes_json` 而不是其他处理过的数组

---

### 问题2：角色和场景引用ID分配不连续

**原因**：
1. 多次调用 `assignAssetRefIds` 导致ID重复分配
2. 历史数据未清理，新旧数据混合

**排查**：
1. 查询数据库中 `character_prompts` 和 `scene_prompts` 的 `asset_ref_id` 字段
2. 检查是否有重复的引用ID或跳号

**解决方案**：
```sql
-- 清空项目所有生成数据
DELETE FROM character_prompts WHERE project_id = :projectId;
DELETE FROM scene_prompts WHERE project_id = :projectId;
DELETE FROM seedance_prompts WHERE project_id = :projectId;
-- 重新生成服化道和分镜
```

---

### 问题3：Seedance提示词中位置编号猜测错误

**原因**：AI生成提示词时，素材清单中的九宫格布局表不完整或不清晰

**排查**：
1. 查看 `buildSeedanceSystemPrompt` 生成的系统提示词
2. 确认素材清单中是否包含完整的九宫格布局表

**解决方案**：
- 确保 `gridPositions` 正确传递到 `buildSeedanceSystemPrompt`
- 增强系统提示词中的布局表展示（已在最新代码中实现）
- 重新生成Seedance提示词（使用 `force=true` 参数）

---

### 问题4：场景数量超过9个

**原因**：导演分析中生成的场景数量超过九宫格最大支持数量

**排查**：
```sql
SELECT jsonb_array_length(scenes_json::jsonb) AS scene_count
FROM director_analyses
WHERE project_id = :projectId AND episode = :episode;
```

**解决方案**：
- 在导演分析阶段精简场景，合并相似场景
- 或修改代码支持更大的宫格布局（如4×4）

---

## 日志级别设置

为了获得详细的诊断日志，请确保后端日志级别设置为 `DEBUG` 或 `INFO`。

**检查日志**：
```bash
# PM2日志
pm2 logs dazzling-star-backend --lines 200

# 实时日志
pm2 logs dazzling-star-backend --raw
```

**关键日志标识**：
- `【buildAssetMapping】`：场景映射相关日志
- `【assignAssetRefIds】`：引用ID分配相关日志

---

## 快速修复流程

如果确认是数据问题，按以下步骤快速修复：

```bash
# 1. 清空项目生成数据
curl -X DELETE "http://localhost:3001/api/storyboard/projects/:projectId/generated-data" \
  -H "Authorization: Bearer YOUR_TOKEN"

# 2. 重新生成导演分析
curl -X POST "http://localhost:3001/api/storyboard/projects/:projectId/director-analysis?force=true" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"episode": "Episode1"}'

# 3. 重新生成服化道设计
curl -X POST "http://localhost:3001/api/storyboard/projects/:projectId/art-design?force=true" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"episode": "Episode1"}'

# 4. 重新生成Seedance提示词
curl -X POST "http://localhost:3001/api/storyboard/projects/:projectId/seedance-prompts?force=true" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"episode": "Episode1"}'

# 5. 运行诊断验证
curl "http://localhost:3001/api/diagnose/scene-numbering?projectId=:projectId&episode=Episode1"
```

---

## 联系支持

如果以上方法仍无法解决问题，请提供以下信息：

1. 项目ID和剧集名称
2. 诊断接口返回的完整JSON
3. 后端日志中包含 `【buildAssetMapping】` 和 `【assignAssetRefIds】` 的日志片段
4. 数据库查询结果（原始场景列表、角色/场景提示词）

---

**文档版本**：v1.0
**更新日期**：2026-04-01
**维护者**：AI短剧工作站开发团队
