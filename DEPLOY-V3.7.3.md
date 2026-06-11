# 炫彩智星 v3.7.3 部署说明（宝塔面板版）

**版本**：v3.7.3
**更新日期**：2026-03-13
**更新内容**：Seedance 2.0 分镜编写改为多片段生成
**部署方式**：宝塔面板图形界面操作

---

## 📦 打包文件

本次更新包含2个压缩包：

1. **backend-v3.7.3-update.tar.gz**（12KB）- 后端代码更新
2. **frontend-v3.7.3-update.tar.gz**（14KB）- 前端代码更新

---

## 🚀 部署步骤

### 一、上传文件到服务器

1. 打开宝塔面板，登录后台
2. 点击左侧菜单「文件」
3. 导航到 `/tmp` 目录
4. 点击「上传」按钮
5. 选择本地的两个压缩包文件上传：
   - `backend-v3.7.3-update.tar.gz`
   - `frontend-v3.7.3-update.tar.gz`

---

### 二、备份现有代码

#### 备份后端代码：

1. 在文件管理器中，导航到 `/www/wwwroot/dazzling-star/backend/src/`
2. 勾选 `src` 文件夹
3. 点击「压缩」按钮
4. 选择压缩格式为 `.tar.gz`
5. 文件名填写：`backup-backend-当前日期时间.tar.gz`
6. 压缩完成后，建议下载到本地保存

#### 备份前端代码：

1. 在文件管理器中，导航到 `/www/wwwroot/juxian12345.cn/`
2. 勾选 `services` 和 `components` 文件夹
3. 点击「压缩」按钮
4. 文件名填写：`backup-frontend-当前日期时间.tar.gz`
5. 压缩完成后，建议下载到本地保存

---

### 三、解压并部署后端

#### 1. 解压后端更新包：

1. 在文件管理器中，导航到 `/tmp/` 目录
2. 找到 `backend-v3.7.3-update.tar.gz` 文件
3. 右键点击文件，选择「解压」
4. 解压到：`/www/wwwroot/dazzling-star/`
5. 点击「确定」解压

#### 2. 检查文件是否正确解压：

1. 导航到 `/www/wwwroot/dazzling-star/backend/src/models/`
2. 确认看到 `storyboard-types.ts` 文件（文件大小应该有变化）
3. 导航到 `/www/wwwroot/dazzling-star/backend/src/services/`
4. 确认看到：
   - `SeedancePromptService.ts`（文件较大，约16KB）
   - `kegeaiService.ts`（文件名小写）
5. 导航到 `/www/wwwroot/dazzling-star/backend/src/models/`
6. 确认看到 `SeedancePromptModel.ts`

#### 3. 编译后端代码：

1. 点击左侧菜单「终端」
2. 输入命令并回车：
   ```bash
   cd /www/wwwroot/dazzling-star/backend
   npm run build
   ```
3. 等待编译完成（约10-30秒）
4. 看到类似 "Build successful" 或 "Compiled successfully" 的提示即成功

#### 4. 检查编译结果：

1. 返回文件管理器
2. 导航到 `/www/wwwroot/dazzling-star/backend/dist/services/`
3. 确认看到 `SeedancePromptService.js` 文件（编译后的代码）

---

### 四、解压并部署前端

#### 1. 解压前端更新包：

1. 在文件管理器中，导航到 `/tmp/` 目录
2. 找到 `frontend-v3.7.3-update.tar.gz` 文件
3. 右键点击文件，选择「解压」
4. 解压到：`/www/wwwroot/dazzling-star/`
5. 点击「确定」解压

#### 2. 检查文件是否正确解压：

1. 导航到 `/www/wwwroot/dazzling-star/services/`
2. 确认看到 `storyboardService.ts` 文件
3. 导航到 `/www/wwwroot/dazzling-star/components/`
4. 确认看到 `StoryboardChatWindowV2.tsx` 文件（文件较大，约40KB）

#### 3. 编译前端代码：

1. 点击左侧菜单「终端」
2. 输入命令并回车：
   ```bash
   cd /www/wwwroot/dazzling-star
   npm run build
   ```
3. 等待编译完成（约1-3分钟）
4. 看到 "Build complete" 或 "dist" 目录生成提示即成功

#### 4. 检查编译结果：

1. 返回文件管理器
2. 导航到 `/www/wwwroot/dazzling-star/dist/`
3. 确认看到：
   - `index.html` 文件
   - `assets/` 文件夹

