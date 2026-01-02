# 炫彩智星AI短剧工作站 - 服务器部署指南

## 📋 部署清单

- ✅ 服务器：43.154.80.163
- ✅ 域名：juxian12345.cn（已配置SSL）
- ✅ 数据库：PostgreSQL（新建 dazzling_star）
- ✅ 上传服务器：已部署（端口3002）
- ✅ JWT密钥：已生成
- ✅ 环境变量：已配置

---

## 🚀 部署步骤

### 第一步：准备服务器环境

#### 1.1 安装PostgreSQL

```bash
# 登录服务器
ssh root@43.154.80.163

# 检查是否已安装PostgreSQL
psql --version

# 如未安装，使用宝塔面板安装PostgreSQL
# 或手动安装：
# yum install postgresql-server postgresql-contrib
```

#### 1.2 创建项目目录

```bash
# 创建项目根目录
mkdir -p /www/wwwroot/dazzling-star
cd /www/wwwroot/dazzling-star
```

---

### 第二步：上传项目代码

#### 2.1 打包本地项目

在本地项目根目录（F:\AI生产力\炫彩智星ai短剧工作站）执行：

```bash
# 排除node_modules和其他不需要的文件
tar --exclude='node_modules' \
    --exclude='dist' \
    --exclude='.git' \
    --exclude='backend/.env' \
    -czf dazzling-star.tar.gz .
```

#### 2.2 上传到服务器

```bash
# 使用scp上传（在本地执行）
scp dazzling-star.tar.gz root@43.154.80.163:/www/wwwroot/dazzling-star/

# 或使用FTP工具上传（如FileZilla、WinSCP）
```

#### 2.3 解压项目

```bash
# 登录服务器
ssh root@43.154.80.163

# 解压
cd /www/wwwroot/dazzling-star
tar -xzf dazzling-star.tar.gz
rm dazzling-star.tar.gz
```

---

### 第三步：初始化数据库

```bash
cd /www/wwwroot/dazzling-star

# 给脚本添加执行权限
chmod +x scripts/init-database.sh

# 运行数据库初始化脚本
./scripts/init-database.sh
```

**预期输出：**
```
🗄️  开始初始化 dazzling_star 数据库...
📝 步骤 1/3：创建数据库 dazzling_star
✅ 数据库创建成功（或已存在）
📝 步骤 2/3：导入数据库表结构
✅ 表结构导入成功
📝 步骤 3/3：验证数据库表
...（显示所有表）
✅ 数据库初始化完成！
```

---

### 第四步：配置后端环境

#### 4.1 安装依赖

```bash
cd /www/wwwroot/dazzling-star/backend

# 安装依赖
npm install

# 或使用cnpm（国内更快）
npm install -g cnpm --registry=https://registry.npmmirror.com
cnpm install
```

#### 4.2 配置环境变量

后端环境变量文件已自动生成：`backend/.env.production`

**验证配置：**
```bash
cat backend/.env.production
```

**关键配置项：**
- `PORT=3001` - 后端端口
- `DB_NAME=dazzling_star` - 数据库名
- `JWT_SECRET=Xk9mP2vR7nQ4sL8wF3hJ6aD1bC5eG0yT9uZ2xM4iN7oH3jK6p` - JWT密钥
- `UPLOAD_SERVER_URL=https://juxian12345.cn/api/upload/image` - 上传服务器地址

#### 4.3 编译TypeScript

```bash
cd /www/wwwroot/dazzling-star/backend

# 编译
npm run build
```

**预期输出：**
```
> backend@1.0.0 build
> tsc

✔ TypeScript compilation complete
```

---

### 第五步：构建前端

#### 5.1 安装依赖

```bash
cd /www/wwwroot/dazzling-star

# 安装依赖
npm install
```

#### 5.2 修改前端API配置

前端需要调用后端API，确保API地址正确：

```bash
# 编辑 vite.config.ts 或 .env.production
vi .env.production
```

添加以下内容：
```
VITE_API_BASE_URL=https://juxian12345.cn/api
```

#### 5.3 构建生产版本

```bash
cd /www/wwwroot/dazzling-star

# 构建
npm run build
```

**预期输出：**
```
vite v5.x.x building for production...
✓ xxx modules transformed.
dist/index.html                  x.xx kB
dist/assets/index-xxx.js        xxx.xx kB
✓ built in xxxs
```

#### 5.4 部署前端文件

```bash
# 清空现有前端目录
rm -rf /www/wwwroot/juxian12345.cn/*

# 复制构建文件
cp -r /www/wwwroot/dazzling-star/dist/* /www/wwwroot/juxian12345.cn/

# 验证
ls -la /www/wwwroot/juxian12345.cn/
```

---

### 第六步：配置Nginx

#### 6.1 备份现有配置

```bash
cp /www/server/panel/vhost/nginx/juxian12345.cn.conf \
   /www/server/panel/vhost/nginx/juxian12345.cn.conf.backup
```

#### 6.2 更新Nginx配置

打开Nginx配置文件：
```bash
vi /www/server/panel/vhost/nginx/juxian12345.cn.conf
```

**在 `server` 块中添加以下内容：**

参考 `scripts/nginx-update.conf` 文件，添加：
1. 前端静态文件配置（`location /`）
2. 后端API代理配置（`location /api/`）

