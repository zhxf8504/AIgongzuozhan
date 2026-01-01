# 图片上传服务器部署指南

## 📋 概述

本文档说明如何将图片上传功能部署到腾讯云服务器（juxian12345.cn）

---

## 🖥️ 服务器信息

| 配置项 | 值 |
|--------|-----|
| 服务器IP | 43.154.80.163 |
| 域名 | juxian12345.cn / www.juxian12345.cn |
| SSH端口 | 22 |
| 账户 | root |
| 密码 | Zhxf8504 |
| 系统 | OpenCloudOS |
| Node.js | v24.12.0 |
| Nginx | 1.26.3 |
| PM2 | 已安装 |
| MySQL | 5.7.44 |

---

## 📦 文件结构

```
炫彩智星ai短剧工作站/
├── server/
│   ├── upload-server.js          # 上传服务器主程序
│   ├── cleanup-old-images.js     # 定时清理脚本
│   ├── deploy.sh                 # 一键部署脚本
│   └── nginx-config/
│       └── juxian12345.conf      # Nginx配置文件
├── ecosystem.config.js            # PM2配置文件
└── services/
    └── geminiService.ts           # 前端上传接口（已配置）
```

---

## 🚀 快速部署（推荐）

### 方法1：使用一键部署脚本

**Windows用户**：
```bash
# 1. 在Git Bash或WSL中运行
cd "F:\AI生产力\炫彩智星ai短剧工作站"
bash server/deploy.sh
```

**Linux/Mac用户**：
```bash
# 1. 给脚本执行权限
chmod +x server/deploy.sh

# 2. 运行部署脚本
./server/deploy.sh
```

脚本会自动完成以下步骤：
- ✅ 连接服务器测试
- ✅ 创建目录
- ✅ 上传代码文件
- ✅ 安装依赖
- ✅ 配置Nginx
- ✅ 启动PM2服务
- ✅ 验证服务运行

---

## 🔧 手动部署（详细步骤）

### 步骤1：连接服务器

```bash
ssh root@43.154.80.163
# 输入密码：Zhxf8504
```

### 步骤2：创建目录

```bash
# 创建服务目录
mkdir -p /var/www/upload-service
mkdir -p /var/www/uploads/images
mkdir -p /var/www/upload-service/logs

# 设置权限
chmod 755 /var/www/uploads/images
```

### 步骤3：上传文件

**在本地电脑上运行**：

```bash
# 上传服务器代码
scp -r server/* root@43.154.80.163:/var/www/upload-service/

# 上传PM2配置
scp ecosystem.config.js root@43.154.80.163:/var/www/upload-service/

# 上传Nginx配置
scp server/nginx-config/juxian12345.conf root@43.154.80.163:/etc/nginx/conf.d/
```

### 步骤4：安装依赖

**在服务器上运行**：

```bash
cd /var/www/upload-service

# 安装Node.js依赖
npm install express multer cors --save
```

### 步骤5：配置Nginx

**编辑SSL证书路径**（如果证书路径不同）：

```bash
nano /etc/nginx/conf.d/juxian12345.conf

# 修改以下两行为实际证书路径
ssl_certificate /etc/nginx/ssl/juxian12345.cn.crt;
ssl_certificate_key /etc/nginx/ssl/juxian12345.cn.key;
```

**测试并重载Nginx**：

```bash
# 测试配置
nginx -t

# 重载配置（如果测试通过）
nginx -s reload
```

### 步骤6：启动PM2服务

```bash
cd /var/www/upload-service

# 删除旧服务（如果存在）
pm2 delete upload-server 2>/dev/null || true
pm2 delete cleanup-images 2>/dev/null || true

# 启动新服务
pm2 start ecosystem.config.js

# 保存PM2配置（开机自启）
pm2 save
pm2 startup
```

### 步骤7：验证服务

```bash
# 1. 查看PM2状态
pm2 status

# 2. 查看日志
pm2 logs upload-server --lines 50

# 3. 测试健康检查接口
curl https://juxian12345.cn/api/upload/health

# 应返回：
# {"status":"ok","service":"upload-server","port":3002,...}
```

---

## 🧪 测试上传功能

### 测试1：健康检查

```bash
curl https://juxian12345.cn/api/upload/health
```

**预期返回**：
```json
{
  "status": "ok",
  "service": "upload-server",
  "port": 3002,
  "uploadDir": "/var/www/uploads/images",
  "timestamp": "2025-01-01T08:00:00.000Z"
}
```

### 测试2：上传图片

**使用Postman或curl**：

