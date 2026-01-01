# 图片上传服务 - 快速开始指南

## 🎯 目标

将图片上传功能部署到腾讯云服务器，实现本地测试上传节点。

---

## ⚡ 快速部署（推荐）

### Windows用户

1. **打开Git Bash**（或安装WSL）

2. **运行部署脚本**
   ```bash
   cd "F:\AI生产力\炫彩智星ai短剧工作站"
   bash server/deploy.sh
   ```

3. **等待部署完成**（约2-3分钟）
   - 脚本会自动连接服务器
   - 上传代码文件
   - 安装依赖
   - 配置Nginx
   - 启动PM2服务

4. **验证服务**
   打开浏览器访问：
   ```
   https://juxian12345.cn/api/upload/health
   ```

   看到以下返回表示成功：
   ```json
   {
     "status": "ok",
     "service": "upload-server",
     "port": 3002
   }
   ```

---

## 🧪 本地测试

### 测试1：健康检查

浏览器访问：
```
https://juxian12345.cn/api/upload/health
```

### 测试2：使用应用测试上传

1. **运行本地应用**
   ```bash
   cd "F:\AI生产力\炫彩智星ai短剧工作站"
   npm run dev
   ```

2. **创建测试工作流**
   - 角色节点 → 生成图片
   - 超分节点 → 超分处理
   - 上传节点 → 上传到服务器

3. **点击上传**
   - 观察上传进度条
   - 查看返回的HTTPS URL
   - 点击URL预览图片

---

## 📊 查看服务状态

### SSH连接服务器

```bash
ssh root@43.154.80.163
# 密码：Zhxf8504
```

### PM2服务管理

```bash
# 查看服务状态
pm2 status

# 查看实时日志
pm2 logs upload-server

# 重启服务
pm2 restart upload-server
```

### 查看上传的图片

```bash
# 列出所有上传的图片
ls -lh /var/www/uploads/images/

# 查看目录大小
du -sh /var/www/uploads/images/
```

---

## ❓ 常见问题

### Q1：部署脚本连接失败

**检查网络**：
```bash
ping 43.154.80.163
```

**检查SSH端口**：
```bash
ssh -p 22 root@43.154.80.163
```

### Q2：上传失败，返回404

**检查PM2服务**：
```bash
ssh root@43.154.80.163 'pm2 status'
```

**重启服务**：
```bash
ssh root@43.154.80.163 'pm2 restart upload-server'
```

### Q3：图片访问失败（HTTPS URL打不开）

**检查Nginx配置**：
```bash
ssh root@43.154.80.163 'nginx -t'
```

**检查文件是否存在**：
```bash
ssh root@43.154.80.163 'ls /var/www/uploads/images/'
```

---

## 📚 更多信息

- 详细部署文档：`server/DEPLOY.md`
- Product Spec：`Product-Spec.md`（查看上传节点配置说明）
- 变更记录：`Product-Spec-CHANGELOG.md`（v1.14）

---

## 🎉 完成！

部署成功后，你可以：
- 在本地应用中使用上传节点
- 图片将自动上传到腾讯云服务器
- 获得永久HTTPS访问URL
- 24小时后自动清理，节省空间

如有问题，请查看 `server/DEPLOY.md` 获取详细帮助。