#### 5. 部署到生产环境：

⚠️ **重要**：需要将 `dist/` 文件夹**内的所有文件**（不是 dist 文件夹本身）复制到前端部署目录

1. 在文件管理器中，进入 `/www/wwwroot/dazzling-star/dist/` 目录
2. 按 `Ctrl+A` 全选所有文件（包括 index.html 和 assets 文件夹）
3. 点击「复制」按钮
4. 导航到 `/www/wwwroot/juxian12345.cn/` 目录
5. 点击「粘贴」按钮
6. 如果提示文件已存在，选择「覆盖」

#### 6. 验证前端部署：

1. 在文件管理器中，导航到 `/www/wwwroot/juxian12345.cn/`
2. 确认**根目录**下直接看到：
   - `index.html` 文件
   - `assets/` 文件夹
3. ⚠️ 如果看到的是 `dist/` 文件夹，说明部署错误，需要将 `dist/` 内的文件移出来

---

### 五、重启服务

#### 1. 重启后端服务（PM2）：

1. 点击左侧菜单「软件商店」
2. 找到并点击「PM2管理器」
3. 在项目列表中找到 `dazzling-star-backend`
4. 点击「重启」按钮
5. 等待状态变为「运行中」（绿色）

#### 2. 重启Nginx（如果有）：

1. 点击左侧菜单「软件商店」
2. 找到「Nginx」
3. 点击「重载配置」或「重启」按钮

---

### 六、验证部署

#### 1. 检查后端服务：

1. 在PM2管理器中，点击 `dazzling-star-backend` 的「日志」按钮
2. 查看最新日志，确认没有报错信息
3. 看到类似 "Server started on port 3001" 的日志即正常

#### 2. 检查前端页面：

1. 打开浏览器，访问：`http://juxian12345.cn/`
2. 页面能正常加载
3. 按 `F12` 打开开发者工具，查看 Console 面板
4. 确认没有红色错误信息

#### 3. 测试Seedance功能：

1. 在前端页面中，打开 Storyboard 对话窗口
2. 创建一个新项目或加载现有项目
3. 完成「阶段一：导演分析」和「阶段二：服化道设计」
4. 执行「阶段三：分镜编写」
5. 查看生成结果，应该看到：
   ```
   Seedance 提示词 (X 个节拍)
     └─ 节拍 1 (3 个片段)  ← 注意这里显示片段数量
         ├─ 片段 1: [提示词内容]
         ├─ 片段 2: [提示词内容]
         └─ 片段 3: [提示词内容]
   ```

#### 4. 清理临时文件：

1. 在文件管理器中，导航到 `/tmp/` 目录
2. 删除：
   - `backend-v3.7.3-update.tar.gz`
   - `frontend-v3.7.3-update.tar.gz`

---

## ✅ 完整功能验证步骤

### 验证一：数据库数据检查（可选）

如果您想确认数据结构是否正确更新：

1. 点击宝塔面板左侧菜单「数据库」
2. 找到项目使用的数据库，点击「管理」
3. 进入 phpMyAdmin 或数据库管理工具
4. 找到 `seedance_prompts` 表
5. 查看表结构，确认 `prompts_json` 字段类型为 `JSONB`
6. 查看已有数据，`prompts_json` 字段应该包含 `beatIndex` 和 `segments` 结构

### 验证二：前端界面测试

1. **打开前端页面**
   - 访问：`http://juxian12345.cn/`
   - 登录系统

2. **打开 Storyboard 对话窗口**
   - 点击界面上的 Storyboard 功能入口

3. **测试完整流程**

   **方案A：创建新项目测试**
   - 点击「新建项目」
   - 填写项目名称、视觉风格、目标媒介等信息
   - 输入剧本内容
   - 点击「创建项目」

   **方案B：加载现有项目测试**
   - 点击「项目列表」
   - 选择一个现有项目加载

4. **执行三阶段流程**

   - **阶段一：导演分析**
     - 点击「开始导演分析」按钮
     - 等待生成完成（约30秒-1分钟）
     - 查看分析结果

   - **阶段二：服化道设计**
     - 点击「开始服化道设计」按钮
     - 等待生成完成（约1-2分钟）
     - 查看人物设定和场景设定

   - **阶段三：分镜编写**（重点测试）
     - 点击「开始分镜编写」按钮
     - 等待生成完成（约2-3分钟）
     - **⚠️ 关键验证点**：展开 "Seedance 提示词"

