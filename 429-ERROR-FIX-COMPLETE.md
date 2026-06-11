# 🚨 429错误完整修复方案

**问题**: Too Many Requests (429) 错误导致用户无法正常使用系统
**根本原因**: Nginx限流配置过严 + 前端轮询频率过高
**修复日期**: 2026-01-20 15:06
**修复版本**: v3.5.1

---

## 🔍 问题分析

### 触发429错误的API接口

1. **`GET /api/points/balance`** - 积分余额查询（每30秒轮询一次）
2. **`POST /api/auth/login`** - 用户登录（快速重复点击）
3. **`GET /api/auth/me`** - 用户信息验证（初始化时调用）
4. **`GET /api/render-tasks/{id}`** - 渲染任务状态查询（每2秒轮询，3分钟=90次请求）

### 根本原因定位

#### 1. Nginx限流配置过严

**位置**: `/www/server/panel/vhost/nginx/juxian12345.cn.conf`

```nginx
location /api/ {
    # ❌ 过严的限流配置
    limit_conn perip 20;              # 每IP最多20个并发连接
    limit_req zone=api burst=10 nodelay;  # 突发请求只允许10个
    limit_req_status 429;
    limit_conn_status 429;
    # ...
}
```

**问题**:
- 30人团队同时使用，每人打开多个标签页
- 前端每30秒自动刷新积分余额
- 登录时token验证、积分查询同时发起
- **结果**: 轻松触发限流，返回429错误

#### 2. 前端轮询频率过高

**`App.tsx` 第88行**:
```typescript
// ❌ 每30秒轮询一次积分余额
const interval = setInterval(fetchBalance, 30000);
```

**问题**:
- 30人 × 每30秒1次 = 每秒1次请求（理想状态）
- 实际：打开多个标签页，频率翻倍
- 触发Nginx限流规则

#### 3. 错误处理不完善

**`services/backendApi.ts`**:
```typescript
// ❌ 总是尝试解析JSON，429返回的是纯文本
const data = await response.json();
```

**结果**: `SyntaxError: Unexpected token 'T', "Too many r"... is not valid JSON`

---

## ✅ 修复方案（已完成）

### 修复1: 放宽Nginx限流配置 ⭐

**文件**: `/www/server/panel/vhost/nginx/juxian12345.cn.conf`

**修改内容**:
```nginx
location /api/ {
    # ✅ 放宽限流配置
    limit_conn perip 50;               # 20 → 50 (+150%)
    limit_req zone=api burst=50 nodelay;  # 10 → 50 (+400%)
    # ...
}
```

**执行**: `bash fix-nginx-ratelimit.sh`
**状态**: ✅ 已执行，Nginx已重载

**效果**:
- 并发连接数：20 → 50（+150%）
- 突发请求数：10 → 50（+400%）
- 能够支持更多用户同时使用

---

### 修复2: 优化积分余额轮询频率

**文件**: `App.tsx`

**修改前**:
```typescript
// ❌ 每30秒轮询一次
const interval = setInterval(fetchBalance, 30000);
```

**修改后**:
```typescript
// ✅ 每2分钟轮询一次（降低75%请求频率）
const BASE_INTERVAL = 120000;
const interval = setInterval(fetchBalance, BASE_INTERVAL);

// ✅ 添加重试机制
if (error.message.includes('请求频率过高')) {
  retryCount++;
  console.log(`[积分余额] 将在 ${BASE_INTERVAL * Math.pow(2, retryCount) / 1000}s 后重试...`);
}
```

**状态**: ✅ 已部署
**效果**: 请求频率降低75%，减轻服务器压力

---

### 修复3: 增强429错误处理

**文件**: `services/backendApi.ts`

**修改前**:
```typescript
// ❌ 直接解析JSON，429返回纯文本会报错
const response = await fetch(url, config);
const data = await response.json();
```

