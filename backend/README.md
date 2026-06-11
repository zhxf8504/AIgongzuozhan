# 炫彩智星AI短剧工作站 - 后端服务

Node.js + Express + TypeScript + PostgreSQL 后端API服务器

## 📁 项目结构

```
backend/
├── src/
│   ├── config/           # 配置文件
│   │   └── index.ts      # 环境变量配置
│   ├── database/         # 数据库相关
│   │   ├── pool.ts       # PostgreSQL连接池
│   │   ├── schema.sql    # 数据库表结构
│   │   └── migrate.ts    # 数据库迁移脚本
│   ├── models/           # 数据模型
│   │   ├── types.ts      # TypeScript类型定义
│   │   ├── UserModel.ts  # 用户模型
│   │   └── PointsModel.ts# 点数模型
│   ├── controllers/      # 控制器
│   │   ├── AuthController.ts   # 认证控制器
│   │   ├── PointsController.ts # 点数控制器
│   │   ├── AdminController.ts  # 管理员控制器
│   │   └── UploadController.ts # 上传控制器
│   ├── routes/           # 路由
│   │   ├── auth.ts       # 认证路由
│   │   ├── points.ts     # 点数路由
│   │   ├── admin.ts      # 管理员路由
│   │   └── upload.ts     # 上传路由
│   ├── middlewares/      # 中间件
│   │   └── auth.ts       # JWT认证中间件
│   ├── utils/            # 工具函数
│   │   ├── jwt.ts        # JWT工具
│   │   └── oss.ts        # 腾讯云COS工具
│   └── server.ts         # 服务器入口
├── .env.example          # 环境变量模板
├── .gitignore
├── package.json
├── tsconfig.json
└── README.md
```

## 🚀 快速开始

### 1. 安装依赖

```bash
cd backend
npm install
```

### 2. 配置环境变量

复制 `.env.example` 到 `.env` 并填写配置：

```bash
cp .env.example .env
```

编辑 `.env` 文件，填入数据库、JWT密钥、腾讯云COS配置等。

### 3. 安装并启动 PostgreSQL

确保本地或远程已安装 PostgreSQL。

**Windows 用户**:
- 下载: https://www.postgresql.org/download/windows/
- 安装后创建数据库: `CREATE DATABASE dazzling_star;`

**Mac 用户**:
```bash
brew install postgresql
brew services start postgresql
createdb dazzling_star
```

**Linux 用户**:
```bash
sudo apt install postgresql
sudo -u postgres createdb dazzling_star
```

### 4. 运行数据库迁移

创建所有数据表：

```bash
npm run migrate
```

### 5. 启动开发服务器

```bash
npm run dev
```

服务器将启动在 `http://localhost:3001`

### 6. 构建生产版本

```bash
npm run build
npm start
```

## 📡 API接口文档

### 认证相关

#### POST /api/auth/register
用户注册

**Request Body:**
```json
{
  "email": "user@example.com",
  "phone": "13800138000",
  "password": "your_password"
}
```

**Response:**
```json
{
  "message": "Registration successful",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "status": "reviewing",
    "bonusPoints": 10000
  }
}
```

#### POST /api/auth/login
用户登录

**Request Body:**
```json
{
  "email": "user@example.com",
  "password": "your_password"
}
```

**Response:**
```json
{
  "message": "Login successful",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": 1,
    "email": "user@example.com",
    "role": "user",
    "status": "active",
    "points": 10000
  }
}
```

#### GET /api/auth/me
获取当前用户信息（需要认证）

**Headers:**
```
Authorization: Bearer <token>
```

**Response:**
```json
{
  "user": {
    "id": 1,
    "email": "user@example.com",
    "points": 9800,
    "status": "active"
  }
}
```

### 点数管理

#### GET /api/points/balance
获取点数余额（需要认证）

**Response:**
```json
{
  "balance": 9800,
  "totalRecharged": 10000,
  "totalConsumed": 200
}
```

#### POST /api/points/consume
消耗点数（需要认证）

**Request Body:**
```json
{
  "amount": 10,
  "description": "生成图片",
  "relatedId": "gen_123"
}
```

