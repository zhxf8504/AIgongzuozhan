# 🚀 炫彩智星AI短剧工作站 - 部署指南

**版本：v3.4.0（含云端渲染系统）**
**更新日期：2026-01-18**

---

## 📋 目录

1. [云端渲染系统部署](#云端渲染系统部署)
2. [原有系统部署](#原有系统部署)

---

## 云端渲染系统部署

### 🎯 v3.4.0 新增功能

v3.4.0 版本新增了完整的云端渲染系统，支持细节重绘节点通过 RunningHub + ComfyUI 进行云端图像处理。

### 系统要求

- Node.js 18.x+
- PostgreSQL 14.x+
- 腾讯云 COS 账号
- RunningHub 账号

### 快速开始

#### 1. 环境准备

```bash
# 1. 安装 PostgreSQL（如果未安装）
# Windows: https://www.postgresql.org/download/windows/
# macOS: brew install postgresql@14
# Linux: sudo apt install postgresql

# 2. 创建数据库
psql -U postgres
CREATE DATABASE dazzling_star;
\q

# 3. 初始化数据库表
cd database
psql -U postgres -d dazzling_star -f render_tasks.sql
cd ..
```

#### 2. 配置环境变量

编辑项目根目录的 `.env` 文件，添加以下配置：

```env
# ==================== 云端渲染系统配置 ====================

# 数据库连接
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/dazzling_star

# 腾讯云 COS（在控制台获取：https://console.cloud.tencent.com/cam/capi）
COS_SECRET_ID=your_secret_id
COS_SECRET_KEY=your_secret_key
COS_BUCKET=your-bucket-name
COS_REGION=ap-guangzhou

# RunningHub（在 RunningHub 控制台获取）
RUNNINGHUB_API_KEY=your_api_key
RUNNINGHUB_WORKFLOW_ID=your_workflow_id

# JWT 认证（运行生成：node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"）
JWT_SECRET=生成的随机密钥

# 服务器配置
PORT=3001
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173

# 并发控制（可选，使用默认值）
GLOBAL_CONCURRENCY=10
USER_CONCURRENCY=2
IO_CONCURRENCY=3
TASK_TIMEOUT=600000
POLLER_INTERVAL=3000
POLLER_BATCH_SIZE=20
```

#### 3. 安装依赖

```bash
# 进入后端目录
cd backend

# 安装依赖（包含新增的 cos-nodejs-sdk-v5）
npm install
```

#### 4. 启动服务

**开发模式（推荐）：**

```bash
# 启动云端渲染服务（自动重启）
npm run dev:render
```

启动成功后应看到：

```
🎬 Starting Dazzling Star Cloud Render Server v3.4.0

✅ Environment variables validated
✅ Database connected
✅ COS service initialized
✅ RunningHub engine registered
✅ Task service created
✅ Task poller started

✅ Server is running on http://localhost:3001
📊 Health check: http://localhost:3001/health
🔧 API endpoint: http://localhost:3001/api/render-tasks
```

**生产模式：**

```bash
# 构建
npm run build

# 启动
npm run start:render

# 或使用 PM2 管理
pm2 start dist/index.js --name dazzling-star-render
```

#### 5. 测试验证

```bash
# 1. 健康检查
curl http://localhost:3001/health

# 应返回：
# {"status":"ok","timestamp":"...","uptime":...}

# 2. 启动前端
cd ..
npm run dev

# 3. 在浏览器访问 http://localhost:5173
# 测试细节重绘节点功能
```

### 新增文件清单

```
backend/
├── src/
│   ├── index.ts                                     # [新] 云端渲染服务主入口
│   ├── routes/
│   │   └── renderTasks.ts                          # [新] 渲染任务 API 路由
│   ├── services/
│   │   ├── cosService.ts                           # [新] 腾讯云 COS 服务
│   │   └── cloudRender/
│   │       ├── CloudRenderEngine.ts                # [新] 抽象引擎基类
│   │       ├── RenderTaskService.ts                # [新] 任务管理服务
│   │       ├── RenderTaskPoller.ts                 # [新] 轮询调度器
│   │       └── engines/
│   │           └── RunningHubEngine.ts             # [新] RunningHub 实现
│   └── types/
│       └── cloudRender.ts                          # [新] 类型定义

components/
└── nodes/
    └── DetailRefineNode.tsx                        # [新] 细节重绘节点 UI

database/
└── render_tasks.sql                                # [新] 数据库表 DDL

.env.example                                        # [更新] 新增云端渲染配置
package.json                                        # [更新] 新增依赖和脚本
```

### 配置获取指南

#### 腾讯云 COS

1. 登录腾讯云控制台：https://console.cloud.tencent.com/
2. 创建存储桶：https://console.cloud.tencent.com/cos
3. 获取密钥：https://console.cloud.tencent.com/cam/capi

#### RunningHub

1. 注册账号：https://runninghub.ai
2. 创建 API Key
3. 导入 wan 2.2 超强细节重绘工作流
4. 获取 Workflow ID

### 常见问题

**Q1: 数据库连接失败**
```bash
# 检查 PostgreSQL 是否启动
# Windows: 服务管理器查看
# macOS: brew services list
# Linux: sudo systemctl status postgresql
```

**Q2: COS 初始化失败**
```bash
# 检查 .env 文件中的 COS 配置是否正确
# 确认 SecretId 和 SecretKey 没有多余空格
```

**Q3: 端口被占用**
```bash
# 更改 .env 中的 PORT 为其他端口
# 或停止占用 3001 端口的进程
```

---

## 原有系统部署

### SSH密钥配置（已完成✅）

```bash
# 现在可以直接使用别名连接，无需密码
ssh juxian
```

### 快速部署命令

#### 方式1：仅更新前端（最常用）

```bash
# 1. 本地构建
npm run build

# 2. 打包前端
tar -czf dist.tar.gz dist/

# 3. 上传并解压
scp dist.tar.gz juxian:/www/wwwroot/juxian12345.cn/
ssh juxian "cd /www/wwwroot/juxian12345.cn && tar -xzf dist.tar.gz && rm dist.tar.gz"
```

#### 方式2：前端+后端一起更新

```bash
# 1. 本地构建
npm run build

# 2. 打包（包含后端）
tar -czf update.tar.gz dist/ server/ package.json

# 3. 上传并解压
scp update.tar.gz juxian:/www/wwwroot/juxian12345.cn/
ssh juxian "cd /www/wwwroot/juxian12345.cn && tar -xzf update.tar.gz && rm update.tar.gz && pm2 restart all"
```

### 一键部署脚本

使用项目根目录的 `deploy.sh`：

```bash
bash deploy.sh
```

### 服务重启命令

```bash
# 重启所有服务
ssh juxian "pm2 restart all"

# 仅重启前端代理
ssh juxian "pm2 restart dazzling-star-backend"

# 仅重启上传服务
ssh juxian "pm2 restart upload-server"

# 查看服务状态
ssh juxian "pm2 status"

# 查看日志
ssh juxian "pm2 logs --lines 50"
```

### 服务器信息

- **主机**: 43.154.80.163
- **SSH别名**: `juxian`
- **部署目录**: `/www/wwwroot/juxian12345.cn/`
- **前端访问**: https://juxian12345.cn
- **后端端口**: 3001
- **上传服务**: 3003

---

## 技术支持

如有问题，请查看：
- Product Spec: `Product-Spec.md`
- CHANGELOG: `Product-Spec-CHANGELOG.md`
- 代码文档: 各文件顶部注释
