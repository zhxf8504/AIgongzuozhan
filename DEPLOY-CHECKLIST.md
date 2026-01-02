# 部署检查清单

## 📋 部署前检查

### 服务器环境
- [ ] 服务器可SSH登录（ssh root@43.154.80.163）
- [ ] 已安装宝塔面板
- [ ] 已安装PostgreSQL数据库
- [ ] 已安装Nginx（版本1.26.3）
- [ ] 已安装PM2管理器
- [ ] 已安装Node.js v24.12.0
- [ ] 已配置域名SSL证书（juxian12345.cn）

### 数据库准备
- [ ] PostgreSQL服务正常运行
- [ ] 数据库用户 juxian12345 已创建
- [ ] 用户密码 zhxf8504 已设置
- [ ] 用户有创建数据库权限

### 上传服务器
- [ ] 上传服务器正常运行（端口3002）
- [ ] 可访问 https://juxian12345.cn/api/upload/health
- [ ] 上传目录 /www/wwwroot/uploads/images 存在
- [ ] 上传目录有写入权限

### 文件准备
- [ ] 项目代码已打包（排除node_modules）
- [ ] 已生成 .env.production 文件
- [ ] 已生成部署脚本权限（chmod +x）

---

## 🚀 部署步骤检查

### 第一步：上传项目
- [ ] 项目文件已上传到 /www/wwwroot/dazzling-star
- [ ] 文件已解压完成
- [ ] 项目目录结构正确
  - [ ] backend/ 目录存在
  - [ ] dist/ 或源代码目录存在
  - [ ] scripts/ 目录存在

### 第二步：数据库初始化
- [ ] 运行 init-database.sh 脚本
- [ ] 数据库 dazzling_star 已创建
- [ ] 表结构已导入
- [ ] 可以查看到9张表：
  - [ ] users
  - [ ] user_points
  - [ ] point_transactions
  - [ ] orders
  - [ ] workflows
  - [ ] templates
  - [ ] generations
  - [ ] api_logs
  - [ ] system_config

### 第三步：后端部署
- [ ] 后端依赖已安装（npm install）
- [ ] TypeScript已编译（npm run build）
- [ ] dist/ 目录已生成
- [ ] .env.production 文件已放置在 backend/ 目录
- [ ] logs/ 目录已创建

### 第四步：前端部署
- [ ] 前端依赖已安装
- [ ] 生产版本已构建（npm run build）
- [ ] dist/ 目录已生成
- [ ] 文件已复制到 /www/wwwroot/juxian12345.cn
- [ ] index.html 文件存在

### 第五步：Nginx配置
- [ ] Nginx配置已备份
- [ ] 已添加前端静态文件配置（location /）
- [ ] 已添加后端API代理（location /api/）
- [ ] 保留现有上传API配置（/api/upload, /api/download）
- [ ] Nginx配置测试通过（nginx -t）
- [ ] Nginx已重载（nginx -s reload）

### 第六步：启动后端
- [ ] PM2已启动 dazzling-star-backend
- [ ] 服务状态为 online
- [ ] 端口3001正在监听
- [ ] PM2进程已保存（pm2 save）
- [ ] 开机自启已设置（pm2 startup）

---

## ✅ 部署后验证

### 服务检查
- [ ] **后端服务**
  - [ ] PM2状态：`pm2 list` 显示 dazzling-star-backend online
  - [ ] 端口监听：`netstat -tuln | grep 3001` 有输出
  - [ ] 健康检查：`curl http://localhost:3001/api/health` 返回 200
  - [ ] 日志正常：`pm2 logs dazzling-star-backend --lines 20` 无错误

- [ ] **数据库连接**
  - [ ] 测试连接：`PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -c "SELECT 1;"`
  - [ ] 返回 1 行结果

- [ ] **Nginx配置**
  - [ ] 配置测试：`nginx -t` 通过
  - [ ] 前端可访问：https://juxian12345.cn
  - [ ] 后端API可访问：https://juxian12345.cn/api/health

### 功能测试
- [ ] **用户系统**
  - [ ] 访问前端首页，能看到登录界面
  - [ ] 可以注册新账号
  - [ ] 可以登录
  - [ ] 可以获取用户信息
  - [ ] 点数系统正常显示

- [ ] **工作流创建**
  - [ ] 可以创建新工作流
  - [ ] 可以添加节点
  - [ ] 可以连接节点
  - [ ] 可以保存工作流