**Response:**
```json
{
  "message": "Points consumed successfully",
  "consumed": 10,
  "balanceAfter": 9790
}
```

### 图片上传

#### POST /api/upload/base64
上传Base64图片（需要认证）

**Request Body:**
```json
{
  "image": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."
}
```

**Response:**
```json
{
  "message": "Image uploaded successfully",
  "url": "https://dazzling-star-images.cos.ap-guangzhou.myqcloud.com/images/1/1234567890_abc123.png"
}
```

#### POST /api/upload/batch
批量上传Base64图片（需要认证）

**Request Body:**
```json
{
  "images": [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA..."
  ]
}
```

**Response:**
```json
{
  "message": "Batch upload completed",
  "urls": [
    "https://.../image1.png",
    "https://.../image2.png"
  ],
  "successCount": 2,
  "totalCount": 2
}
```

### 管理员接口

#### GET /api/admin/users
获取用户列表（需要管理员权限）

**Query Parameters:**
- `limit`: 每页数量（默认20）
- `offset`: 偏移量（默认0）
- `status`: 过滤状态（可选: reviewing, active, disabled）

#### POST /api/admin/users/:id/approve
审核用户（需要管理员权限）

**Request Body:**
```json
{
  "status": "active"  // 或 "disabled"
}
```

#### POST /api/admin/users/:id/adjust-points
手动调整用户点数（需要管理员权限）

**Request Body:**
```json
{
  "amount": 1000,  // 正数为加点，负数为减点
  "description": "活动奖励"
}
```

#### GET /api/admin/stats
获取系统统计数据（需要管理员权限）

**Response:**
```json
{
  "users": {
    "total": 1284,
    "active": 1200,
    "reviewing": 84
  },
  "todayGenerations": {
    "images": 42891,
    "videos": 3102
  },
  "revenue": {
    "total": 24800,
    "currency": "CNY"
  }
}
```

## 🗄️ 数据库表结构

- **users**: 用户表
- **user_points**: 用户点数余额表
- **points_records**: 点数流水记录表
- **recharge_orders**: 充值订单表
- **workflows**: 工作流保存表
- **prompt_templates**: 提示词模板表
- **generations**: 生成记录表
- **api_logs**: API调用日志表
- **system_config**: 系统配置表

## 🔐 认证流程

1. 用户注册 → 状态为 `reviewing`（待审核）
2. 管理员审核 → 状态改为 `active`（激活）或 `disabled`（禁用）
3. 用户登录 → 获得JWT Token
4. 后续请求携带Token → 验证身份

## 🛡️ 安全措施

- 密码使用 bcrypt 哈希（salt rounds: 10）
- JWT Token 签名验证
- API限流（15分钟100次请求）
- 文件上传大小限制（10MB）
- 事务性点数扣减（防止余额不足）
- CORS跨域保护

## 📊 日志记录

- 请求日志：每个API请求自动记录
- API调用日志：记录到 `api_logs` 表
- 点数流水：记录到 `points_records` 表

## 🧪 测试

创建管理员账号（用于测试）：

```bash
# 连接到PostgreSQL
psql -d dazzling_star

# 手动插入管理员
INSERT INTO users (email, phone, password_hash, role, status)
VALUES ('admin@example.com', '13800000000', '$2b$10$...', 'admin', 'active');

# 初始化点数账户
INSERT INTO user_points (user_id, balance) VALUES (1, 100000);
```

## 📝 开发规范

- 所有API返回JSON格式
- 错误统一使用 `{ error: "message" }` 格式
- 成功使用 `{ message: "...", data: {...} }` 格式
- 日期时间统一使用ISO 8601格式
- 点数单位统一为整数（1点 = 1分）

## 🚧 待完成功能

- [ ] 支付宝/微信支付集成
- [ ] 充值订单管理
- [ ] 邮件通知系统
- [ ] Redis缓存层
- [ ] Docker容器化部署
- [ ] 日志文件持久化

## 📞 技术支持

如有问题，请联系开发团队。
