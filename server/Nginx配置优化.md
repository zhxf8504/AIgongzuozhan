# Nginx 配置优化指南（解决超时和上传限制）

## 🔍 需要检查的Nginx配置项

AI分镜生成服务涉及：
- ✅ 大文件上传（Base64图片，可能50MB+）
- ✅ 长时间等待（视频生成，最长10分钟）
- ✅ 高频请求（45次请求/3-5分钟）

**如果Nginx配置不当，会出现：**
- ❌ 413 Request Entity Too Large（请求体过大）
- ❌ 504 Gateway Timeout（网关超时）
- ❌ 502 Bad Gateway（网关错误）

---

## 📋 必需的Nginx配置

### 配置项1：client_max_body_size（请求体大小）

**作用**：限制客户端上传文件的最大大小

**推荐值**：100M（支持大Base64图片和溶图）

**默认值**：1M（太小！）

---

### 配置项2：proxy_read_timeout（代理读取超时）

**作用**：Nginx等待后端响应的最大时间

**推荐值**：600s（10分钟，支持视频生成）

**默认值**：60s（太短！）

---

### 配置项3：proxy_connect_timeout（代理连接超时）

**作用**：Nginx连接后端的最大时间

**推荐值**：60s

**默认值**：60s（通常够用）

---

### 配置项4：proxy_send_timeout（代理发送超时）

**作用**：Nginx向后端发送数据的最大时间

**推荐值**：300s

**默认值**：60s（可能不够）

---

## 🛠️ 配置方法（宝塔面板，最简单）

### 方法A：通过宝塔面板配置（推荐，2分钟）

#### 步骤1：登录宝塔面板
```
https://43.154.80.163:8888
```

#### 步骤2：打开网站设置
```
左侧菜单 → 网站 → 找到 juxian12345.cn → 点击【设置】
```

#### 步骤3：修改Nginx配置
```
点击【配置文件】标签
```

#### 步骤4：添加/修改配置

**找到 `server { ... }` 块，在里面添加：**

```nginx
server {
    # ... 其他配置 ...

    # ========== AI分镜生成优化配置 ==========

    # 1. 允许上传大文件（支持Base64图片和溶图）
    client_max_body_size 100M;

    # 2. 客户端请求体缓冲区大小
    client_body_buffer_size 10M;

    # 3. 客户端请求超时时间
    client_body_timeout 300s;

    # 4. 发送响应超时时间
    send_timeout 300s;

    # ==========================================

    # API代理配置（如果有的话）
    location /api/ {
        proxy_pass http://127.0.0.1:3003;

        # ========== 代理超时配置 ==========

        # 连接后端超时（60秒够用）
        proxy_connect_timeout 60s;

        # 读取后端响应超时（10分钟，支持视频生成）
        proxy_read_timeout 600s;

        # 向后端发送数据超时（5分钟）
        proxy_send_timeout 300s;

        # ==================================

        # 代理请求头
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 缓冲区配置
        proxy_buffering on;
        proxy_buffer_size 16k;
        proxy_buffers 8 16k;
        proxy_busy_buffers_size 32k;
    }

    # ... 其他配置 ...
}
```

#### 步骤5：保存并重启Nginx
```
1. 点击【保存】按钮
2. 宝塔面板会自动检查配置语法
3. 如果提示"配置正确"，点击【重启】
4. 等待Nginx重启完成
```

---

## 🔧 完整配置示例

### 完整的Nginx配置文件示例

```nginx
server {
    listen 80;
    listen 443 ssl http2;
    server_name juxian12345.cn;

    # SSL证书配置（如果有）
    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    # ========== 全局优化配置 ==========

    # 允许上传大文件
    client_max_body_size 100M;
    client_body_buffer_size 10M;
    client_body_timeout 300s;
    send_timeout 300s;

    # 启用Gzip压缩
    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
    gzip_min_length 1024;

    # ==================================

    # 静态文件（前端）
    location / {
        root /www/wwwroot/dazzling-star/dist;
        index index.html;
        try_files $uri $uri/ /index.html;
    }

    # 上传的图片
    location /uploads/ {
        alias /www/wwwroot/uploads/;
        expires 7d;
        add_header Cache-Control "public, immutable";
    }

    # API代理（后端）
    location /api/ {
        proxy_pass http://127.0.0.1:3003;

        # ========== 代理超时配置 ==========
        proxy_connect_timeout 60s;
        proxy_read_timeout 600s;      # 10分钟
        proxy_send_timeout 300s;      # 5分钟
        # ==================================

        # 代理请求头
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # 缓冲区配置
        proxy_buffering on;
        proxy_buffer_size 16k;
        proxy_buffers 8 16k;
        proxy_busy_buffers_size 32k;

        # 禁用缓存（API请求不缓存）
        proxy_no_cache 1;
        proxy_cache_bypass 1;
    }

    # 访问日志
    access_log /www/wwwlogs/juxian12345.cn.log;
    error_log /www/wwwlogs/juxian12345.cn.error.log;
}
```