- [ ] **AI生成功能**
  - [ ] 角色生成测试
    - [ ] 可以输入角色描述
    - [ ] 可以选择风格和模型
    - [ ] 点击生成，扣除点数
    - [ ] 图片生成成功显示

  - [ ] 场景生成测试
    - [ ] 可以输入场景描述
    - [ ] 图片生成成功

  - [ ] 视频生成测试
    - [ ] 可以选择镜头类型
    - [ ] 视频生成成功（可能需要等待）
    - [ ] 视频可以播放

- [ ] **上传功能**
  - [ ] 图片上传到服务器成功
  - [ ] 返回HTTPS URL
  - [ ] URL可以访问

### 性能检查
- [ ] **响应速度**
  - [ ] 前端首次加载时间 < 3秒
  - [ ] API响应时间 < 500ms
  - [ ] 图片生成时间合理（根据模型不同）

- [ ] **资源使用**
  - [ ] CPU使用率正常（< 80%）
  - [ ] 内存使用正常（后端 < 500MB）
  - [ ] 磁盘空间充足

### 日志检查
- [ ] **后端日志**
  - [ ] `pm2 logs dazzling-star-backend` 无严重错误
  - [ ] 启动日志正常
  - [ ] API调用日志正常

- [ ] **Nginx日志**
  - [ ] 访问日志：`tail -f /www/server/panel/logs/access.log`
  - [ ] 错误日志：`tail -f /www/server/panel/logs/nginx_error.log`
  - [ ] 无异常错误

---

## 🔧 问题排查清单

### 后端无法启动
- [ ] 检查PM2日志：`pm2 logs dazzling-star-backend --lines 50`
- [ ] 检查环境变量：`cat backend/.env.production`
- [ ] 检查端口占用：`netstat -tuln | grep 3001`
- [ ] 检查TypeScript编译：`cd backend && npm run build`
- [ ] 检查Node.js版本：`node -v` 应该是 v24.12.0

### 前端无法访问
- [ ] 检查Nginx配置：`nginx -t`
- [ ] 检查Nginx错误日志：`tail -f /www/server/panel/logs/nginx_error.log`
- [ ] 检查前端文件：`ls -la /www/wwwroot/juxian12345.cn/`
- [ ] 检查SSL证书：浏览器访问应该显示安全锁

### 数据库连接失败
- [ ] 检查PostgreSQL服务：`systemctl status postgresql`
- [ ] 测试连接：`PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -c "SELECT 1;"`
- [ ] 检查后端数据库配置：`grep DB_ backend/.env.production`
- [ ] 查看后端连接日志

### API调用失败
- [ ] 检查CORS配置
- [ ] 检查API密钥是否正确
- [ ] 检查网络连接
- [ ] 查看浏览器控制台错误
- [ ] 检查后端日志中的API调用记录

### AI生成失败
- [ ] 检查AI服务API密钥
- [ ] 检查API额度/余额
- [ ] 查看后端日志中的错误信息
- [ ] 测试网络连接到AI服务
- [ ] 检查提示词是否符合要求

---

## 📊 监控指标

### 每日检查
- [ ] PM2服务状态：`pm2 list`
- [ ] 系统资源使用：`htop` 或 `top`
- [ ] 磁盘空间：`df -h`
- [ ] 数据库大小：`PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -c "\l+"`

### 每周检查
- [ ] 备份数据库
- [ ] 清理旧日志文件
- [ ] 检查系统更新
- [ ] 审查错误日志

---

## 🔐 安全检查

- [ ] JWT密钥已生成且复杂（52字符以上）
- [ ] 数据库密码已修改（不使用默认密码）
- [ ] 防火墙已配置（只开放必要端口）
- [ ] SSL证书有效且未过期
- [ ] API密钥已迁移到后端环境变量
- [ ] 敏感配置文件不在前端暴露
- [ ] 定期备份数据库

---

## 📝 部署完成确认

部署完成后，请确认以下所有项目都已完成：

- [ ] ✅ 所有服务正常运行
- [ ] ✅ 数据库连接正常
- [ ] ✅ 前端可以访问
- [ ] ✅ 后端API正常响应
- [ ] ✅ 用户注册/登录功能正常
- [ ] ✅ AI生成功能正常
- [ ] ✅ 图片上传功能正常
- [ ] ✅ 日志无严重错误
- [ ] ✅ 性能指标正常
- [ ] ✅ 安全配置已完成

**部署负责人签字：**________________  **日期：**____________

**验收人签字：**________________  **日期：**____________

---

**祝贺！如果所有检查项都已完成，你的炫彩智星AI短剧工作站已成功部署！** 🎉