5. **验证新功能：多片段显示**

   **预期看到的界面效果**：
   ```
   Seedance 提示词 (10 个节拍)  ← 显示总节拍数

     └─ 节拍 1 (3 个片段)  ← 显示片段数量（这是v3.7.3的新功能）
         ├─ 片段 1:
         │   [第一段提示词内容，包含@引用、镜头描述等]
         ├─ 片段 2:
         │   [第二段提示词内容，可能包含对白]
         └─ 片段 3:
             [第三段提示词内容，镜头收尾]

     └─ 节拍 2 (4 个片段)  ← AI根据复杂度自动决定片段数
         ├─ 片段 1: [提示词内容]
         ├─ 片段 2: [提示词内容]
         ├─ 片段 3: [提示词内容]
         └─ 片段 4: [提示词内容]

     └─ 节拍 3 (3 个片段)
         ...
   ```

   **✅ 成功标志**：
   - 每个节拍旁边显示「(X 个片段)」
   - 点击节拍可以展开，看到多个片段
   - 每个片段有独立的提示词内容
   - 片段数量在 3-N 之间（AI智能决定）

   **❌ 失败标志（说明部署有问题）**：
   - 节拍旁边没有显示片段数量
   - 点击节拍只看到一条提示词（旧版本格式）
   - 界面报错或显示异常

### 验证三：后端日志检查

1. 在宝塔面板中，进入「软件商店」→「PM2管理器」
2. 点击 `dazzling-star-backend` 的「日志」按钮
3. 查看最新的生成日志，应该看到类似：
   ```
   [片段解析] 成功解析了 3 个提示词片段
   [片段解析] 成功解析了 4 个提示词片段
   ```
   或（如果是Mock模式）：
   ```
   [Mock模式] 节拍 beat_01 生成了 3 个片段
   ```

4. 确认没有报错信息，比如：
   - ❌ `AI 返回的数据不是数组格式`
   - ❌ `片段 X 缺少 prompt 字段`

---

## 🔧 核心变更说明

### 数据结构变更

**旧版本（v3.7.2）**：
```json
{
  "beat_id": "beat_01",
  "prompt_text": "单个提示词",
  "asset_refs": ["@图片1"],
  "duration_seconds": 10,
  "beat_count": 4
}
```

**新版本（v3.7.3）**：
```json
{
  "beatIndex": 1,
  "segments": [
    {"segmentIndex": 1, "prompt": "第一段提示词"},
    {"segmentIndex": 2, "prompt": "第二段提示词"},
    {"segmentIndex": 3, "prompt": "第三段提示词"}
  ]
}
```

### AI 生成逻辑

- **智能拆分**：AI 根据剧情密度、动作数量、情绪转折自动拆分为 3-N 个片段
- **对白智能嵌入**：AI 自动判断每句对白应该出现在哪个片段
- **镜头衔接设计**：AI 自动设计每段镜头类型和切换逻辑

---

## 📋 修改的文件清单

### 后端（5个文件）

1. `backend/src/models/storyboard-types.ts`
   - 更新 `SeedancePrompt` 接口
   - 新增 `SeedancePromptSegment` 接口

2. `backend/src/services/SeedancePromptService.ts`
   - 重写 `generatePrompts` 方法
   - 新增 `generateBeatSegmentsAI` 方法
   - 新增 `generateBeatSegmentsMock` 方法
   - 更新系统提示词和用户提示词
   - 新增 `parseSeedanceSegments` 方法

3. `backend/src/services/kegeaiService.ts`
   - 文件名从 `KegeAIService.ts` 改为 `kegeaiService.ts`（保证令牌池正常使用）

4. `backend/src/models/SeedancePromptModel.ts`
   - 更新 `create` 方法适配新数据结构
   - 更新 `update` 方法适配新数据结构

5. `backend/src/database/migrations/002_add_storyboard_tables.sql`
   - 更新 `prompts_json` 字段注释

### 前端（2个文件）

1. `services/storyboardService.ts`
   - 更新 `SeedancePrompt` 接口
   - 新增 `SeedancePromptSegment` 接口

2. `components/StoryboardChatWindowV2.tsx`
   - 更新提示词展示逻辑，支持多片段展示
   - 修复 `asset_mapping_json` 字段获取逻辑

---

## 🔄 回滚方案（宝塔面板操作）

如果部署后出现问题，可以快速回滚到之前的版本：

### 方案一：使用宝塔备份文件回滚

#### 回滚后端：

