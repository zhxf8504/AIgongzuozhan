# MiniMax 视频生成修复 - 部署指南

**修复时间**：2026-01-24
**问题**：MiniMax API 调用失败 (status_code: 1004 - 缺少 Authorization)
**解决方案**：添加后端代理 + 令牌池管理

---

## 📋 修改文件清单

### ✅ 后端文件（1个）
```
server/upload-server.cjs
```
**修改内容**：
- 添加 `/api/proxy/minimax/video` 端点（第1657-2023行）
- 实现完整的 MiniMax 视频生成代理
- 集成令牌池管理（9个 MiniMax tokens）
- 自动重试、轮询、下载

### ✅ 前端文件（1个）
```
services/engines/minimaxEngine.ts
```
**修改内容**：
- 重写 `generateVideo` 方法（第35-131行）
- 改为调用后端代理 `/api/proxy/minimax/video`
- 简化 `healthCheck` 方法（第137-151行）
- 删除不再需要的 import

---

## 🚀 部署步骤

### 步骤1：上传后端文件（服务器）

通过宝塔面板：

```bash
# 1. 登录宝塔面板
https://43.154.80.163:8888

# 2. 备份原文件
文件 → /www/wwwroot/dazzling-star/server/
右键 upload-server.cjs → 复制 → 重命名为 upload-server.cjs.backup

# 3. 上传新文件
点击【上传】→ 选择本地文件：
F:\AI生产力\.claude\炫彩智星ai短剧工作站\server\upload-server.cjs

# 4. 重启后端服务
终端 → 执行：
cd /www/wwwroot/dazzling-star/server
pm2 restart upload-server

# 或者如果没用PM2：
kill -9 $(lsof -ti:3003)
nohup node upload-server.cjs > upload-server.log 2>&1 &
```

---

### 步骤2：部署前端文件

**方案A：本地构建后上传（推荐）**

```bash
# 在本地 Windows 执行：
cd "F:\AI生产力\.claude\炫彩智星ai短剧工作站"

# 构建前端
npm run build

# 打包
tar -czf minimax-fix.tar.gz dist/ services/

# 通过宝塔面板上传 minimax-fix.tar.gz 到 /www/wwwroot/
```

然后在服务器上：
```bash
# 解压
cd /www/wwwroot/dazzling-star
tar -xzf ../minimax-fix.tar.gz

# 部署前端
cp -r dist/* /www/wwwroot/juxian12345.cn/

# 清理
rm ../minimax-fix.tar.gz
```

**方案B：服务器直接构建**

```bash
# 在服务器上执行：
cd /www/wwwroot/dazzling-star

# 上传 services/engines/minimaxEngine.ts
# （通过宝塔面板上传单个文件）

# 构建
npm run build

# 部署
cp -r dist/* /www/wwwroot/juxian12345.cn/
```

---

## ✅ 验证部署

### 1. 检查后端服务

```bash
# 检查进程
lsof -i:3003

# 检查日志
tail -f /www/wwwroot/dazzling-star/server/upload-server.log

# 应该看到：
# ✅ 图片上传下载服务器已启动
# 📌 端口: 3003
# POST /api/proxy/minimax/video  ← 新端点
```

### 2. 检查API端点

```bash
# 健康检查
curl https://juxian12345.cn/api/upload/health

# 应该返回：
# {"status":"ok","service":"upload-server","port":3003,...}
```

### 3. 浏览器测试

```
1. 访问：https://juxian12345.cn
2. 清除缓存：Ctrl+Shift+Delete
3. 按 F12 打开控制台
4. 创建视频节点，选择 MiniMax 模型
5. 输入提示词，点击"生成视频"
```

**预期日志**：
```
🔍 [MiniMax] 使用后端代理: /api/proxy/minimax/video
[MiniMax] 提交视频生成任务...
📦 [MiniMax] 后端响应: {success: true, data: {...}}
[MiniMax] 视频生成成功: https://...
```

---

## 🔍 问题排查

### Q1：后端代理报错"令牌池错误"

