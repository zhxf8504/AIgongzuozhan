# 图片上传服务�?- 宝塔面板部署指南

## 📋 准备工作

确认宝塔面板已安装以下软件：
- �?Nginx 1.26.3
- �?Node.js 24.12.0（项目管理）
- �?PM2管理器（插件商店安装�?

---

## 🚀 部署步骤（可视化操作�?

### 步骤1：上传文件（宝塔文件管理器）

#### 1.1 打开文件管理�?

1. 登录宝塔面板：http://43.154.80.163:8888
2. 左侧菜单 �?点击 **文件**

#### 1.2 创建目录

1. 进入 `/www/wwwroot/` 目录
2. 点击 **新建目录**，创�?`upload-service`
3. 再创�?`/www/wwwroot/uploads/images` 目录
4. 创建 `/www/wwwroot/upload-service/logs` 目录

#### 1.3 上传项目文件

**方式A：压缩包上传（推荐）**

在本地电脑：
1. 打开 `F:\AI生产力\炫彩智星ai短剧工作站`
2. �?`server` 文件夹压缩为 `server.zip`
3. �?`ecosystem.config.js` 复制�?`server` 文件夹内（然后一起压缩）

在宝塔面板：
1. 进入 `/www/wwwroot/upload-service/` 目录
2. 点击 **上传** 按钮
3. 选择 `server.zip` 上传
4. 上传完成后，右键点击 `server.zip` �?**解压**
5. 解压后删�?`server.zip`

**方式B：逐个上传**

1. 进入 `/www/wwwroot/upload-service/` 目录
2. 上传以下文件�?
   - `server/upload-server.js`
   - `server/cleanup-old-images.js`
   - `ecosystem.config.js`
3. 创建 `server/nginx-config/` 目录
4. 上传 `server/nginx-config/juxian12345.conf`

---

### 步骤2：安装依赖（宝塔终端�?

#### 2.1 打开终端

左侧菜单 �?**终端**

#### 2.2 安装Node.js依赖

复制粘贴以下命令�?

```bash
cd /www/wwwroot/upload-service
npm install express multer cors --save
```

等待安装完成（约30秒）

---

### 步骤3：配置Nginx（宝塔可视化配置�?

#### 3.1 打开网站管理

1. 左侧菜单 �?**网站**
2. 找到 `juxian12345.cn` 站点
3. 点击 **设置**

#### 3.2 配置SSL证书（如果还未配置）

1. 点击 **SSL** 标签
2. 选择 **Let's Encrypt**（免费证书）
3. 勾�?`juxian12345.cn` �?`www.juxian12345.cn`
4. 点击 **申请**

#### 3.3 修改Nginx配置

1. 点击 **配置文件** 标签
2. 找到 `server { listen 443 ssl http2; ...}` 配置�?
3. �?`location / { ... }` **之前**，添加以下两段配置：

```nginx
    # 图片上传API - 反向代理到Node.js
    location /api/upload {
        proxy_pass http://127.0.0.1:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;

        # 超时配置（上传大文件需要更长时间）
        proxy_connect_timeout 300;
        proxy_send_timeout 300;
        proxy_read_timeout 300;
        send_timeout 300;
    }

    # 静态图片访�?
    location /uploads {
        alias /www/wwwroot/uploads;

        # 缓存配置�?0天）
        expires 30d;
        add_header Cache-Control "public, immutable";

        # 跨域配置
        add_header Access-Control-Allow-Origin *;
        add_header Access-Control-Allow-Methods 'GET, OPTIONS';
        add_header Access-Control-Allow-Headers 'DNT,User-Agent,X-Requested-With,If-Modified-Since,Cache-Control,Content-Type,Range';

        # 处理OPTIONS请求
        if ($request_method = 'OPTIONS') {
            add_header Access-Control-Allow-Origin *;
            add_header Access-Control-Allow-Methods 'GET, OPTIONS';
            add_header Access-Control-Max-Age 1728000;
            add_header Content-Type 'text/plain; charset=utf-8';
            add_header Content-Length 0;
            return 204;
        }

        # 安全配置
        autoindex off;

        # 只允许访问图片文�?
        location ~ \.(jpg|jpeg|png|gif|webp|bmp)$ {
            try_files $uri =404;
        }
    }
```

4. �?`server { listen 443 ssl http2; ...}` 配置块外，找�?`client_max_body_size`，改为：

```nginx
client_max_body_size 50M;  # 允许上传50MB文件
```

5. 点击 **保存**

#### 3.4 重载Nginx

1. 左侧菜单 �?**软件商店**
2. 找到 **Nginx**
3. 点击 **设置** �?**服务** �?**重载配置**

---

### 步骤4：启动PM2服务（宝塔PM2管理器）

#### 方式A：使用宝塔PM2管理器（推荐�?

1. 左侧菜单 �?**软件商店**
2. 搜索 **PM2管理�?*
3. 点击 **安装**（如果未安装�?

安装完成后：

1. 左侧菜单 �?**PM2管理�?*
2. 点击 **添加项目**
3. 填写配置�?
   - **项目名称**：`upload-server`
   - **启动文件**：`/www/wwwroot/upload-service/server/upload-server.js`
   - **项目目录**：`/www/wwwroot/upload-service`
   - **运行模式**：`fork`
