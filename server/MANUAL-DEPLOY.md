# 图片上传服务�?- 手动部署步骤

## 第一步：上传文件到服务器

### 1.1 打开CMD或PowerShell

�?`Win + R`，输�?`cmd`，回�?

### 1.2 切换到项目目�?

```cmd
cd /d "F:\AI生产力\炫彩智星ai短剧工作�?
```

### 1.3 使用SCP上传文件

**上传服务器代�?*�?
```cmd
scp -r server\* root@43.154.80.163:/www/wwwroot/upload-service/
```
提示输入密码时输入：`Zhxf8504`

**上传PM2配置**�?
```cmd
scp ecosystem.config.js root@43.154.80.163:/www/wwwroot/upload-service/
```

---

## 第二步：SSH连接服务�?

### 2.1 连接SSH

```cmd
ssh root@43.154.80.163
```
输入密码：`Zhxf8504`

### 2.2 创建目录

```bash
mkdir -p /www/wwwroot/upload-service
mkdir -p /www/wwwroot/uploads/images
mkdir -p /www/wwwroot/upload-service/logs
```

### 2.3 安装依赖

```bash
cd /www/wwwroot/upload-service
npm install express multer cors --save
```

### 2.4 配置Nginx

```bash
# 复制Nginx配置文件
cp /www/wwwroot/upload-service/nginx-config/juxian12345.conf /etc/nginx/conf.d/

# 测试Nginx配置
nginx -t

# 重载Nginx（如果测试通过�?
nginx -s reload
```

### 2.5 启动PM2服务

```bash
cd /www/wwwroot/upload-service

# 删除旧服务（如果存在�?
pm2 delete upload-server 2>/dev/null || true
pm2 delete cleanup-images 2>/dev/null || true

# 启动新服�?
pm2 start ecosystem.config.js

# 保存PM2配置
pm2 save

# 查看服务状�?
pm2 status
```

---

## 第三步：验证服务

### 3.1 在服务器上验�?

```bash
# 查看PM2状态（应该显示2个running服务�?
pm2 status

# 查看日志
pm2 logs upload-server --lines 20

# 测试健康检�?
curl http://localhost:3002/api/upload/health
```

### 3.2 在本地浏览器验证

打开浏览器访问：
```
https://juxian12345.cn/api/upload/health
```

预期返回�?
```json
{
  "status": "ok",
  "service": "upload-server",
  "port": 3002
}
```

---

## 常见问题

### Q1：SCP命令不存�?

**Windows 10/11用户**�?
1. 打开"设置" �?"应用" �?"可选功�?
2. 搜索"OpenSSH客户�?
3. 点击"安装"

**或者使用WinSCP图形界面**�?
1. 下载WinSCP: https://winscp.net/
2. 连接服务器上传文�?

### Q2：Nginx配置失败

检查证书路径是否正确：
```bash
nano /etc/nginx/conf.d/juxian12345.conf

# 修改这两行为实际证书路径
ssl_certificate /etc/nginx/ssl/juxian12345.cn.crt;
ssl_certificate_key /etc/nginx/ssl/juxian12345.cn.key;
```

### Q3：PM2服务启动失败

查看详细错误�?
```bash
pm2 logs upload-server --err --lines 50
```

---

## 部署成功标志

1. �?PM2显示2个服务running状�?
2. �?健康检查接口返回正�?
3. �?浏览器能访问 https://juxian12345.cn/api/upload/health

部署完成后即可在本地应用中测试上传功能！
