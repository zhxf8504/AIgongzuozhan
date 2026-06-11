# 令牌池系统使用指南

## 📚 目录

1. [系统简介](#系统简介)
2. [快速开始](#快速开始)
3. [配置令牌](#配置令牌)
4. [工作原理](#工作原理)
5. [监控与调试](#监控与调试)
6. [常见问题](#常见问题)

---

## 🎯 系统简介

令牌池系统通过**轮询多个API令牌**来解决单一令牌的速率限制问题，支持：

- **KegeAI** - 科技AI图片生成API
- **Volcano** - 火山引擎视频生成API
- **MiniMax** - 海螺AI服务

### 核心优势

✅ **分散负载**：N个令牌 = N倍速率限制容量
✅ **自动切换**：检测速率限制自动切换到下一个令牌
✅ **智能阻止**：被限速的令牌临时跳过（默认60秒）
✅ **统计监控**：实时查看每个令牌的使用情况

---

## 🚀 快速开始

### 第一步：创建配置文件

复制示例配置并重命名：

```bash
cd server
cp tokenConfig.example.js tokenConfig.js
```

### 第二步：编辑配置文件

打开 `tokenConfig.js`，填入你的多个API令牌：

```javascript
module.exports = {
  // KegeAI API 令牌（至少2个）
  kegeai: [
    'sk-xxx-account1',
    'sk-yyy-account2',
    'sk-zzz-account3',
  ],

  // 火山引擎 API 令牌（至少2个）
  volcano: [
    '50201278-fa96-48bf-91ef-b6b01a541ccc', // 现有令牌
    'your-volcano-token-2',
    'your-volcano-token-3',
  ],

  // 海螺(MiniMax) API 令牌（至少2个）
  minimax: [
    'minimax-token-1',
    'minimax-token-2',
    'minimax-token-3',
  ]
};
```

### 第三步：启动服务器

```bash
node upload-server.cjs
```

成功启动后会看到：

```
🎯 多服务令牌池管理器已启动
   KegeAI: 3 个令牌
   Volcano: 3 个令牌
   MiniMax: 3 个令牌
```

---

## ⚙️ 配置令牌

### 获取令牌的途径

#### 1️⃣ KegeAI

- 访问：https://api.kegeai.top
- 注册账号 → 获取 API Key
- 可以创建多个账号获取多个令牌

#### 2️⃣ 火山引擎

- 访问：https://console.volcengine.com
- 开通视频生成服务
- 创建 API Key
- 可以使用企业账号的多个子账号

#### 3️⃣ 海螺(MiniMax)

- 访问：https://api.minimax.chat
- 注册账号 → 获取 API Key
- 支持多账号

### 令牌数量建议

| 用户量级 | 每服务令牌数 | 说明 |
|---------|------------|------|
| 个人测试 | 1-2个 | 基础使用 |
| 小团队 | 2-3个 | 轻度并发 |
| 中型项目 | 3-5个 | 中度并发 |
| 生产环境 | 5-10个 | 高并发场景 |

---

## 🔧 工作原理

### 1. 轮询算法

```
令牌池: [Token1, Token2, Token3]
索引:    ^

请求1 → Token1 → 索引移动 → ^
请求2 → Token2 → 索引移动 → ^
请求3 → Token3 → 索引移动 → ^
请求4 → Token1 → 索引循环 → ^
```

### 2. 速率限制检测

当API返回以下错误时，系统自动标记令牌：

- HTTP状态码 `429` (Too Many Requests)
- 错误消息包含 `"rate limit"`
- 错误消息包含 `"too many"`

### 3. 智能跳过

被标记的令牌会临时阻止使用（默认60秒）：

```
令牌池: [Token1, Token2(🚫), Token3]

请求1 → Token1 ✅
请求2 → 跳过Token2(被阻止) → Token3 ✅
请求3 → Token1 ✅

60秒后 → Token2 自动解除阻止 ✅
```

### 4. 统计记录

系统为每个令牌记录：

- **总请求数** (totalRequests)
- **成功请求数** (successRequests)
- **失败请求数** (failedRequests)
- **限速次数** (rateLimitCount)
- **最后使用时间** (lastUsedAt)
- **阻止状态** (isBlocked)

---

## 📊 监控与调试

### 查看统计信息（API）

```bash
# 获取统计JSON
curl https://juxian12345.cn/api/tokens/stats

# 响应示例
{
  "success": true,
  "data": {
    "kegeai": {
      "serviceName": "KegeAI",
      "totalTokens": 3,
      "currentIndex": 1,
      "tokenStats": [...]
    },
    ...
  }
}
```

### 打印统计到控制台

```bash
# 触发打印
curl -X POST https://juxian12345.cn/api/tokens/print-stats
```

控制台输出：

```
📊 [Volcano] 令牌池统计:
   总令牌数: 3
   当前索引: 2

   令牌 #1: 5020***1ccc
      总请求: 45
      成功: 43 (95.6%)
      失败: 2
      限速次数: 1
      最后使用: 2026-01-02T12:34:56.789Z
      状态: ✅ 可用

   令牌 #2: your***en-2
      总请求: 38
      成功: 38 (100.0%)
      失败: 0
      限速次数: 0
      最后使用: 2026-01-02T12:35:01.234Z
      状态: 🚫 已阻止
```

### 服务器日志

实时观察令牌使用情况：

```bash
tail -f server/logs/upload-server.log
```

关键日志：

- `🔑 [服务名] 使用令牌 #X/Y` - 令牌使用
- `⏭️  [服务名] 跳过被阻止的令牌` - 跳过阻止的令牌
- `🚫 [服务名] 令牌触发速率限制` - 检测到限速
- `✅ [服务名] 令牌已解除阻止` - 自动解除阻止

---

## ❓ 常见问题

### Q1: 如何知道我需要多少个令牌？

**A:** 观察日志中的限速频率：

- 如果经常看到 `🚫 触发速率限制`，说明令牌不够
- 建议：每小时触发 >3 次限速 → 增加令牌

### Q2: 某个令牌失效了怎么办？

**A:** 有两种方式：

1. **自动处理**：系统检测到错误后会自动跳过该令牌
2. **手动删除**：编辑 `tokenConfig.js`，删除失效令牌，重启服务器

### Q3: 令牌会自动解除阻止吗？

**A:** 会！默认60秒后自动解除。可以在代码中调整：

```javascript
tokenPoolManager.markRateLimited('volcano', token, 120000); // 阻止120秒
```

### Q4: 如何查看哪个令牌性能最好？

**A:** 调用统计API，查看 `successRate`（成功率）：

```bash
curl https://juxian12345.cn/api/tokens/stats | jq
```

选择成功率最高、限速次数最少的令牌。

### Q5: 配置文件会被上传到GitHub吗？

**A:** 不会！`tokenConfig.js` 已在 `.gitignore` 中，不会被Git跟踪。

但**务必确保**：
- 不要将 `tokenConfig.js` 添加到版本控制
- 只上传 `tokenConfig.example.js` 示例文件

### Q6: 单个令牌速率限制是多少？

**A:** 各服务限制不同（示例）：

- **KegeAI**: 60次/分钟
- **火山引擎**: 20次/分钟
- **MiniMax**: 100次/分钟

具体以官方文档为准。

### Q7: 可以动态添加令牌吗？

**A:** 当前版本需要重启服务器。未来可以实现热更新。

临时方案：
1. 编辑 `tokenConfig.js`
2. 重启服务器：`pm2 restart upload-server` 或 `Ctrl+C` 然后重新运行

---

## 🛠️ 高级配置

### 自定义阻止时长

修改 `upload-server.cjs` 中的阻止时长：

```javascript
// 火山引擎限速后阻止3分钟
tokenPoolManager.markRateLimited('volcano', VOLCANO_API_KEY, 180000);
```

### 优先级令牌（未来功能）

可以扩展令牌池支持优先级：

```javascript
const tokenConfig = {
  volcano: [
    { token: 'token1', priority: 10 },  // 高优先级
    { token: 'token2', priority: 5 },   // 中优先级
    { token: 'token3', priority: 1 },   // 低优先级（备用）
  ]
};
```

---

## 📝 更新日志

### v1.0.0 (2026-01-02)

- ✅ 初始版本
- ✅ 支持 KegeAI, Volcano, MiniMax
- ✅ 轮询算法
- ✅ 速率限制检测
- ✅ 统计监控API

---

## 💡 技术支持

遇到问题？

1. 查看服务器日志：`tail -f upload-server.log`
2. 查看令牌统计：`curl https://juxian12345.cn/api/tokens/stats`
3. 检查配置文件：确保 `tokenConfig.js` 格式正确
4. 联系开发者：提供日志和统计信息

---

**祝你使用愉快！🎉**