1. 在宝塔面板中，点击左侧菜单「文件」
2. 导航到 `/www/wwwroot/dazzling-star/`
3. 找到之前备份的 `backup-backend-日期时间.tar.gz` 文件
4. 右键点击备份文件，选择「解压」
5. 解压到：`/www/wwwroot/dazzling-star/`
6. 如果提示覆盖，选择「全部覆盖」
7. 点击左侧菜单「终端」
8. 输入命令重新编译后端：
   ```bash
   cd /www/wwwroot/dazzling-star/backend
   npm run build
   ```
9. 进入「软件商店」→「PM2管理器」
10. 重启 `dazzling-star-backend`

#### 回滚前端：

1. 在宝塔面板中，点击左侧菜单「文件」
2. 导航到备份文件所在位置
3. 找到 `backup-frontend-日期时间.tar.gz` 文件
4. 右键点击备份文件，选择「解压」
5. 解压到：`/www/wwwroot/juxian12345.cn/`
6. 如果提示覆盖，选择「全部覆盖」
7. 点击左侧菜单「终端」
8. 输入命令重新编译前端：
   ```bash
   cd /www/wwwroot/dazzling-star
   npm run build
   ```
9. 将编译后的文件复制到生产目录：
   - 打开文件管理器，导航到 `/www/wwwroot/dazzling-star/dist/`
   - 全选所有文件
   - 点击「复制」
   - 导航到 `/www/wwwroot/juxian12345.cn/`
   - 点击「粘贴」，选择「覆盖」
10. 进入「软件商店」→「Nginx」，点击「重载配置」

### 方案二：使用宝塔快照回滚（如果有快照）

1. 点击左侧菜单「计划任务」
2. 查看是否有自动备份任务
3. 如果有，点击「备份列表」
4. 找到部署前的备份快照
5. 点击「恢复」按钮
6. 等待恢复完成

### 验证回滚结果：

1. 访问前端页面：`http://juxian12345.cn/`
2. 测试 Seedance 分镜编写功能
3. 查看生成结果，应该恢复为旧版本格式（每个节拍只有一条提示词）
4. 检查PM2日志，确认后端服务正常运行

---

## ⚠️ 注意事项

1. **数据兼容性**：
   - 新版本使用新的数据结构（`beatIndex` + `segments` 数组）
   - 旧数据可能无法正常显示（会显示为空或报错）
   - 建议测试时使用新创建的项目，或者重新生成分镜

2. **性能影响**：
   - AI 生成多个片段会增加生成时间（从约2分钟增加到3-4分钟）
   - 点数消耗不变（仍为 节拍数 × 50点）
   - 但生成的视频数量会增加（原来10个节拍生成10个视频，现在可能生成30-40个视频片段）

3. **调试日志关键词**：
   - **后端日志**（在PM2管理器中查看）：
     - `[片段解析] 成功解析了 X 个提示词片段` - AI模式成功
     - `[Mock模式] 节拍 XXX 生成了 X 个片段` - Mock模式（AI服务不可用时）
     - `[警告] AI 只返回了 X 个片段` - AI返回片段数不足，已自动补充

   - **前端控制台**（浏览器 F12）：
     - `[渲染错误] 节拍 #X 渲染失败` - 前端渲染出错
     - `节拍` - 相关调试信息

4. **文件上传限制**：
   - 如果在宝塔面板上传文件时提示文件过大，可以：
     - 点击宝塔面板「设置」→「上传设置」
     - 调整「文件上传大小限制」（建议至少100MB）
     - 或者使用 FTP/SFTP 工具上传

5. **编译时间**：
   - 后端编译通常需要 10-30秒
   - 前端编译可能需要 1-3分钟
   - 如果超过5分钟未完成，可能是依赖包缺失，需要先运行 `npm install`

6. **浏览器缓存**：
   - 部署前端后，如果界面没有变化，可能是浏览器缓存
   - 解决方法：按 `Ctrl+Shift+R`（Windows）或 `Cmd+Shift+R`（Mac）强制刷新

---

## 📞 技术支持与故障排查

### 常见问题排查

#### 问题1：前端页面空白或报错

**排查步骤**：

1. 打开浏览器开发者工具（F12）
2. 查看 Console 面板，记录错误信息
3. 检查 Network 面板，确认资源是否加载成功
4. 在宝塔面板「文件」中，检查 `/www/wwwroot/juxian12345.cn/` 目录：
   - 确认 `index.html` 在根目录（不是在 dist/ 文件夹里）
   - 确认 `assets/` 文件夹存在且有内容
