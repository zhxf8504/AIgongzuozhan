# RunningHub 云端渲染集成指南

**版本**：v3.4.0
**更新日期**：2026-01-18

本文档说明如何使用 RunningHub API 进行云端细节重绘渲染。

---

## 一、系统架构

```
前端 (DetailRefineNode)
     ↓
后端 (RenderTaskService)
     ↓
RunningHubEngine
     ↓
RunningHubService → RunningHub API
     ↓
ComfyUI Workflow (wan 2.2 超强细节重绘)
```

---

## 二、核心文件

### 2.1 RunningHub 服务类

**文件**：`services/cloudRender/engines/runningHubService.ts`

**功能**：
- 上传图片到 RunningHub
- 创建渲染任务（修改 ComfyUI workflow 节点参数）
- 查询任务状态
- 轮询任务直到完成

**关键 API**：
```typescript
class RunningHubService {
  // 上传图片
  async uploadImage(file: Buffer | string, filename?: string): Promise<string>

  // 创建任务
  async createTask(request: CreateTaskRequest): Promise<CreateTaskResponse>

  // 查询任务输出
  async queryTaskOutputs(request: QueryOutputsRequest): Promise<QueryOutputsResponse>

  // 轮询直到完成
  async pollTaskUntilComplete(taskId: string, options?): Promise<QueryOutputsResponse>
}
```

### 2.2 RunningHub 引擎

**文件**：`services/cloudRender/engines/RunningHubEngine.ts`

**功能**：
- 实现 `CloudRenderEngine` 接口
- 集成 `RunningHubService`
- 自动上传图片并修改 workflow 参数
- 映射 RunningHub 状态到系统状态

**工作流程**：
```typescript
1. submitTask()
   ├─ 上传图片到 RunningHub
   ├─ 构建 nodeInfoList（修改 Node 17 image + Node 7 denoise）
   └─ 调用 createTask()

2. getStatus()
   ├─ 调用 queryTaskOutputs()
   ├─ 根据 code 映射状态（0/804/805/813）
   └─ 返回 RenderJobStatus
```

---

## 三、ComfyUI Workflow 参数

**工作流 ID**：`2012756942103519233`

**关键节点**：

| 节点 ID | 节点类型 | 字段 | 说明 | 默认值 |
|--------|---------|------|------|--------|
| 17 | LoadImage | image | 输入图片路径 | api/xxx.png |
| 7 | KSampler | denoise | 去噪强度 | 0.12 |
| 7 | KSampler | steps | 采样步数 | 9 |
| 7 | KSampler | cfg | CFG 值 | 1 |

**修改方式**：
```typescript
const nodeInfoList = [
  {
    nodeId: '17',
    fieldName: 'image',
    fieldValue: 'api/user123/uploaded_image.png'  // 上传后的路径
  },
  {
    nodeId: '7',
    fieldName: 'denoise',
    fieldValue: 0.5  // light: 0.3, medium: 0.5, heavy: 0.7
  }
];
```

---

## 四、状态码映射

### RunningHub API 状态码

| code | 含义 | 系统状态 | 进度 |
|------|------|---------|------|
| 0 | 任务成功完成 | succeeded | 100 |
| 804 | 任务运行中 | running | 50 |
| 805 | 任务失败 | failed | 0 |
| 813 | 任务排队中 | queued | 0 |

### 系统状态流转

```
queued (创建任务后初始状态)
  ↓
submitted (已提交到 RunningHub)
  ↓
running (RunningHub 处理中)
  ↓
uploading (下载结果并上传到 COS)
  ↓
succeeded (完成) / failed (失败)
```

---

## 五、使用示例

### 5.1 基本使用

```typescript
import { RunningHubEngine } from './services/cloudRender/engines/RunningHubEngine';

// 1. 初始化引擎
const engine = new RunningHubEngine({
  apiKey: 'YOUR_32_CHAR_API_KEY',
  workflowId: '2012756942103519233',
  baseUrl: 'https://www.runninghub.cn',  // 可选
});

// 2. 提交任务
const { jobId } = await engine.submitTask(
  {
    url: 'https://example.com/image.png',  // 输入图片 URL
  },
  {
    intensity: 'medium',  // 修复强度：light | medium | heavy
  }
);

console.log('Task submitted:', jobId);

// 3. 查询状态
const status = await engine.getStatus(jobId);
console.log('Status:', status);

// 4. 轮询直到完成
const result = await engine.service.pollTaskUntilComplete(jobId, {
  pollingInterval: 5000,  // 每 5 秒查询一次
  timeout: 600000,        // 10 分钟超时
  onProgress: (response) => {
    console.log('Progress:', response);
  },
});

console.log('Task completed!', result);
```

### 5.2 修改 denoise 参数

```typescript
// 使用自定义 denoise 值（覆盖 intensity 映射）
await engine.submitTask(
  {
    url: 'https://example.com/image.png',
  },
  {
    intensity: 'medium',
    denoise: 0.6,  // 直接指定，将被加入 nodeInfoList
  }
);
```

### 5.3 集成到 RenderTaskService

```typescript
// backend/src/services/RenderTaskService.ts
import { createRunningHubEngine } from './cloudRender/engines/RunningHubEngine';

const runningHub = createRunningHubEngine({
  apiKey: process.env.RUNNINGHUB_API_KEY!,
  workflowId: process.env.RUNNINGHUB_WORKFLOW_ID!,
});

// 创建渲染任务
const task = await db.createRenderTask({
  userId,
  type: 'detail-refine',
  engine: 'runninghub',
  inputKey: 'uploads/user123/image.png',
  params: { intensity: 'medium' },
});

// 提交到 RunningHub
const { jobId } = await runningHub.submitTask(
  { key: task.inputKey },
  task.params
);

// 保存 engine_job_id
await db.updateRenderTask(task.id, {
  engineJobId: jobId,
  status: 'submitted',
});
```

