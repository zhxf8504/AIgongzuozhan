# 炫彩智星AI短剧工作站 🎬✨

> 基于 AI 的可视化短剧创作工作流系统

[![Version](https://img.shields.io/badge/version-3.4.2-blue.svg)](https://juxian12345.cn)
[![License](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

---

## 🎯 项目简介

炫彩智星AI短剧工作站是一个创新的可视化创作平台，通过节点式工作流将短剧创作过程分解为多个可管理的步骤，结合多个AI引擎能力，帮助创作者高效完成从剧本到视频的完整创作流程。

### 核心功能

- 📝 **AI剧本解析**: 自动提取角色、场景信息
- 🎨 **角色/场景生成**: 多引擎 AI 图像生成
- 🖼️ **分镜宫格图**: 一键生成多角度分镜
- 🔧 **局部重绘**: 高清修复，精细调整画面细节
- 🎬 **视频生成**: 图片转视频，支持多种 AI 引擎
- 📦 **素材管理**: 可视化素材库，拖拽排序
- 💾 **工作流保存**: 画布自动保存，随时恢复工作

---

## 🚀 快速开始

### 环境要求

- Node.js >= 18.0.0
- PostgreSQL >= 14.0
- npm >= 9.0.0

### 安装步骤

1. **安装依赖**
```bash
# 安装前端依赖
npm install

# 安装后端依赖
cd backend
npm install
```

2. **配置环境变量**

创建 `.env` 文件在项目根目录:
```env
VITE_GEMINI_API_KEY=your_gemini_api_key
VITE_API_BASE_URL=http://localhost:3001
```

创建 `backend/.env` 文件:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=dazzling_star
DB_USER=postgres
DB_PASSWORD=your_password
JWT_SECRET=your_jwt_secret
```

详细配置参考: [项目配置清单.md](项目配置清单.md)

3. **初始化数据库**
```bash
# 创建数据库
PGPASSWORD=your_password psql -h localhost -U postgres -c "CREATE DATABASE dazzling_star;"
```

4. **启动服务**
```bash
# 启动后端（在 backend/ 目录）
npm run dev

# 启动前端（在项目根目录）
npm run dev
```

5. **访问应用**

打开浏览器访问: http://localhost:5173

---

## 🏗️ 项目架构

```
炫彩智星ai短剧工作站/
├── components/              # React 组件
│   ├── Workspace.tsx       # 主工作区画布
│   ├── NodeCard.tsx        # 节点卡片
│   └── nodes/              # 各类节点组件
├── services/               # 服务层
│   ├── geminiService.ts    # Gemini AI 服务
│   ├── pointsService.ts    # 点数服务
│   └── engines/            # AI 引擎适配器
├── backend/                # 后端服务
│   ├── src/
│   │   ├── routes/         # API 路由
│   │   └── services/       # 业务服务
│   └── dist/               # 编译输出
├── types.ts                # TypeScript 类型
├── constants.tsx           # 常量配置
└── utils/                  # 工具函数
```

---

## 🎨 功能模块

### 节点类型

| 节点 | 功能 | AI引擎 |
|-----|------|--------|
| 📝 剧本 | AI解析剧本，提取角色场景 | Gemini |
| 👤 角色 | 生成角色外观图片 | KegeAI, Gemini |
| 🏞️ 场景 | 生成场景背景图片 | KegeAI, Gemini |
| 🎭 溶图 | 角色与场景融合 | KegeAI |
| 🎬 导演 | 镜头语言控制 | KegeAI |
| 🖼️ 分镜 | 生成宫格分镜图 | Gemini |
| ✂️ 编辑 | 图片裁切、缩放 | 本地处理 |
| 🔍 超分 | 图片超分辨率放大 | KegeAI |
| 🎨 局部重绘 | 细节修复和优化 | RunningHub |
| 📤 上传下载 | 腾讯云COS管理 | 腾讯云 |
| 🎥 视频 | 图片转视频生成 | Volcano, MiniMax, Pollo |

### 核心特性

#### 可视化画布
- 无限画布，自由缩放平移
- 节点拖拽连接，可视化工作流
- 自动保存，断点续传

#### 多引擎支持
- **KegeAI**: 角色、场景、溶图、导演
- **Gemini**: 剧本解析、分镜生成
- **RunningHub**: 局部重绘、细节修复
- **Volcano / MiniMax / Pollo**: 视频生成

#### 点数系统
- 按使用量扣除点数
- 透明计费，实时显示余额
- 交易记录可查询

---

## 🔧 开发指南

### 本地开发

**前端开发服务器**:
```bash
npm run dev
```
访问: http://localhost:5173

**后端开发服务器**:
```bash
cd backend
npm run dev
```
API地址: http://localhost:3001

### 构建生产版本

**前端构建**:
```bash
npm run build
```
输出目录: `dist/`

**后端构建**:
```bash
cd backend
npm run build
```
输出目录: `backend/dist/`

---

## 📦 部署

详细部署文档请参考: [快速恢复指南.md](快速恢复指南.md)

### 快速部署到生产服务器

```bash
# 构建项目
npm run build
cd backend && npm run build

# 部署到服务器
scp -i ~/.ssh/dazzling_star_rsa -r dist/* root@43.154.80.163:/www/wwwroot/juxian12345.cn/
scp -i ~/.ssh/dazzling_star_rsa -r backend/dist/* root@43.154.80.163:/www/wwwroot/juxian12345.cn/backend/dist/

# 重启后端服务
ssh -i ~/.ssh/dazzling_star_rsa root@43.154.80.163 "pm2 restart dazzling-star-backend"
```

生产环境: https://juxian12345.cn

---

## 📚 文档

- [项目配置清单](项目配置清单.md) - 完整配置信息和API密钥说明
- [快速恢复指南](快速恢复指南.md) - 部署和恢复步骤，问题排查
- [备份文件清单](备份文件清单.md) - 备份文件说明和恢复方法

---

## 🐛 已知问题

### 已修复 ✅

- ✅ Detail Refine 输出URL字段名不匹配 (v3.4.2)
- ✅ localStorage 配额超限问题 (v3.4.2)
- ✅ 图片点击放大功能缺失 (v3.4.2)
- ✅ 局部重绘缺少提示词控制 (v3.4.2)
- ✅ Volcano CORS 跨域问题 (v3.4.1)
- ✅ Pollo taskId 字段名问题 (v3.4.1)

---

## 🔄 版本历史

### v3.4.2 (2026-01-21)
- ✨ 添加局部重绘正向/负向提示词功能
- ✨ 添加图片点击放大预览
- 🐛 修复 Detail Refine 输出显示问题（PostgreSQL snake_case 字段名）
- 🐛 修复 localStorage 配额超限（过滤 Base64 图片）
- 📝 完善配置文档和备份方案
- 🚀 已部署到生产环境

### v3.4.1
- ✨ 集成 RunningHub 局部重绘引擎
- 🐛 修复 Volcano CORS 问题（实现后端代理）
- 🐛 修复 Pollo taskId 提取

### v3.4.0
- ✨ 新增局部重绘节点
- ✨ 新增分镜展开面板
- 🎨 优化画布交互体验

---

## 🙏 致谢

感谢以下开源项目和服务：

- [React](https://reactjs.org/)
- [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vitejs.dev/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Gemini AI](https://ai.google.dev/)
- [KegeAI](https://kegeai.top/)
- [腾讯云](https://cloud.tencent.com/)

---

## 📄 License

本项目采用 MIT 协议

---

## 📞 联系方式

- **项目主页**: https://juxian12345.cn
- **服务器**: 43.154.80.163

---

**⭐ 完整备份文件: `炫彩智星ai短剧工作站-backup-20260121-211713.tar.gz` (112MB)**
