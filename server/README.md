# 图片上传下载服务器部署指南

## 功能说明

这是一个基于 Express 的图片处理服务器，提供以下功能：

- ✅ **上传功能**：将前端 Base64 图片上传到服务器，转换为 HTTPS URL
- ✅ **下载功能**：下载外部图片 URL 并转换为 Base64 格式（绕过 CORS 限制）

## 接口列表

### 1. 上传单张图片
```
POST /api/upload/image
Content-Type: multipart/form-data

Body:
  image: <图片文件>

Response:
{
  "success": true,
  "message": "上传成功",
  "data": {
    "url": "https://juxian12345.cn/uploads/images/xxx.jpg",
    "filename": "xxx.jpg",
    "size": 123456,
    "uploadTime": "2025-01-01T12:00:00.000Z"
  }
}
```

### 2. 批量上传图片
```
POST /api/upload/images
Content-Type: multipart/form-data

Body:
  images: [<图片文件1>, <图片文件2>, ...]  (最多20张)

Response:
{
  "success": true,
  "message": "成功上传 3 张图片",
  "data": [
    { "url": "...", "filename": "...", "size": 123, "uploadTime": "..." },
    ...
  ]
}
```

### 3. 下载图片并转Base64 ⭐新增
```
POST /api/download/image
Content-Type: application/json

Body:
{
  "imageUrl": "https://example.com/image.jpg"
}

Response:
{
  "success": true,
  "message": "图片下载成功",
  "data": {
    "base64": "data:image/jpeg;base64,/9j/4AAQSkZJRg...",
    "size": 123456,
    "mimeType": "image/jpeg"
  }
}
```

### 4. 健康检查
```
GET /api/upload/health

Response:
{
  "status": "ok",
  "service": "upload-server",
  "port": 3002,
  "uploadDir": "/www/wwwroot/uploads/images",
  "timestamp": "2025-01-01T12:00:00.000Z"
}
```

### 5. 上传统计
```
GET /api/upload/stats

Response:
{
  "success": true,
  "data": {
    "totalFiles": 100,
    "totalSize": 12345678,
    "files": [...]
  }
}
```

---

## 部署步骤

### 方式一：宝塔面板部署（推荐）

#### 1. 准备环境
```bash
# SSH连接服务器
ssh root@juxian12345.cn

# 确保已安装 Node.js（宝塔应用商店安装）
node -v  # 检查版本
npm -v
```

#### 2. 上传代码
```bash
# 在宝塔面板创建目录
mkdir -p /www/server/upload-server

# 上传 upload-server.js 到该目录
# 或使用 scp 命令：
scp upload-server.js root@juxian12345.cn:/www/server/upload-server/
```

#### 3. 安装依赖
```bash
cd /www/server/upload-server

# 初始化 package.json
npm init -y

# 安装依赖
npm install express multer cors
```

#### 4. 使用 PM2 启动服务（守护进程）
```bash
# 安装 PM2
npm install -g pm2

# 启动服务
pm2 start upload-server.js --name "upload-server"

# 设置开机自启
pm2 startup
pm2 save

# 查看日志
pm2 logs upload-server

# 查看状态
pm2 status
```

#### 5. 配置 Nginx 反向代理
在宝塔面板中，找到网站配置（juxian12345.cn），添加以下 location 块：

```nginx
# 上传下载接口代理
location /api/upload/ {
    proxy_pass http://localhost:3002/api/upload/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;

    # 上传大小限制
    client_max_body_size 50M;
}

location /api/download/ {
    proxy_pass http://localhost:3002/api/download/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

# 图片静态访问
location /uploads/images/ {
    alias /www/wwwroot/uploads/images/;
    expires 30d;
    add_header Cache-Control "public, immutable";
}
```

#### 6. 重启 Nginx
```bash
# 测试配置
nginx -t

# 重启 Nginx
nginx -s reload
```

#### 7. 测试接口
```bash
# 测试健康检查
curl https://juxian12345.cn/api/upload/health

# 测试下载接口
curl -X POST https://juxian12345.cn/api/download/image \
  -H "Content-Type: application/json" \
  -d '{"imageUrl":"https://example.com/test.jpg"}'
```

---

### 方式二：直接运行（开发测试）

```bash
# 进入目录
cd server

# 安装依赖
npm install express multer cors

# 启动服务
node upload-server.js
```

**注意**：这种方式仅适用于开发测试，生产环境请使用 PM2 守护进程。

---

## PM2 常用命令

```bash
pm2 start upload-server.js    # 启动
pm2 stop upload-server         # 停止
pm2 restart upload-server      # 重启
pm2 delete upload-server       # 删除
pm2 logs upload-server         # 查看日志
pm2 status                     # 查看状态
pm2 monit                      # 监控面板
```

---

## 目录结构

```
/www/server/upload-server/       # 服务器代码目录
├── upload-server.js             # 主服务文件
├── package.json                 # 依赖配置
└── node_modules/                # 依赖包

/www/wwwroot/uploads/images/     # 图片存储目录（宝塔标准路径）
└── [自动生成的图片文件]
```

---

## 安全说明

1. **CORS 配置**：目前允许所有来源（`origin: '*'`），生产环境建议限制为特定域名
2. **文件大小限制**：目前限制为 50MB，可根据需要调整
3. **文件类型限制**：只允许图片格式（jpeg, jpg, png, gif, webp, bmp）
4. **定期清理**：建议设置定时任务清理旧图片（可使用 `cleanup-old-images.js`）

---

## 故障排查

### 服务无法启动
```bash
# 检查端口占用
netstat -tunlp | grep 3002

# 查看 PM2 日志
pm2 logs upload-server

# 重启服务
pm2 restart upload-server
```

### Nginx 502 错误
```bash
# 检查服务是否运行
pm2 status

# 检查 Nginx 配置
nginx -t

# 查看 Nginx 错误日志
tail -f /www/wwwlogs/error.log
```

### 上传失败
```bash
# 检查目录权限
ls -la /www/wwwroot/uploads/images/

# 确保目录可写
chmod -R 755 /www/wwwroot/uploads/images/
```

---

## 联系方式

如有问题，请查看日志或联系技术支持。
