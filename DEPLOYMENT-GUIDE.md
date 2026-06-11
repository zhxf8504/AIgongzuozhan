# 🚀 炫彩智星AI短剧工作站 - 部署指南

**最后更新**: 2026-04-13
**环境**: 生产环境 (juxian12345.cn)
**服务器**: 43.154.80.163 (OpenCloudOS)

---

## 📍 核心路径配置

### 后端服务
- **运行目录**: `/www/wwwroot/dazzling-star/backend/dist/`
- **源代码**: `/www/wwwroot/dazzling-star/backend/src/`
- **PM2进程名**: `dazzling-star-backend`
- **端口**: 3001

### 前端应用
- **部署目录**: `/www/wwwroot/juxian12345.cn/`
- **源代码**: `/www/wwwroot/dazzling-star/`
- **构建输出**: `/www/wwwroot/dazzling-star/dist/`
- **部署方式**: `dist` 内容直接覆盖根目录（不保留 `dist/` 目录）
- **关键文件**: `index.html` + `assets/` 目录
- **端口**: 80/443 (Nginx反向代理)

### 上传服务器
- **运行目录**: `/www/wwwroot/dazzling-star/server/`
- **主文件**: `upload-server.cjs`
- **PM2进程名**: `upload-server`
- **端口**: 3002/3003

### 数据存储
- **图片存储**: `/www/wwwroot/uploads/images/`
- **数据库**: PostgreSQL (localhost:5432)
- **数据库名**: `dazzling_star`

---

## 🔄 部署流程

### 前端部署步骤

```bash
# 1. 本地构建
npm run build

# 2. 上传dist内容到服务器
scp -r dist/* root@43.154.80.163:/www/wwwroot/juxian12345.cn/

# 3. 验证部署
curl -H 'Host: juxian12345.cn' http://43.154.80.163/ | grep '<title>'
```

### 后端部署步骤

```bash
# 1. 本地构建
npm run build

# 2. 上传到服务器
scp -r dist/* root@43.154.80.163:/www/wwwroot/dazzling-star/backend/dist/

# 3. 重启PM2进程
ssh root@43.154.80.163 "pm2 restart dazzling-star-backend"
```

### 上传服务器部署

```bash
# 1. 上传服务器文件
scp -r server/* root@43.154.80.163:/www/wwwroot/dazzling-star/server/

# 2. 重启上传服务
ssh root@43.154.80.163 "pm2 restart upload-server"
```

---

## 📊 服务验证

### 检查所有服务

```bash
# 检查前端
curl -H 'Host: juxian12345.cn' http://localhost/ | grep '<title>'

# 检查后端
curl http://localhost:3001/api/auth/me -H 'Authorization: Bearer test'

# 检查上传服务
curl http://localhost:3002/health

# 检查PM2进程
pm2 list

# 检查端口
netstat -tlnp | grep -E ':(80|443|3001|3002|5432)'
```

### 检查数据库

```bash
# 连接数据库
psql -U postgres -d dazzling_star

# 查看表数量
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public';

# 查看用户数
SELECT COUNT(*) FROM users;
```

---

## 🔐 访问方式

| 服务 | 地址 | 说明 |
|------|------|------|
| 生产环境 | https://juxian12345.cn | 前端应用 |
| 后端API | https://juxian12345.cn/api/ | API网关 |
| 宝塔面板 | https://juxian12345.cn:8888 | 服务器管理 |
| SSH登录 | `ssh -i ~/.ssh/dazzling_star_rsa root@43.154.80.163` | 远程访问 |

---

## 🛠️ 服务管理命令

### PM2管理

```bash
# 查看所有进程
pm2 list

# 重启后端
pm2 restart dazzling-star-backend

# 重启上传服务
pm2 restart upload-server

# 查看后端日志
pm2 logs dazzling-star-backend

# 查看上传服务日志
pm2 logs upload-server

# 停止所有进程
pm2 stop all

# 启动所有进程
pm2 start all
```

### Nginx管理

```bash
# 测试配置
nginx -t

# 重新加载配置
nginx -s reload

# 重启Nginx
systemctl restart nginx

# 查看Nginx状态
systemctl status nginx
```

### 数据库管理

```bash
# 连接数据库
psql -U postgres -d dazzling_star

# 备份数据库
pg_dump -U postgres dazzling_star > backup.sql

# 恢复数据库
psql -U postgres dazzling_star < backup.sql
```

---

## 📞 故障排查

### 前端404问题

```bash
# 确保使用正确的Host头
curl -H 'Host: juxian12345.cn' http://localhost/

# 检查文件是否存在
ls -lah /www/wwwroot/juxian12345.cn/index.html

# 检查Nginx配置
cat /www/server/panel/vhost/nginx/juxian12345.cn.conf | grep -A 5 'location /'

# 重新加载Nginx
nginx -s reload
```

### 后端API无响应

```bash
# 检查进程
pm2 list

# 查看日志
pm2 logs dazzling-star-backend

# 重启服务
pm2 restart dazzling-star-backend

# 检查端口
netstat -tlnp | grep 3001

# 测试连接
curl http://localhost:3001/api/auth/me
```

### 数据库连接失败

```bash
# 检查PostgreSQL
psql -U postgres -d dazzling_star -c "SELECT 1;"

# 检查连接
netstat -tlnp | grep 5432

# 查看PostgreSQL日志
tail -f /var/log/postgresql/postgresql.log
```

### 上传服务无响应

```bash
# 检查进程
pm2 list | grep upload-server

# 查看日志
pm2 logs upload-server

# 重启服务
pm2 restart upload-server

# 检查端口
netstat -tlnp | grep -E ':(3002|3003)'
```

---

## ✅ 部署检查清单

部署前请确保以下项目已完成：

- [ ] 本地代码已提交到Git
- [ ] 前端已执行 `npm run build`
- [ ] 后端已执行 `npm run build`
- [ ] 环境变量已配置正确
- [ ] 数据库备份已完成
- [ ] SSL证书有效期充足
- [ ] 磁盘空间充足（>50GB）
- [ ] 内存充足（>2GB可用）

---

## 📈 性能监控

### 系统资源

```bash
# 查看磁盘使用
df -h /www/wwwroot/

# 查看内存使用
free -h

# 查看CPU使用
top -b -n 1 | head -20

# 查看进程内存
ps aux | grep -E 'node|nginx|postgres' | grep -v grep
```

### 应用性能

```bash
# 查看API响应时间
curl -w "@curl-format.txt" -o /dev/null -s http://localhost:3001/api/auth/me

# 查看Nginx访问日志
tail -f /www/wwwlogs/access.log

# 查看错误日志
tail -f /www/wwwlogs/nginx_error.log
```

---

## 🔄 更新流程

### 更新前端

1. 本地修改代码
2. 执行 `npm run build`
3. 上传 `dist/*` 到 `/www/wwwroot/juxian12345.cn/`
4. 验证: `curl -H 'Host: juxian12345.cn' http://localhost/`

### 更新后端

1. 本地修改代码
2. 执行 `npm run build`
3. 上传 `dist/*` 到 `/www/wwwroot/dazzling-star/backend/dist/`
4. 执行 `pm2 restart dazzling-star-backend`
5. 验证: `curl http://localhost:3001/api/auth/me`

### 更新数据库

1. 创建迁移脚本
2. 在本地测试
3. 上传到服务器
4. 执行迁移
5. 验证数据完整性

---

**状态**: ✅ **生产就绪** - 所有服务正常运行，系统完全可用
