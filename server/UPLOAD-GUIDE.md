# 宝塔面板上传文件清单

## 📦 需要上传到服务器的文件

### 目标路径：`/www/wwwroot/upload-service/`

```
/www/wwwroot/upload-service/
├── server/
�?  ├── upload-server.js          �?必需
�?  ├── cleanup-old-images.js     �?必需
�?  └── nginx-config/
�?      └── juxian12345.conf      �?必需（仅用于参考）
└── ecosystem.config.js            �?必需
```

---

## 🎯 方式1：压缩包上传（最简单）

### �?步：在本地创建压缩包

�?`F:\AI生产力\炫彩智星ai短剧工作站` 目录下：

1. **新建文件�?* `upload-package`
2. **复制以下文件**�?`upload-package` 文件夹：
   - `server/upload-server.js`
   - `server/cleanup-old-images.js`
   - `ecosystem.config.js`

3. **右键 `upload-package` 文件�?* �?**发送到** �?**压缩(zipped)文件�?*
4. 重命名为 `upload-package.zip`

### �?步：在宝塔面板上�?

1. 打开宝塔面板文件管理�?
2. 进入 `/www/wwwroot/` 目录
3. 创建 `upload-service` 文件�?
4. 进入 `/www/wwwroot/upload-service/` 目录
5. 点击 **上传**，选择 `upload-package.zip`
6. 上传完成后，右键 �?**解压**
7. 进入解压后的文件夹，�?`.js` 文件移动�?`/www/wwwroot/upload-service/` 根目�?

---

## 🎯 方式2：逐个文件上传

### 在宝塔面板中操作�?

#### 步骤1：创建目录结�?

```
/www/wwwroot/
├── upload-service/       �?新建文件�?
�?  └── server/           �?新建文件�?
└── uploads/              �?新建文件�?
    └── images/           �?新建文件�?
```

#### 步骤2：上传文�?

进入对应目录，点�?**上传**�?

| 本地文件路径 | 宝塔目标路径 |
|-------------|-------------|
| `server/upload-server.js` | `/www/wwwroot/upload-service/server/` |
| `server/cleanup-old-images.js` | `/www/wwwroot/upload-service/server/` |
| `ecosystem.config.js` | `/www/wwwroot/upload-service/` |

---

## 📝 Nginx配置（手动添加）

**不需要上传Nginx配置文件**，直接在宝塔面板中配置：

### 步骤1：打开网站配置

1. 左侧菜单 �?**网站**
2. 找到 `juxian12345.cn`
3. 点击 **设置** �?**配置文件**

### 步骤2：添加配置（复制粘贴�?

�?`server { listen 443 ssl http2; ...}` 块中，在 `location / { ... }` **之前**添加�?

```nginx
    # 上传文件大小限制
    client_max_body_size 50M;

    # 图片上传API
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
        proxy_connect_timeout 300;
        proxy_send_timeout 300;
        proxy_read_timeout 300;
        send_timeout 300;
    }

    # 静态图片访�?
    location /uploads {
        alias /www/wwwroot/uploads;
        expires 30d;
        add_header Cache-Control "public, immutable";
        add_header Access-Control-Allow-Origin *;
        add_header Access-Control-Allow-Methods 'GET, OPTIONS';
        autoindex off;
    }
```

### 步骤3：保存并重载

1. 点击 **保存**
2. 软件商店 �?Nginx �?设置 �?服务 �?**重载配置**

---

## �?快速检查清�?

上传完成后，检查以下文件是否存在：

```bash
# 在宝塔终端执�?
ls -la /www/wwwroot/upload-service/server/upload-server.js
ls -la /www/wwwroot/upload-service/server/cleanup-old-images.js
ls -la /www/wwwroot/upload-service/ecosystem.config.js
ls -la /www/wwwroot/uploads/images/
```

全部显示文件信息（不报错）即为成功！

---

## 🚀 下一�?

文件上传完成后，继续执行�?

1. **安装依赖**（宝塔终端）�?
   ```bash
   cd /www/wwwroot/upload-service
   npm install express multer cors --save
   ```

2. **启动PM2服务**（详�?BAOTA-DEPLOY.md 步骤4�?

3. **配置定时任务**（详�?BAOTA-DEPLOY.md 步骤5�?

4. **验证部署**：访�?https://juxian12345.cn/api/upload/health