```bash
curl -X POST https://juxian12345.cn/api/upload/image \
  -F "image=@/path/to/test.jpg"
```

**预期返回**：
```json
{
  "success": true,
  "message": "上传成功",
  "data": {
    "url": "https://juxian12345.cn/uploads/images/20250101080000-a3f2b9c1.jpg",
    "filename": "20250101080000-a3f2b9c1.jpg",
    "size": 123456,
    "uploadTime": "2025-01-01T08:00:00.000Z"
  }
}
```

### 测试3：访问上传的图片

在浏览器中访问返回的URL：
```
https://juxian12345.cn/uploads/images/20250101080000-a3f2b9c1.jpg
```

应该能正常显示图片。

---

## 🛠️ 常用管理命令

### PM2服务管理

```bash
# 查看服务状态
pm2 status

# 查看实时日志
pm2 logs upload-server

# 重启服务
pm2 restart upload-server

# 停止服务
pm2 stop upload-server

# 删除服务
pm2 delete upload-server

# 查看服务详情
pm2 show upload-server
```

### 查看上传统计

```bash
# API接口查看
curl https://juxian12345.cn/api/upload/stats

# 服务器命令行查看
ls -lh /var/www/uploads/images/
du -sh /var/www/uploads/images/
```

### 手动清理图片

```bash
cd /var/www/upload-service

# 运行清理脚本
node cleanup-old-images.js
```

### Nginx日志

```bash
# 访问日志
tail -f /var/log/nginx/juxian12345-access.log

# 错误日志
tail -f /var/log/nginx/juxian12345-error.log
```

---

## 🔐 安全配置（可选）

### 1. 配置防火墙

```bash
# 仅允许必要端口
firewall-cmd --permanent --add-service=http
firewall-cmd --permanent --add-service=https
firewall-cmd --permanent --add-service=ssh
firewall-cmd --reload
```

### 2. 限制上传大小（已在Nginx配置）

```nginx
client_max_body_size 50M;  # 最大50MB
```

### 3. 启用访问限速（可选）

在Nginx配置中添加：
```nginx
limit_req_zone $binary_remote_addr zone=upload_limit:10m rate=10r/s;

location /api/upload {
    limit_req zone=upload_limit burst=20;
    # ... 其他配置
}
```

---

## 📊 定时清理配置

### PM2 Cron模式（已配置）

清理任务已通过PM2配置为每小时执行一次：
```javascript
{
  name: 'cleanup-images',
  script: './server/cleanup-old-images.js',
  cron_restart: '0 * * * *', // 每小时执行一次
}
```

### 手动配置Cron（备选方案）

如果不使用PM2 cron，可以使用系统crontab：

```bash
# 编辑crontab
crontab -e

# 添加以下行（每小时执行一次）
0 * * * * cd /var/www/upload-service && node cleanup-old-images.js >> /var/log/cleanup-images.log 2>&1
```

---

## ❓ 常见问题

### Q1：上传失败，返回404

**检查项**：
- PM2服务是否运行：`pm2 status`
- Nginx配置是否正确：`nginx -t`
- 端口3002是否被占用：`netstat -tuln | grep 3002`

### Q2：上传成功但图片访问失败

**检查项**：
- 文件是否存在：`ls /var/www/uploads/images/`
- 目录权限：`ls -ld /var/www/uploads/images/`
- Nginx配置中的alias路径是否正确

### Q3：跨域问题（CORS错误）

**解决方案**：
- 已在upload-server.js中配置CORS允许所有来源
- 如需限制来源，修改`origin: '*'`为具体域名

### Q4：SSL证书错误

**检查项**：
- 证书文件是否存在且路径正确
- 证书是否过期：`openssl x509 -in /path/to/cert.crt -noout -dates`

---

## 📚 下一步

部署完成后，可以：

1. **本地测试上传节点**
   - 在应用中添加「上传」节点
   - 连接「超分」节点的输出
   - 点击「上传到服务器」按钮
   - 检查是否返回HTTPS URL

2. **部署完整Web应用**
   - 构建前端项目：`npm run build`
   - 上传到`/var/www/html/`
   - 配置Nginx根目录
   - 访问：`https://juxian12345.cn`

3. **配置域名解析**
   - 如果域名未解析，在域名服务商添加A记录
   - 指向：43.154.80.163

---

## 📞 支持

如有问题，请检查：
- PM2日志：`pm2 logs upload-server`
- Nginx日志：`/var/log/nginx/juxian12345-error.log`
- 服务器日志：`/var/www/upload-service/logs/`