4. 点击 **提交**

5. 再次点击 **添加项目**（添加清理任务）�?
   - **项目名称**：`cleanup-images`
   - **启动文件**：`/www/wwwroot/upload-service/server/cleanup-old-images.js`
   - **项目目录**：`/www/wwwroot/upload-service`
   - **运行模式**：`fork`
   - **cron表达�?*：`0 * * * *`（每小时执行一次）
6. 点击 **提交**

#### 方式B：使用终端手动启�?

打开宝塔终端，复制粘贴：

```bash
cd /www/wwwroot/upload-service

# 删除旧服�?
pm2 delete upload-server 2>/dev/null || true
pm2 delete cleanup-images 2>/dev/null || true

# 启动服务
pm2 start ecosystem.config.js

# 保存配置
pm2 save

# 设置开机自�?
pm2 startup

# 查看状�?
pm2 status
```

---

### 步骤5：配置定时清理任务（宝塔计划任务�?

1. 左侧菜单 �?**计划任务**
2. 点击 **添加任务**
3. 填写配置�?
   - **任务类型**：Shell脚本
   - **任务名称**：清理过期图�?
   - **执行周期**：每小时
   - **脚本内容**�?
     ```bash
     cd /www/wwwroot/upload-service && node server/cleanup-old-images.js
     ```
4. 点击 **添加**

---

## �?验证部署

### 验证1：检查PM2服务

1. 打开宝塔终端
2. 执行命令�?
   ```bash
   pm2 status
   ```
3. 确认 `upload-server` 状态为 **online**

### 验证2：检查日�?

1. PM2管理�?�?点击 `upload-server` �?**日志** 按钮
2. 应该看到�?
   ```
   图片上传服务器已启动
   端口: 3002
   ```

### 验证3：测试健康检�?

在浏览器打开�?
```
https://juxian12345.cn/api/upload/health
```

**预期返回**�?
```json
{
  "status": "ok",
  "service": "upload-server",
  "port": 3002
}
```

### 验证4：测试图片上�?

1. 在本地运行应用：`npm run dev`
2. 创建工作流：角色 �?超分 �?上传
3. 点击"上传到服务器"
4. 查看是否返回HTTPS URL
5. 点击URL能否打开图片

---

## 🎯 宝塔面板快捷操作

### 查看上传的图�?

1. 文件管理�?�?`/www/wwwroot/uploads/images/`
2. 可以看到所有上传的图片

### 查看服务日志

1. PM2管理�?�?点击 `upload-server` �?**日志**
2. 或者终端：`pm2 logs upload-server`

### 重启服务

1. PM2管理�?�?点击 `upload-server` �?**重启**
2. 或者终端：`pm2 restart upload-server`

### 停止服务

1. PM2管理�?�?点击 `upload-server` �?**停止**
2. 或者终端：`pm2 stop upload-server`

### 清理过期图片（手动执行）

1. 终端：`cd /www/wwwroot/upload-service && node server/cleanup-old-images.js`
2. 或者计划任�?�?找到"清理过期图片" �?点击 **执行**

---

## 🔧 常见问题

### Q1：PM2管理器找不到

**解决方案**�?
1. 软件商店 �?搜索 **PM2管理�?*
2. 点击 **安装**
3. 或者使用终端手动启动（方式B�?

### Q2：Nginx配置保存后网站打不开

**解决方案**�?
1. 网站 �?设置 �?配置文件
2. 点击 **语法检�?*
3. 根据错误提示修复配置
4. 或者点�?**历史配置** 恢复之前版本

### Q3：文件上传失败（413错误�?

**解决方案**�?
1. 网站 �?设置 �?配置文件
2. 确认 `client_max_body_size 50M;` 已添�?
3. 保存并重载Nginx

### Q4：PM2服务无法启动

**解决方案**�?
1. 终端执行：`pm2 logs upload-server --err`
2. 查看错误日志
3. 常见原因�?
   - 端口3002被占�?�?修改端口
   - 依赖未安�?�?重新 `npm install`
   - 文件路径错误 �?检查文件是否上传完�?

---

## 📸 配置截图参�?

### Nginx配置位置示例

```nginx
server {
    listen 443 ssl http2;
    server_name juxian12345.cn www.juxian12345.cn;

    # SSL证书配置（宝塔自动生成）
    ssl_certificate /www/server/panel/vhost/cert/...;
    ssl_certificate_key /www/server/panel/vhost/cert/...;

    # ⬇️ 在这里添加上传API和静态文件配�?
    location /api/upload { ... }
    location /uploads { ... }

    # ⬇️ 原有的根目录配置保持不变
    location / {
        root /www/wwwroot/juxian12345.cn;
        index index.html;
    }
}
```

---

## 🎉 部署完成�?

部署成功后，你可以：
- �?在本地应用使用上传节�?
- �?图片自动上传到腾讯云服务�?
- �?获得永久HTTPS访问URL
- �?24小时后自动清理，节省空间
- �?宝塔面板可视化管理所有服�?

如有问题，可以在宝塔面板中快速检查和修复�?
