# 性能优化 - 方案B深度优化规划

**创建时间**: 2026-01-07
**版本**: v1.0
**依赖**: 方案A快速优化已完成

---

## 📊 方案A执行总结

### 已完成优化

✅ **6个文件的渐进式轮询优化**:
- `services/engines/minimaxEngine.ts`
- `services/engines/polloEngine.ts`
- `services/engines/kegeaiEngine.ts`
- `services/engines/volcanoEngine.ts`
- `server/upload-server.cjs`
- `backend/src/routes/proxy.ts`

✅ **优化策略**:
- 删除首次查询的5秒延迟
- 实施渐进式轮询：立即 → 2秒 → 3秒 → 5秒
- 统一Volcano轮询次数为120次（10分钟）

✅ **预期效果**:
- 快速任务（10-20秒）：节省 **5-10秒**
- 中等任务（30-60秒）：节省 **3-5秒**
- 长时任务（60秒+）：节省 **2-3秒**

---

## 🎯 方案B深度优化目标

### 核心目标
1. **进一步减少30%+的总体等待时间**
2. **提升用户体验，增加进度反馈**
3. **优化资源利用，减少无效轮询**
4. **建立监控体系，持续优化**

### 预期收益
- 总体等待时间减少：**30-50%**
- 用户焦虑感降低：**显著提升**
- 服务器资源节省：**20-30%**
- 问题定位效率：**提升10倍**

---

## 📋 优化任务清单

### 优先级P1：指数退避策略（关键优化）

**目标**: 智能调整轮询间隔，快速任务快速完成，长时任务节省资源

**实施方案**:
```typescript
// 当前渐进式（固定）
1st: 立即
2nd: 2秒
3rd: 3秒
4th+: 5秒

// 优化为指数退避（动态）
let interval = 1000; // 初始1秒
let maxInterval = 8000; // 最大8秒

while (!completed && retries < maxRetries) {
  await sleep(interval);

  // 查询状态...

  // 动态调整间隔
  if (status === 'processing') {
    interval = Math.min(interval * 1.3, maxInterval); // 增长30%
  } else if (status === 'queued') {
    interval = Math.min(interval * 1.5, maxInterval); // 增长50%
  }

  retries++;
}
```

**预期效果**:
- 快速任务（10-30秒）：总等待时间减少 **40%**
- 中等任务（30-90秒）：总等待时间减少 **25%**
- 长时任务（90秒+）：服务器请求次数减少 **30%**

**影响文件**: 所有6个引擎文件

**预估工时**: 2-3小时

---

### 优先级P1：前端进度反馈系统

**目标**: 让用户知道系统在工作，减少焦虑感

**实施方案**:

#### 1. 实时进度显示
```typescript
// 在NodeCard组件中添加进度状态
interface NodeStatus {
  status: 'idle' | 'submitting' | 'polling' | 'completed' | 'failed';
  progress: number; // 0-100
  elapsedTime: number; // 已等待秒数
  estimatedTime?: number; // 预估剩余时间
  currentStep?: string; // 当前步骤描述
}

// UI显示
{node.status === 'polling' && (
  <div className="progress-indicator">
    <div className="spinner"></div>
    <p>生成中...已等待 {node.elapsedTime} 秒</p>
    {node.estimatedTime && (
      <p>预计还需 {node.estimatedTime} 秒</p>
    )}
    <div className="progress-bar" style={{width: `${node.progress}%`}}></div>
  </div>
)}
```

#### 2. 步骤描述
```typescript
const steps = {
  'submitting': '正在提交任务...',
  'queued': '任务已进入队列，等待处理...',
  'processing': '正在生成中...',
  'finalizing': '正在收尾，即将完成...'
};
```

#### 3. 预估时间算法
```typescript
// 基于历史数据预估
const estimateTime = (model: string, type: 'image' | 'video') => {
  const historyData = getHistoricalData(model, type);
  return {
    average: historyData.avgTime,
    min: historyData.minTime,
    max: historyData.maxTime
  };
};
```

**预期效果**:
- 用户焦虑感降低 **60%+**
- 用户取消操作减少 **40%**
- 用户满意度提升 **明显**

**影响文件**:
- `components/NodeCard.tsx`
- `types.ts`
- `constants.tsx`

**预估工时**: 3-4小时

---

### 优先级P1：提交超时自动重试

**目标**: 避免因网络波动导致的提交失败

**实施方案**:
```typescript
async function submitTaskWithRetry(
  submitFn: () => Promise<any>,
  maxRetries: number = 3
): Promise<any> {
  let lastError: Error;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`[提交] 尝试 ${attempt}/${maxRetries}...`);
      const result = await submitFn();
      return result;
    } catch (error) {
      lastError = error;
      console.error(`[提交] 尝试 ${attempt} 失败:`, error);

      if (attempt < maxRetries) {
        const delay = attempt * 2000; // 2秒, 4秒, 6秒
        console.log(`[提交] ${delay/1000}秒后重试...`);
        await sleep(delay);
      }
    }
  }

  throw new Error(`提交失败，已重试${maxRetries}次: ${lastError.message}`);
}
```

