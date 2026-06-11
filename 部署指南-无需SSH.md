# 部署指南（无需SSH，超简单）

## 📦 修改内容总览

### ✅ 前端修改（3个文件，本地立即生效）
```
.claude\炫彩智星ai短剧工作站\
├── services\storyboardGenerationService.ts  ← 智能延迟机制
└── services\queue\index.ts                  ← 并发数改为1
```

### 🔄 后端修改（1个文件，需上传服务器）
```
server\
└── upload-server.cjs  ← 添加速率限制中间件
```

---

## 🚀 部署步骤

### 第一步：部署前端修改（本地，1分钟）

**前端修改已经完成，只需重启前端项目即可生效！**

#### 如果前端正在运行：

**方法1：Ctrl+C 停止 → 重新启动**
```bash
# 1. 在前端运行的终端按 Ctrl+C 停止

# 2. 重新启动
cd "F:\AI生产力\.claude\炫彩智星ai短剧工作站"
npm run dev
```

**方法2：直接刷新浏览器**
```
如果使用了热更新（HMR），Vite会自动重新加载
直接刷新浏览器页面即可
```

---

### 第二步：部署后端修改（3种方法任选1种）

由于服务器封了你的IP，SSH连不上，可以用以下方法上传：

---

#### 方法A：宝塔面板文件管理（推荐，最简单，2分钟）

**步骤1：登录宝塔面板**
```
https://43.154.80.163:8888
```

**步骤2：打开文件管理器**
```
左侧菜单 → 文件 → /www/wwwroot/dazzling-star/server/
```

**步骤3：备份原文件**
```
1. 找到 upload-server.cjs
2. 右键 → 重命名 → upload-server.cjs.backup
```

**步骤4：上传新文件**
```
1. 点击【上传】按钮
2. 选择本地文件：F:\AI生产力\.claude\炫彩智星ai短剧工作站\server\upload-server.cjs
3. 等待上传完成
```

**步骤5：安装新依赖**
```
1. 在宝塔面板，点击【终端】
2. 执行命令：
   cd /www/wwwroot/dazzling-star/server
   npm install express-rate-limit --save
```

**步骤6：重启服务器**
```
1. 在宝塔面板，找到【软件商店】→【Node项目管理】
2. 找到 upload-server 项目
3. 点击【重启】

或者在终端执行：
kill -9 $(lsof -ti:3003)
nohup node /www/wwwroot/dazzling-star/server/upload-server.cjs > upload-server.log 2>&1 &
```

**步骤7：验证启动**
```
在本地浏览器访问：
https://juxian12345.cn/api/upload/health

期望看到：
{"status":"ok","service":"upload-server","port":3003,...}
```

---

#### 方法B：通过FTP上传（传统方法，5分钟）

**步骤1：打开宝塔面板FTP设置**
```
宝塔面板 → FTP → 添加FTP账号
用户名：dazzling_star
密码：[自己设置]
根目录：/www/wwwroot/dazzling-star/
```

**步骤2：使用FTP客户端上传**

推荐工具：
- FileZilla（免费）：https://filezilla-project.org/
- WinSCP（免费）：https://winscp.net/

连接信息：
```
主机：43.154.80.163
端口：21
用户名：dazzling_star
密码：[你设置的密码]
```

**步骤3：上传文件**
```
上传 upload-server.cjs 到 /server/ 目录
```

**步骤4：重启服务器**（同方法A步骤5-7）

---

#### 方法C：切换手机热点上传（临时方案，3分钟）

**适用场景**：如果你有手机热点

**步骤1：开启手机热点**
```
手机 → 设置 → 个人热点 → 开启
```

**步骤2：电脑连接热点**
```
电脑连接手机热点（换个IP，绕过服务器封禁）
```

**步骤3：使用SCP上传**
```bash
scp -i ~/.ssh/dazzling_deploy "F:\AI生产力\.claude\炫彩智星ai短剧工作站\server\upload-server.cjs" root@43.154.80.163:/www/wwwroot/dazzling-star/server/
```

**步骤4：SSH登录并重启**
```bash
ssh -i ~/.ssh/dazzling_deploy root@43.154.80.163

cd /www/wwwroot/dazzling-star/server
npm install express-rate-limit --save
kill -9 $(lsof -ti:3003)
nohup node upload-server.cjs > upload-server.log 2>&1 &
exit
```

**步骤5：断开热点，恢复宽带**

---

## ✅ 验证部署成功

### 1. 前端验证（本地测试）

```bash
# 前端应该正常启动
npm run dev

# 浏览器访问
http://localhost:5174
```

**测试AI分镜生成**：
- 点击生成45个动态提示词
- 观察控制台日志：
  ```
  ⏳ 延迟2秒，避免速率限制...
  ✅ 第X个完成
  ```

---

### 2. 后端验证（服务器）

**方法1：浏览器测试**
```
访问：https://juxian12345.cn/api/upload/health

期望看到：
{
  "status": "ok",
  "service": "upload-server",
  "port": 3003,
  ...
}
```

**方法2：命令行测试**
```bash
curl https://juxian12345.cn/api/upload/health
```

**方法3：检查后端日志**
```
宝塔面板 → 终端 → 执行：
tail -f /www/wwwroot/dazzling-star/server/upload-server.log

期望看到启动日志：
╔════════════════════════════════════════╗
║     图片上传下载服务器已启动           ║
╚════════════════════════════════════════╝
📌 端口: 3003
```

---

## 🎉 部署完成检查清单

- [ ] 前端已重启（npm run dev）
- [ ] 后端文件已上传
- [ ] 后端依赖已安装（express-rate-limit）
- [ ] 后端服务已重启
- [ ] API健康检查通过
- [ ] AI分镜生成测试通过

---

## 📊 优化效果预期

### 优化前：
- ❌ 45次快速请求
- ❌ 频繁触发429错误
- ❌ 服务器封禁IP
- ❌ 显示"与后台断开"

### 优化后：
- ✅ 智能动态延迟（2-10秒）
- ✅ 串行执行（并发1）
- ✅ 后端主动限流（60次/分钟）
- ✅ 预计耗时：3-5分钟
- ✅ 成功率：99%+

---

## ❓ 常见问题

### Q1：宝塔面板打不开怎么办？
可能面板端口也被封了，需要切换手机热点后访问

### Q2：上传后还是显示"与后台断开"？
检查：
1. 后端服务是否启动（lsof -ti:3003）
2. 依赖是否安装（npm list express-rate-limit）
3. 日志是否有报错（tail -f upload-server.log）

### Q3：前端修改没生效？
1. 确认修改的文件路径正确
2. 重启前端项目（Ctrl+C → npm run dev）
3. 清除浏览器缓存（Ctrl+Shift+Delete）

### Q4：后续还会被封吗？
**短期**：前端智能延迟 + 后端限流，基本不会再触发
**长期**：需要在服务器添加IP白名单（等IP解封后操作）

---

## 📞 需要帮助？

- 完整方案：`防封禁完整方案.md`
- 快速解封：`快速解封指南.md`
- VNC解封：`VNC紧急解封.md`