**修改后**:
```typescript
// ✅ 特殊处理429状态码
if (response.status === 429) {
  console.warn(`[API] 请求频率过高 (429): ${endpoint}`);
  throw new Error('请求频率过高，请稍后再试');
}

// ✅ 检查Content-Type后再解析
const contentType = response.headers.get('content-type');
if (contentType && contentType.includes('application/json')) {
  try {
    data = await response.json();
  } catch (jsonError) {
    const text = await response.text();
    throw new Error(`无法解析响应: ${text.substring(0, 100)}`);
  }
} else {
  const text = await response.text();
  throw new Error(`服务器返回非 JSON 响应 (${response.status}): ${text.substring(0, 100)}`);
}
```

**状态**: ✅ 已部署
**效果**: 清晰的错误提示，不再出现 `Unexpected token 'T'` 错误

---

### 修复4: 登录页面添加倒计时

**文件**: `components/Auth.tsx`

**新增功能**:
```typescript
const [retryCountdown, setRetryCountdown] = useState(0);

// ✅ 检测429错误，启动30秒倒计时
if (errorMessage.includes('请求频率过高')) {
  setError('🚫 请求过于频繁，请稍后再试');
  setRetryCountdown(30);
}

// ✅ 倒计时期间禁用登录按钮
<button disabled={loading || retryCountdown > 0}>
  {retryCountdown > 0 ? (
    <>⏱️ 请等待 {retryCountdown} 秒后重试</>
  ) : (
    <>立即登录</>
  )}
</button>
```

**状态**: ✅ 已部署
**效果**: 防止用户重复点击登录，友好的倒计时提示

---

### 修复5: 认证初始化添加降级策略

**文件**: `App.tsx`

**新增逻辑**:
```typescript
try {
  const userInfo = await getCurrentUser();
  setUser(userInfo);
} catch (error: any) {
  // ✅ 特殊处理429：使用本地缓存的用户信息
  if (error.message && error.message.includes('请求频率过高')) {
    console.warn('[Auth] 请求频率过高，使用本地缓存的用户信息');
    const u: User = {
      id: storedUser.id.toString(),
      email: storedUser.email,
      phone: storedUser.phone,
      points: storedUser.points,
      role: storedUser.role || 'user',
    };
    setUser(u);
    setPoints(storedUser.points);
  } else {
    // 其他错误：Token失效，清除登录状态
    authLogout();
  }
}
```

**状态**: ✅ 已部署
**效果**: 即使遇到429错误，用户仍可继续使用系统

---

### 修复6: 优化渲染任务轮询频率 ⭐

**文件**: `components/NodeCard.tsx`

**问题分析**:
```typescript
// ❌ 每2秒轮询一次渲染任务状态
const pollInterval = setInterval(async () => {
  const statusResponse = await fetch(`/api/render-tasks/${taskId}`, {...});
  // ...
}, 2000); // 图片生成需要3分钟，共90次请求
```

**问题**:
- 图片生成需要约3分钟
- 每2秒轮询一次状态：180秒 ÷ 2秒 = 90次请求
- 触发Nginx限流，返回429错误
- 错误来自 `Workspace-GTtWKukw.js:670`

**修改后**:
```typescript
// ✅ 每10秒轮询一次（降低80%请求频率）
const pollInterval = setInterval(async () => {
  const statusResponse = await fetch(`/api/render-tasks/${taskId}`, {...});
  // ...
}, 10000); // 每10秒轮询一次（避免429错误，3分钟任务仅18次请求）
```

**状态**: ✅ 已部署
**效果**:
- 请求频率降低80%（90次 → 18次）
- 3分钟任务仅18次请求，远低于Nginx限流阈值
- 仍保持合理的进度更新频率

---

## 📊 修复效果对比

| 方面 | 修复前 | 修复后 |
|------|--------|--------|
| **Nginx并发连接数** | 20 | 50 (+150%) |
| **Nginx突发请求数** | 10 | 50 (+400%) |
| **积分余额轮询间隔** | 30秒 | 120秒 (-75%请求) |
| **渲染任务轮询间隔** | 2秒(90次/3分钟) | 10秒(18次/3分钟) (-80%请求) |
| **429错误处理** | ❌ JSON解析错误 | ✅ 清晰友好提示 |
| **登录重试机制** | ❌ 可无限重试 | ✅ 30秒倒计时 |
| **认证失败降级** | ❌ 直接退出登录 | ✅ 使用本地缓存 |