5. 如果文件结构正确但仍报错，可能是编译失败，重新执行「四、解压并部署前端」的步骤

#### 问题2：后端服务启动失败

**排查步骤**：

1. 在宝塔面板中，进入「软件商店」→「PM2管理器」
2. 点击 `dazzling-star-backend` 的「日志」按钮
3. 查看错误信息，常见原因：
   - **端口被占用**：提示 `port 3001 already in use`
     - 解决：在终端运行 `lsof -i:3001`，找到占用进程并关闭
   - **依赖包缺失**：提示 `Cannot find module 'xxx'`
     - 解决：在终端运行 `cd /www/wwwroot/dazzling-star/backend && npm install`
   - **编译失败**：提示 `dist/xxx.js not found`
     - 解决：重新运行 `npm run build`

#### 问题3：Seedance 生成时报错

**排查步骤**：

1. 查看PM2后端日志，记录错误信息
2. 常见错误：
   - **AI 返回格式错误**：
     - 错误信息：`AI 返回的数据不是数组格式`
     - 原因：KegeAI 服务返回格式异常
     - 解决：等待几分钟后重试，或联系 KegeAI 技术支持

   - **令牌池错误**：
     - 错误信息：`kegeaiService is not defined` 或 `Token pool error`
     - 原因：`kegeaiService.ts` 文件名错误或未正确编译
     - 解决：检查 `/www/wwwroot/dazzling-star/backend/src/services/` 目录，确认文件名为 `kegeaiService.ts`（全小写）

   - **数据库连接错误**：
     - 错误信息：`connect ECONNREFUSED` 或 `database connection failed`
     - 解决：在宝塔面板检查 PostgreSQL 服务是否运行

#### 问题4：生成的提示词片段数量不对

**现象**：
- 前端显示每个节拍只有 1 个片段（应该是 3-N 个）
- 或者显示格式异常

**排查步骤**：

1. 检查前端代码是否正确部署：
   - 在宝塔面板「文件」中，查看 `/www/wwwroot/dazzling-star/components/StoryboardChatWindowV2.tsx`
   - 文件大小应该约 40KB（如果只有20-30KB，说明是旧版本）
   - 检查文件修改时间，应该是部署时间

2. 检查后端代码是否正确编译：
   - 在宝塔面板「文件」中，查看 `/www/wwwroot/dazzling-star/backend/dist/services/SeedancePromptService.js`
   - 文件大小应该约 16KB
   - 检查文件修改时间，应该是编译时间

3. 如果文件都正确，可能是浏览器缓存：
   - 按 `Ctrl+Shift+R` 强制刷新页面

### 获取帮助

如果以上排查步骤无法解决问题：

1. **收集信息**：
   - 后端日志（PM2管理器中复制最新50行）
   - 前端控制台错误信息（F12 Console 截图）
   - 数据库表结构（`seedance_prompts` 表的 `prompts_json` 字段内容示例）

2. **检查清单**：
   - [ ] 后端编译成功（`backend/dist/services/SeedancePromptService.js` 存在且文件大小约16KB）
   - [ ] 前端编译成功（`dist/` 目录有 `index.html` 和 `assets/` 文件夹）
   - [ ] 前端正确部署（`/www/wwwroot/juxian12345.cn/` 根目录有 `index.html`）
   - [ ] PM2服务运行中（`dazzling-star-backend` 状态为绿色）
   - [ ] 浏览器已强制刷新（`Ctrl+Shift+R`）

3. **日志示例**（提供给技术支持时使用）：
   ```
   【后端日志】
   [2026-03-13 14:30:15] [片段解析] 成功解析了 3 个提示词片段
   [2026-03-13 14:30:16] ✅ Seedance 提示词完成

   【前端控制台】
   [StoryboardV2 数据] seedancePrompts 已更新: {...}
   [StoryboardV2 数据] prompts_json 长度: 10
   ```

---

## 📂 服务器目录结构说明