---

## ✅ 验证配置是否生效

### 方法1：测试大文件上传

```bash
# 本地测试（创建一个50MB的测试文件）
curl -X POST https://juxian12345.cn/api/upload/health \
  -H "Content-Type: application/json" \
  -d '{"test":"data"}' \
  -v
```

**期望结果**：
- ✅ 返回200状态码
- ✅ 无 413 错误

---

### 方法2：测试长时间请求

```bash
# 测试长时间等待（模拟视频生成）
curl -X POST https://juxian12345.cn/api/proxy/kegeai/text \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-5.2","messages":[{"role":"user","content":"测试"}]}' \
  -v
```

**期望结果**：
- ✅ 等待时间内不断开连接
- ✅ 无 504 Gateway Timeout 错误

---

### 方法3：检查Nginx日志

```bash
# 宝塔面板 → 终端 → 执行：

# 查看错误日志
tail -n 50 /www/wwwlogs/juxian12345.cn.error.log

# 查看访问日志
tail -n 20 /www/wwwlogs/juxian12345.cn.log
```

**期望结果**：
- ✅ 无 "client intended to send too large body" 错误
- ✅ 无 "upstream timed out" 错误

---

## 🔍 常见问题排查

### 问题1：413 Request Entity Too Large

**原因**：`client_max_body_size` 太小

**解决**：
```nginx
client_max_body_size 100M;  # 改大到100M
```

---

### 问题2：504 Gateway Timeout

**原因**：`proxy_read_timeout` 太短

**解决**：
```nginx
proxy_read_timeout 600s;  # 改大到10分钟
```

---

### 问题3：502 Bad Gateway

**原因1**：后端服务未启动

**解决**：
```bash
# 检查后端服务
lsof -ti:3003

# 如果没输出，说明未启动，重新启动：
cd /www/wwwroot/dazzling-star/server
nohup node upload-server.cjs > upload-server.log 2>&1 &
```

**原因2**：Nginx无法连接后端

**解决**：
```nginx
# 检查 proxy_pass 地址是否正确
proxy_pass http://127.0.0.1:3003;  # 确保端口正确
```

---

### 问题4：Nginx配置语法错误

**检查命令**：
```bash
# 宝塔面板 → 终端 → 执行：
nginx -t
```

**如果提示语法错误**：
1. 检查每行末尾是否有分号 `;`
2. 检查花括号 `{ }` 是否匹配
3. 检查注释是否正确（`#` 开头）

---

## 📊 推荐配置对照表

| 配置项 | 默认值 | 推荐值 | 说明 |
|--------|--------|--------|------|
| client_max_body_size | 1M | **100M** | 支持大Base64图片 |
| proxy_read_timeout | 60s | **600s** | 支持视频生成（10分钟） |
| proxy_send_timeout | 60s | **300s** | 支持大数据上传（5分钟） |
| proxy_connect_timeout | 60s | 60s | 连接超时（够用） |
| client_body_timeout | 60s | **300s** | 客户端上传超时（5分钟） |
| send_timeout | 60s | **300s** | 响应发送超时（5分钟） |

---

## 🎯 快速操作清单

**如果你现在要配置Nginx，按这个顺序操作：**

- [ ] 登录宝塔面板
- [ ] 打开网站设置 → juxian12345.cn
- [ ] 点击【配置文件】标签
- [ ] 添加 `client_max_body_size 100M;`
- [ ] 在 `location /api/` 块中添加：
  - [ ] `proxy_read_timeout 600s;`
  - [ ] `proxy_send_timeout 300s;`
- [ ] 点击【保存】
- [ ] 点击【重启Nginx】
- [ ] 测试：访问 https://juxian12345.cn/api/upload/health

---

## 📞 需要帮助？

- 部署指南：`部署指南-无需SSH.md`
- 完整方案：`防封禁完整方案.md`
- 快速解封：`快速解封指南.md`