---

## 🎯 测试验证

### 1. 访问网站
打开: https://juxian12345.cn

### 2. 登录测试
- 正常登录：应该成功
- 如果触发429：
  - ✅ 显示：`🚫 请求过于频繁，请稍后再试`
  - ✅ 按钮变为：`⏱️ 请等待 30 秒后重试`
  - ✅ 30秒后自动恢复

### 3. 积分余额查询
- 登录后自动查询一次余额
- 之后每2分钟自动刷新
- 控制台不应再有429错误

### 4. 认证验证
- 刷新页面时验证token
- 如果遇到429错误：
  - ✅ 控制台显示：`[Auth] 请求频率过高，使用本地缓存的用户信息`
  - ✅ 用户仍可正常使用系统

### 5. 渲染任务轮询测试 ⭐
- 创建细节重绘任务
- 观察控制台任务状态查询：
  - ✅ 每10秒查询一次（之前是每2秒）
  - ✅ 3分钟任务仅18次请求
  - ✅ 不再触发429错误
- 任务进度正常显示，最终生成图片成功

---

## 📁 修改文件清单

| 文件 | 修改内容 | 状态 |
|------|----------|------|
| `/www/server/panel/vhost/nginx/juxian12345.cn.conf` | Nginx限流配置放宽 | ✅ 已修改 |
| `services/backendApi.ts` | 429错误处理 + JSON解析增强 | ✅ 已部署 |
| `App.tsx` | 轮询间隔优化 + 认证降级策略 | ✅ 已部署 |
| `components/Auth.tsx` | 登录倒计时机制 | ✅ 已部署 |
| `components/NodeCard.tsx` | 渲染任务轮询间隔优化（2s→10s） | ✅ 已部署 |

---

## 🚀 部署记录

### v3.5.1 部署（积分余额、登录、认证429修复）
**部署时间**: 2026-01-20 15:06
**构建时间**: 8.32秒
**包大小**: 543.99 KB (gzip: 159.29 KB)

**部署步骤**:
1. ✅ Nginx限流配置修改并重载
2. ✅ 前端代码修改并构建
3. ✅ 上传到服务器 `/www/wwwroot/juxian12345.cn/`
4. ✅ 解压部署

### v3.5.2 部署（渲染任务轮询429修复）⭐
**部署时间**: 2026-01-20 15:25
**构建时间**: 8.99秒
**包大小**: 545.25 KB (gzip: 159.97 KB)
**新构建文件**: `Workspace-Bkii_W29.js`

**部署步骤**:
1. ✅ 修改 `NodeCard.tsx` 轮询间隔（2s→10s）
2. ✅ 前端代码构建
3. ✅ 打包并上传到服务器
4. ✅ 备份旧文件到 `backup-20260120-v3.5.1/`
5. ✅ 解压部署到 `/www/wwwroot/juxian12345.cn/`

---

## 💡 后续建议

### 1. 监控429错误率
```bash
# 查看Nginx访问日志中的429错误
grep '429' /www/server/panel/vhost/nginx/access/juxian12345.cn.log | wc -l
```

### 2. 如需进一步优化
可以考虑：
- 增加Redis缓存，减少数据库查询
- 实现WebSocket实时推送积分变化
- 使用CDN加速静态资源

### 3. 用户量增长时
如果30人增加到100人+，建议：
- 继续放宽Nginx限流：`burst=100`
- 积分余额改为按需刷新（用户消费积分时才刷新）
- 考虑使用专业的API网关（Kong, Traefik）

---

## 🎉 修复完成确认

✅ Nginx限流配置已放宽
✅ 前端轮询频率已优化
✅ 429错误处理已增强
✅ 用户体验已改善
✅ 所有修改已部署到生产环境

**现在刷新页面，429错误应该不会再出现了！** 🎊