---

## 六、环境变量配置

**后端 `.env` 文件**：

```env
# RunningHub 配置
RUNNINGHUB_API_KEY=your_32_char_api_key_here
RUNNINGHUB_BASE_URL=https://www.runninghub.cn
RUNNINGHUB_WORKFLOW_ID=2012756942103519233

# 腾讯云 COS 配置（用于存储最终输出）
COS_SECRET_ID=your_secret_id_here
COS_SECRET_KEY=your_secret_key_here
COS_REGION=ap-guangzhou
COS_BUCKET=your_bucket_name

# 并发控制
RENDER_GLOBAL_CONCURRENCY=10
RENDER_USER_CONCURRENCY=2
RENDER_IO_CONCURRENCY=3
RENDER_TASK_TIMEOUT=600000
```

---

## 七、API 调用示例

### 7.1 创建任务

**请求**：
```bash
curl -X POST https://www.runninghub.cn/task/openapi/create \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "YOUR_API_KEY",
    "workflowId": "2012756942103519233",
    "nodeInfoList": [
      {
        "nodeId": "17",
        "fieldName": "image",
        "fieldValue": "api/user123/input.png"
      },
      {
        "nodeId": "7",
        "fieldName": "denoise",
        "fieldValue": 0.5
      }
    ]
  }'
```

**响应**：
```json
{
  "code": 0,
  "message": "success",
  "data": {
    "taskId": "1234567890"
  }
}
```

### 7.2 查询任务输出

**请求**：
```bash
curl -X POST https://www.runninghub.cn/task/openapi/outputs \
  -H "Content-Type: application/json" \
  -d '{
    "apiKey": "YOUR_API_KEY",
    "taskId": "1234567890"
  }'
```

**响应（成功）**：
```json
{
  "code": 0,
  "message": "success",
  "data": [
    {
      "fileName": "output_001.png",
      "url": "https://cdn.runninghub.cn/outputs/xxx.png"
    }
  ]
}
```

**响应（运行中）**：
```json
{
  "code": 804,
  "message": "running",
  "netWssUrl": "wss://runninghub.cn/ws/task/1234567890"
}
```

**响应（失败）**：
```json
{
  "code": 805,
  "message": "failed",
  "failedReason": "Invalid image format"
}
```

---

## 八、错误处理

### 8.1 常见错误

| 错误类型 | 原因 | 解决方案 |
|---------|------|---------|
| HTTP 401 | API Key 无效 | 检查 `.env` 中的 `RUNNINGHUB_API_KEY` |
| HTTP 404 | workflow ID 不存在 | 确认 `RUNNINGHUB_WORKFLOW_ID` 正确 |
| code 805 | 任务执行失败 | 查看 `failedReason` 字段 |
| Upload failed | 图片格式不支持 | 确保是 PNG/JPG 格式 |

### 8.2 超时处理

```typescript
try {
  const result = await engine.service.pollTaskUntilComplete(jobId, {
    timeout: 600000,  // 10 分钟
  });
} catch (error) {
  if (error.message.includes('timeout')) {
    // 超时，但任务可能还在运行
    console.error('Task polling timeout, but task may still be running');

    // 可以继续查询
    const status = await engine.getStatus(jobId);
    console.log('Current status:', status);
  }
}
```

---

## 九、测试与调试

### 9.1 测试脚本

**创建测试文件**：`backend/src/test/runninghub-test.ts`

```typescript
import { RunningHubEngine } from '../services/cloudRender/engines/RunningHubEngine';

async function testRunningHub() {
  const engine = new RunningHubEngine({
    apiKey: process.env.RUNNINGHUB_API_KEY!,
    workflowId: '2012756942103519233',
  });

  try {
    // 测试提交任务
    const { jobId } = await engine.submitTask(
      { url: 'https://example.com/test.png' },
      { intensity: 'medium' }
    );

    console.log('✅ Task submitted:', jobId);

    // 测试查询状态
    const status = await engine.getStatus(jobId);
    console.log('✅ Status:', status);

    // 测试轮询
    const result = await engine.service.pollTaskUntilComplete(jobId, {
      pollingInterval: 5000,
      timeout: 60000,
      onProgress: (res) => console.log('Progress:', res.code),
    });

    console.log('✅ Task completed:', result);
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

testRunningHub();
```

**运行测试**：
```bash
ts-node backend/src/test/runninghub-test.ts
```

### 9.2 调试日志

```typescript
// 启用详细日志
process.env.DEBUG = 'runninghub:*';

// 查看请求/响应
console.log('[RunningHub] Submitting task:', payload);
console.log('[RunningHub] Response:', result);
```

---

## 十、性能优化

### 10.1 轮询策略

- **推荐间隔**：5 秒（避免触发 RunningHub 限流）
- **超时设置**：10 分钟（根据任务复杂度调整）
- **WebSocket 优化**：使用 `netWssUrl` 实时监控（未来实现）

### 10.2 并发控制

- **全局并发**：最多 10 个任务同时提交到 RunningHub
- **单用户并发**：最多 2 个任务
- **IO 并发**：下载和上传 COS 最多 3 个并发

---

## 十一、下一步工作

- [ ] 实现 COS Key 输入支持（从 COS 下载 → 上传 RunningHub）
- [ ] 集成 WebSocket 实时进度监控（使用 `netWssUrl`）
- [ ] 添加输出文件大小计算
- [ ] 实现任务取消功能（如果 RunningHub 支持）
- [ ] 添加单元测试和集成测试

---

**文档结束**