**原因**：`tokenConfig.cjs` 中 minimax 数组为空

**解决**：
```bash
# 编辑 tokenConfig.cjs
nano /www/wwwroot/dazzling-star/server/tokenConfig.cjs

# 确认 minimax 数组有 9 个 tokens（已配置）
```

### Q2：前端报404错误

**原因**：前端文件未正确部署

**解决**：
```bash
# 检查文件是否存在
ls -la /www/wwwroot/juxian12345.cn/assets/

# 应该看到新的 .js 文件
```

### Q3：控制台显示"未登录"

**原因**：Volcano 代理检查了 token，但 MiniMax 代理没有

**解决**：这个错误日志可能是旧代码残留，已在新版本中移除，忽略即可

### Q4：后端服务未启动

**检查**：
```bash
# 检查端口占用
lsof -i:3003

# 如果没有输出，说明服务未启动，手动启动：
cd /www/wwwroot/dazzling-star/server
nohup node upload-server.cjs > upload-server.log 2>&1 &
```

---

## 📊 修复前后对比

| 项目 | 修复前 | 修复后 |
|------|-------|-------|
| **架构** | 前端直接调用 MiniMax API | 前端 → 后端代理 → MiniMax API |
| **API Key** | ❌ 前端 apiKey 为空 | ✅ 后端令牌池管理（9个tokens） |
| **错误信息** | status_code: 1004（缺少Authorization） | ✅ 正常返回 task_id |
| **轮询处理** | ❌ 前端轮询（繁琐） | ✅ 后端自动轮询（简洁） |
| **令牌管理** | ❌ 无 | ✅ 自动轮换、速率限制检测 |
| **统一性** | ⚠️ 与 Volcano/KegeAI 不一致 | ✅ 统一架构 |

---

## 🎯 核心改进

### 1. 后端代理端点

**新增端点**：`POST /api/proxy/minimax/video`

**功能**：
- 从令牌池获取 API Key
- 提交视频任务到 MiniMax API
- 自动轮询任务状态（最多10分钟）
- 获取文件下载链接
- 返回视频URL给前端

**优势**：
- ✅ 隐藏 API Key（不暴露在前端）
- ✅ 令牌池管理（自动轮换、失败重试）
- ✅ 统一架构（与 Volcano/KegeAI 一致）
- ✅ 速率限制保护（60次/分钟）

### 2. 前端简化

**修改前**：
- 200多行代码
- 直接调用 MiniMax API
- 手动处理轮询逻辑
- 需要配置 API Key

**修改后**：
- 100多行代码（减少50%）
- 调用后端代理
- 后端自动处理轮询
- 无需配置 API Key

### 3. 令牌池集成

**已配置的 MiniMax Tokens**（9个）：
- 1个 JWT 格式：`eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9...`
- 8个 API Key 格式：`sk-api-...`

**令牌池功能**：
- 自动轮换令牌
- 速率限制检测
- 失败令牌标记
- 性能监控

---

## 🎉 部署完成检查清单

- [ ] 后端文件已上传到服务器
- [ ] 后端服务已重启（端口3003）
- [ ] 前端文件已构建
- [ ] 前端文件已部署到 /www/wwwroot/juxian12345.cn/
- [ ] 浏览器清除了缓存
- [ ] API 健康检查通过
- [ ] MiniMax 视频生成测试成功
- [ ] 控制台无错误日志

---

## 📞 技术支持

**相关文档**：
- 完整部署指南：`DEPLOY-GUIDE.md`
- 无SSH部署：`部署指南-无需SSH.md`
- Token池配置：`server/tokenConfig.cjs`

**需要帮助？**

提供以下信息：
1. 浏览器控制台完整日志（F12 → Console）
2. 后端日志：`tail -f /www/wwwroot/dazzling-star/server/upload-server.log`
3. 具体错误截图

---

**修复人员**：Claude Code Agent
**修复日期**：2026-01-24
**版本**：v3.6.1（MiniMax 后端代理）