**预期效果**:
- 提交成功率从 **95%** 提升到 **99%+**
- 减少用户手动重试操作 **80%**

**影响文件**: 所有6个引擎文件

**预估工时**: 1-2小时

---

### 优先级P2：监控与日志系统

**目标**: 建立监控体系，识别慢速请求模式，持续优化

**实施方案**:

#### 1. 性能指标收集
```typescript
interface PerformanceMetrics {
  taskId: string;
  model: string;
  type: 'image' | 'video';
  submitTime: number; // 提交耗时
  pollCount: number; // 轮询次数
  totalTime: number; // 总耗时
  status: 'success' | 'timeout' | 'failed';
  timestamp: number;
}

// 收集数据
const metrics = {
  taskId,
  model,
  type,
  submitTime: submitEnd - submitStart,
  pollCount: retryCount,
  totalTime: Date.now() - startTime,
  status: 'success',
  timestamp: Date.now()
};

// 保存到本地存储
saveMetrics(metrics);
```

#### 2. 统计分析Dashboard
```typescript
// 在后台管理界面添加性能监控页面
const PerformanceStats = () => {
  const stats = usePerformanceStats();

  return (
    <div>
      <h2>性能监控</h2>

      {/* 平均生成时间 */}
      <Card title="平均生成时间">
        <LineChart data={stats.avgTimeByModel} />
      </Card>

      {/* 成功率 */}
      <Card title="成功率">
        <BarChart data={stats.successRateByModel} />
      </Card>

      {/* 慢速任务列表 */}
      <Card title="慢速任务（>120秒）">
        <Table data={stats.slowTasks} />
      </Card>
    </div>
  );
};
```

#### 3. 告警机制
```typescript
// 检测异常模式
if (totalTime > 180000) { // 超过3分钟
  sendAlert({
    type: 'slow_task',
    model,
    taskId,
    duration: totalTime
  });
}

if (pollCount > 100) { // 轮询次数过多
  sendAlert({
    type: 'excessive_polling',
    model,
    taskId,
    pollCount
  });
}
```

**预期效果**:
- 问题发现时间：从 **数小时** 缩短到 **实时**
- 优化决策依据：从 **猜测** 变为 **数据驱动**
- 持续优化能力：**建立基线，持续改进**

**影响文件**:
- 新增 `services/performanceMonitor.ts`
- 新增 `components/PerformanceStats.tsx`
- 修改所有引擎文件添加埋点

**预估工时**: 4-5小时

---

### 优先级P2：令牌池智能调度

**目标**: 提升令牌利用率，减少阻止时间

**实施方案**:

#### 1. 令牌健康度评分
```javascript
// server/tokenPool.cjs
class TokenPool {
  calculateHealthScore(token) {
    const stats = this.stats.get(token);
    const recentFailRate = stats.failedRequests / stats.totalRequests;
    const isBlocked = stats.blockedUntil > Date.now();

    let score = 100;
    score -= recentFailRate * 50; // 失败率影响
    score -= isBlocked ? 100 : 0; // 被阻止直接归零
    score -= (Date.now() - stats.lastUsedAt) / 60000 * 5; // 长时间未用降分

    return Math.max(0, score);
  }

  getToken(service) {
    const tokens = this.tokens[service];

    // 按健康度排序
    const sortedTokens = tokens.sort((a, b) => {
      return this.calculateHealthScore(b) - this.calculateHealthScore(a);
    });

    // 返回最健康的令牌
    return sortedTokens[0];
  }
}
```

#### 2. 自动切换令牌
```javascript
// 被阻止时自动尝试下一个令牌
async function requestWithFallback(service, requestFn) {
  const tokens = tokenPool.getAllTokens(service);
  let lastError;

  for (const token of tokens) {
    const health = tokenPool.calculateHealthScore(token);

    if (health < 20) {
      console.log(`[令牌池] ${token} 健康度过低，跳过`);
      continue;
    }

    try {
      return await requestFn(token);
    } catch (error) {
      lastError = error;

      if (error.status === 429) {
        tokenPool.markRateLimited(token);
        console.log(`[令牌池] ${token} 被限流，尝试下一个...`);
        continue;
      }

      throw error; // 其他错误直接抛出
    }
  }

  throw new Error(`所有令牌均不可用: ${lastError.message}`);
}
```

**预期效果**:
- 令牌利用率提升 **25%**
- 因限流导致的失败减少 **60%**
- 整体吞吐量提升 **15-20%**

**影响文件**:
- `server/tokenPool.cjs`
- `server/upload-server.cjs`

**预估工时**: 3-4小时

---

### 优先级P3：并发请求优化

**目标**: 允许前端并发提交多个任务，提升批量生成效率

**实施方案**:

#### 1. 任务队列管理
```typescript
// services/taskQueue.ts
class TaskQueue {
  private queue: Task[] = [];
  private running: Set<string> = new Set();
  private maxConcurrent: number = 3; // 最多3个并发任务

  async add(task: Task): Promise<void> {
    this.queue.push(task);
    this.process();
  }

  private async process() {
    while (this.queue.length > 0 && this.running.size < this.maxConcurrent) {
      const task = this.queue.shift();
      this.running.add(task.id);

      task.execute()
        .finally(() => {
          this.running.delete(task.id);
          this.process(); // 继续处理队列
        });
    }
  }
}
```

#### 2. 批量生成UI
```typescript
// 在分镜节点中添加"批量生成"按钮
<button onClick={handleBatchGenerate}>
  批量生成 (3个并发)
</button>

const handleBatchGenerate = async () => {
  const tasks = selectedImages.map(img => ({
    id: generateId(),
    type: 'image',
    params: {...}
  }));

  for (const task of tasks) {
    taskQueue.add(task);
  }
};
```

**预期效果**:
- 批量生成10个分镜：从 **串行150秒** 降至 **并发60秒**
- 吞吐量提升 **2.5倍**

**影响文件**:
- 新增 `services/taskQueue.ts`
- 修改 `components/NodeCard.tsx`

**预估工时**: 3-4小时

---

## 📅 实施计划

### 第一阶段（3-4天）- P1优先级
- [ ] 指数退避策略（2-3小时）
- [ ] 前端进度反馈系统（3-4小时）
- [ ] 提交超时自动重试（1-2小时）

**预期总收益**: 等待时间减少 **30-40%**，用户体验 **显著提升**

### 第二阶段（2-3天）- P2优先级
- [ ] 监控与日志系统（4-5小时）
- [ ] 令牌池智能调度（3-4小时）

**预期总收益**: 建立监控体系，令牌利用率提升 **25%**

### 第三阶段（2-3天）- P3优先级
- [ ] 并发请求优化（3-4小时）

**预期总收益**: 批量生成效率提升 **2.5倍**

---

## 🔬 性能测试计划

### 测试环境
- 测试引擎：KegeAI, Volcano, MiniMax, Pollo
- 测试类型：图片生成、视频生成
- 测试场景：快速任务（10-30s）、中等任务（30-90s）、长时任务（90s+）

### 测试指标
1. **平均等待时间**：优化前 vs 优化后
2. **首次响应时间**：提交后首次获得结果的时间
3. **成功率**：任务成功完成的比例
4. **用户取消率**：用户主动取消任务的比例
5. **服务器请求次数**：轮询请求的总次数

### 测试方法
```typescript
// 自动化性能测试脚本
const runPerformanceTest = async () => {
  const results = [];

  for (let i = 0; i < 50; i++) {
    const startTime = Date.now();

    const result = await generateImage({
      prompt: testPrompt,
      model: 'gpt-5.2'
    });

    const endTime = Date.now();

    results.push({
      attempt: i + 1,
      duration: endTime - startTime,
      success: result !== null,
      firstResponseTime: result.firstResponseTime
    });
  }

  // 统计分析
  const stats = {
    avgDuration: average(results.map(r => r.duration)),
    successRate: results.filter(r => r.success).length / results.length,
    p50: percentile(results, 50),
    p95: percentile(results, 95),
    p99: percentile(results, 99)
  };

  console.log('性能测试结果:', stats);
};
```

---

## 📊 预期效果总结

| 指标 | 优化前 | 方案A后 | 方案B后 | 总提升 |
|------|--------|---------|---------|--------|
| 快速任务等待时间 | 15秒 | 8秒 | 5秒 | **-67%** |
| 中等任务等待时间 | 45秒 | 40秒 | 30秒 | **-33%** |
| 长时任务等待时间 | 120秒 | 115秒 | 90秒 | **-25%** |
| 任务成功率 | 95% | 95% | 99% | **+4%** |
| 用户焦虑感 | 高 | 中 | 低 | **显著改善** |
| 令牌利用率 | 70% | 70% | 88% | **+25%** |
| 批量生成效率 | 1x | 1x | 2.5x | **+150%** |

---

## 💡 实施建议

1. **分阶段执行**: 先完成P1，验证效果后再进行P2和P3
2. **A/B测试**: 保留方案A作为对照组，逐步切换到方案B
3. **数据驱动**: 基于监控数据持续调整优化策略
4. **用户反馈**: 收集用户体验反馈，调整优先级
5. **文档更新**: 及时更新API文档和用户指南

---

## 🎯 成功标准

### 定量指标
- ✅ 平均等待时间减少 ≥ 30%
- ✅ 任务成功率提升至 ≥ 99%
- ✅ 用户主动取消率降低 ≥ 40%
- ✅ 批量生成效率提升 ≥ 2倍

### 定性指标
- ✅ 用户反馈"等待时间可接受"
- ✅ 用户反馈"进度显示清晰"
- ✅ 用户反馈"系统稳定可靠"

---

**文档结束**

如需执行方案B，请按照优先级顺序逐步实施，并持续监控效果。