```
/www/wwwroot/
├── dazzling-star/                    # 项目开发目录
│   ├── backend/                      # 后端代码
│   │   ├── src/                      # 源代码（本次更新的文件在这里）
│   │   └── dist/                     # 编译后的代码（后端运行目录）
│   ├── services/                     # 前端服务层（本次更新的文件）
│   ├── components/                   # 前端组件（本次更新的文件）
│   ├── dist/                         # 前端编译输出目录
│   └── server/                       # 上传服务器
│       └── upload-server.cjs         # Volcano 代理服务（端口3002）
│
├── juxian12345.cn/                   # 前端生产部署目录
│   ├── index.html                    # 前端入口（从 dist/ 复制）
│   ├── assets/                       # 前端资源（从 dist/assets/ 复制）
│   ├── services/                     # 前端服务
│   └── components/                   # 前端组件
│
└── uploads/                          # 上传文件存储目录
    └── images/                       # 图片存储
```

**部署流程说明**：
1. **源码解压**：tar.gz 文件解压到 `/www/wwwroot/dazzling-star/`
2. **编译代码**：
   - 后端：在 `backend/` 目录执行 `npm run build`，输出到 `backend/dist/`
   - 前端：在项目根目录执行 `npm run build`，输出到 `dist/`
3. **部署生产**：
   - 后端：编译后的代码在 `backend/dist/`，PM2 直接运行
   - 前端：将 `dist/*` 复制到 `/www/wwwroot/juxian12345.cn/`（⚠️ 不是复制 dist 文件夹，是文件夹内的内容）

---

## ✅ 快速部署检查清单

部署前后可以使用此清单逐项确认：

### 部署前准备
- [ ] 已在本地生成两个更新包：
  - `backend-v3.7.3-update.tar.gz` (12KB)
  - `frontend-v3.7.3-update.tar.gz` (14KB)
- [ ] 已登录宝塔面板
- [ ] 已备份现有代码（后端 `backend/src/` 和前端 `services/`、`components/`）

### 后端部署检查
- [ ] 上传 `backend-v3.7.3-update.tar.gz` 到 `/tmp/`
- [ ] 解压到 `/www/wwwroot/dazzling-star/`
- [ ] 确认文件解压正确：
  - `/www/wwwroot/dazzling-star/backend/src/models/storyboard-types.ts`
  - `/www/wwwroot/dazzling-star/backend/src/services/SeedancePromptService.ts` (约16KB)
  - `/www/wwwroot/dazzling-star/backend/src/services/kegeaiService.ts`（文件名小写）
  - `/www/wwwroot/dazzling-star/backend/src/models/SeedancePromptModel.ts`
- [ ] 编译后端：`cd /www/wwwroot/dazzling-star/backend && npm run build`
- [ ] 确认编译成功：`/www/wwwroot/dazzling-star/backend/dist/services/SeedancePromptService.js` 存在
- [ ] 重启 PM2 服务：`dazzling-star-backend`
- [ ] PM2 状态显示「运行中」（绿色）

### 前端部署检查
- [ ] 上传 `frontend-v3.7.3-update.tar.gz` 到 `/tmp/`
- [ ] 解压到 `/www/wwwroot/dazzling-star/`
- [ ] 确认文件解压正确：
  - `/www/wwwroot/dazzling-star/services/storyboardService.ts`
  - `/www/wwwroot/dazzling-star/components/StoryboardChatWindowV2.tsx` (约40KB)
- [ ] 编译前端：`cd /www/wwwroot/dazzling-star && npm run build`
- [ ] 确认编译成功：`/www/wwwroot/dazzling-star/dist/` 目录包含 `index.html` 和 `assets/`
- [ ] 复制到生产目录：将 `dist/*` 全部内容复制到 `/www/wwwroot/juxian12345.cn/`
- [ ] 确认部署正确：`/www/wwwroot/juxian12345.cn/index.html` 和 `/www/wwwroot/juxian12345.cn/assets/` 在根目录
- [ ] 重载 Nginx 配置

### 功能验证检查
- [ ] 访问前端页面：`http://juxian12345.cn/` 能正常加载
- [ ] 浏览器控制台（F12）无红色错误
- [ ] 打开 Storyboard 对话窗口
- [ ] 创建新项目或加载现有项目
- [ ] 执行阶段三「分镜编写」
- [ ] 查看生成结果，每个节拍显示「(X 个片段)」格式
- [ ] 展开节拍，看到多个独立片段
- [ ] 查看PM2日志，看到 `[片段解析]` 或 `[Mock模式]` 成功信息

### 清理工作
- [ ] 删除 `/tmp/backend-v3.7.3-update.tar.gz`
- [ ] 删除 `/tmp/frontend-v3.7.3-update.tar.gz`
- [ ] 将备份文件下载到本地保存（可选）

---

🎉 **部署完成！**

如有问题，请参考「技术支持与故障排查」章节。