**注意：** 现有的 `/api/upload` 和 `/api/download` 配置保持不变。

#### 6.3 测试并重载Nginx

```bash
# 测试配置
nginx -t

# 重载配置
nginx -s reload
```

---

### 第七步：启动后端服务

#### 7.1 使用PM2启动

```bash
cd /www/wwwroot/dazzling-star/backend

# 使用PM2启动（已配置ecosystem.config.js）
pm2 start ecosystem.config.js

# 查看运行状态
pm2 list

# 查看日志
pm2 logs dazzling-star-backend
```

**预期输出：**
```
┌─────┬──────────────────────────┬─────────┬─────────┬──────────┐
│ id  │ name                     │ mode    │ status  │ cpu      │
├─────┼──────────────────────────┼─────────┼─────────┼──────────┤
│ 0   │ upload-server            │ fork    │ online  │ 0%       │
│ 1   │ dazzling-star-backend    │ cluster │ online  │ 0%       │
└─────┴──────────────────────────┴─────────┴─────────┴──────────┘
```

#### 7.2 设置开机自启

```bash
# 保存PM2进程列表
pm2 save

# 设置开机自启
pm2 startup
# 按照提示执行生成的命令
```

---

### 第八步：验证部署

#### 8.1 检查后端服务

```bash
# 检查端口3001是否监听
netstat -tuln | grep 3001

# 测试后端健康检查接口
curl http://localhost:3001/api/health
```

**预期响应：**
```json
{
  "status": "ok",
  "timestamp": "2025-01-02T..."
}
```

#### 8.2 访问前端

在浏览器访问：
```
https://juxian12345.cn
```

应该能看到炫彩智星AI短剧工作站的登录界面。

#### 8.3 测试完整流程

1. 注册/登录账号
2. 创建工作流
3. 测试图片生成
4. 测试视频生成
5. 检查数据库是否正确保存

---

## 🔧 常见问题排查

### 问题1：后端启动失败

```bash
# 查看PM2日志
pm2 logs dazzling-star-backend --lines 50

# 检查环境变量
cat /www/wwwroot/dazzling-star/backend/.env.production

# 检查端口占用
netstat -tuln | grep 3001
```

### 问题2：前端无法访问

```bash
# 检查Nginx配置
nginx -t

# 查看Nginx错误日志
tail -f /www/server/panel/logs/nginx_error.log

# 检查前端文件
ls -la /www/wwwroot/juxian12345.cn/
```

### 问题3：数据库连接失败

```bash
# 测试数据库连接
PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -c "SELECT 1;"

# 检查PostgreSQL服务
systemctl status postgresql
```

### 问题4：API调用失败

```bash
# 检查后端日志
pm2 logs dazzling-star-backend

# 检查环境变量中的API密钥
grep API_KEY /www/wwwroot/dazzling-star/backend/.env.production
```

---

## 📊 服务监控

### 查看所有PM2进程

```bash
pm2 list
```

### 查看后端实时日志

```bash
pm2 logs dazzling-star-backend --lines 100 -f
```

### 重启后端服务

```bash
pm2 restart dazzling-star-backend
```

### 停止后端服务

```bash
pm2 stop dazzling-star-backend
```

---

## 🔄 更新部署

### 后端更新

```bash
cd /www/wwwroot/dazzling-star/backend

# 拉取最新代码（或上传新文件）
# git pull  # 如果使用Git

# 安装新依赖
npm install

# 重新编译
npm run build

# 重启服务
pm2 restart dazzling-star-backend
```

### 前端更新

```bash
cd /www/wwwroot/dazzling-star

# 拉取最新代码（或上传新文件）
# git pull  # 如果使用Git

# 安装新依赖
npm install

# 重新构建
npm run build

# 复制到Nginx目录
rm -rf /www/wwwroot/juxian12345.cn/*
cp -r dist/* /www/wwwroot/juxian12345.cn/
```

---

## 🔐 安全建议

1. **定期备份数据库**
   ```bash
   # 备份数据库
   pg_dump -U juxian12345 dazzling_star > backup_$(date +%Y%m%d).sql

   # 恢复数据库
   psql -U juxian12345 -d dazzling_star < backup_20250102.sql
   ```

2. **定期更新JWT密钥**
   - 修改 `.env.production` 中的 `JWT_SECRET`
   - 重启后端服务
   - 所有用户需要重新登录

3. **监控日志**
   ```bash
   # 后端日志
   pm2 logs dazzling-star-backend

   # Nginx访问日志
   tail -f /www/server/panel/logs/access.log

   # Nginx错误日志
   tail -f /www/server/panel/logs/nginx_error.log
   ```

4. **设置防火墙规则**
   - 只开放80、443、22端口
   - 禁止直接访问3001、3002端口（只允许本地访问）

---

## 📞 技术支持

如遇到部署问题，请检查：
1. PM2日志：`pm2 logs dazzling-star-backend`
2. Nginx日志：`tail -f /www/server/panel/logs/nginx_error.log`
3. 数据库连接：`PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star`
4. 端口监听：`netstat -tuln | grep -E '3001|3002'`

---

**部署完成后，你的炫彩智星AI短剧工作站将可以通过 https://juxian12345.cn 访问！** 🎉
