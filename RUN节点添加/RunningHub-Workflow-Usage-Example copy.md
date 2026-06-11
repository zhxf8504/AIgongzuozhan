# RunningHub 工作流完整使用示例

## 📝 概述

本文档展示如何使用改进后的 `RunningHubService` 来完整调用 RunningHub AI 工作流。

改进后的功能完全符合 `工作流完整接入事例.md` 中的示例流程，支持：
- ✅ 从本地加载工作流 JSON 配置
- ✅ 自动生成可修改的节点信息列表
- ✅ 灵活修改任意节点参数
- ✅ 从 URL、Buffer 或文件路径上传图片
- ✅ 提交任务并轮询查询结果

---

## 🚀 快速开始

### 方式一：使用硬编码的节点列表（适合固定工作流）

```typescript
import { RunningHubService } from './services/cloudRender/engines/runningHubService';

// 1. 初始化服务
const service = new RunningHubService({
  apiKey: 'your_api_key_here',
  workflowId: '2012756942103519233',
});

// 2. 直接构建节点信息列表（硬编码方式）
const nodeInfoList = [
  {
    nodeId: '17',
    fieldName: 'image',
    fieldValue: 'api/user123/input.png',  // 已上传的图片路径
  },
  {
    nodeId: '7',
    fieldName: 'denoise',
    fieldValue: 0.5,  // 修复强度
  },
];

// 3. 提交任务
const response = await service.createTask({
  workflowId: '2012756942103519233',
  nodeInfoList,
});

const taskId = response.data.taskId;
console.log('任务已创建:', taskId);

// 4. 轮询任务直到完成
const result = await service.pollTaskUntilComplete(taskId, {
  pollingInterval: 5000,  // 每5秒查询一次
  timeout: 600000,        // 10分钟超时
  onProgress: (status) => {
    console.log('任务状态:', status.code);
  },
});

console.log('任务完成！输出文件:', result.data);
```

---

### 方式二：从本地 JSON 加载工作流（动态方式，推荐）

这是文档示例中的标准流程，适合需要灵活修改工作流的场景。

```typescript
import { RunningHubService } from './services/cloudRender/engines/runningHubService';

// 1. 初始化服务
const service = new RunningHubService({
  apiKey: 'your_api_key_here',
  workflowId: '2012756942103519233',
});

// 2. 从本地加载工作流 JSON（对应文档中的 load_json）
const workflow = await service.loadWorkflowJson('/path/to/workflow_api.json');
// 输出: ✅ [RunningHub] Workflow JSON loaded successfully
// 输出: 📊 [RunningHub] Found 20 nodes

// 3. 转换为节点信息列表（对应文档中的 convert_to_node_info_list）
let nodeInfoList = service.convertToNodeInfoList(workflow);
// 输出: ✅ [RunningHub] Converted 45 editable fields from workflow

console.log('所有可修改字段:', nodeInfoList);
// [
//   { nodeId: '17', fieldName: 'image', fieldValue: 'xxx.jpg' },
//   { nodeId: '7', fieldName: 'denoise', fieldValue: '0.5' },
//   { nodeId: '7', fieldName: 'steps', fieldValue: '20' },
//   ...
// ]

// 4. 查找要修改的节点
const node17Fields = service.findNodeField(nodeInfoList, '17');
console.log('Node 17 的所有字段:', node17Fields);
// [
//   { nodeId: '17', fieldName: 'image', fieldValue: 'xxx.jpg' },
//   { nodeId: '17', fieldName: 'upload', fieldValue: 'image' },
// ]

const imageField = service.findNodeField(nodeInfoList, '17', 'image');
console.log('Node 17 的 image 字段:', imageField);
// { nodeId: '17', fieldName: 'image', fieldValue: 'xxx.jpg' }

// 5. 上传图片（对应文档中的 upload_file）
// 支持三种方式：URL、文件路径、Buffer

// 方式 5.1: 从 URL 上传
const uploadedImagePath = await service.uploadImage(
  'https://example.com/my-image.png'
);
// 输出: 📤 [RunningHub] Downloading and uploading image from URL: https://...
// 输出: ✅ [RunningHub] Image uploaded successfully: api/user123/abc123.png

// 方式 5.2: 从本地文件路径上传
const uploadedImagePath = await service.uploadImage(
  'D:\\images\\input.jpg'
);

// 方式 5.3: 从 Buffer 上传
const imageBuffer = Buffer.from(/* ... */);
const uploadedImagePath = await service.uploadImage(
  imageBuffer,
  'my-image.png'
);

// 6. 更新节点信息列表中的字段值
service.updateNodeField(nodeInfoList, '17', 'image', uploadedImagePath);
// 输出: ✅ [RunningHub] Updated node field: 17.image = api/user123/abc123.png

service.updateNodeField(nodeInfoList, '7', 'denoise', 0.7);
// 输出: ✅ [RunningHub] Updated node field: 7.denoise = 0.7

// 7. 提交任务（对应文档中的 submit_task）
const response = await service.createTask({
  workflowId: '2012756942103519233',
  nodeInfoList,
});
// 输出: 🚀 [RunningHub] Creating task with payload: {...}
// 输出: ✅ [RunningHub] Task created successfully: 1234567890

const taskId = response.data.taskId;

// 8. 轮询任务状态（对应文档中的 query_task_outputs）
const result = await service.pollTaskUntilComplete(taskId, {
  pollingInterval: 5000,
  timeout: 600000,
  onProgress: (status) => {
    if (status.code === 804) {
      console.log('⏳ 任务运行中...');
    } else if (status.code === 813) {
      console.log('⏸ 任务排队中...');
    }
  },
});

// 9. 获取结果
console.log('🎉 任务完成！');
console.log('输出文件:', result.data);
// [
//   {
//     fileName: 'output.png',
//     url: 'https://rh-images.xiaoyaoyou.com/.../output.png'
//   }
// ]
```

---

## 📋 完整示例：交互式修改节点

这个示例完全对应文档中的 Python 脚本流程：

```typescript
import { RunningHubService } from './services/cloudRender/engines/runningHubService';
import * as readline from 'readline';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

async function promptUser(question: string): Promise<string> {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.trim());
    });
  });
}

async function main() {
  // 1. 输入必要信息
  const apiKey = await promptUser('请输入你的 api_key: ');
  const workflowId = await promptUser('请输入 workflowId: ');
  const jsonFilePath = await promptUser('输入您的 json 文件地址: ');

  // 2. 初始化服务
  const service = new RunningHubService({
    apiKey,
    workflowId,
  });

  // 3. 加载工作流 JSON
  console.log('等待 node_info_list 生成（包含所有可修改的节点）');
  const workflow = await service.loadWorkflowJson(jsonFilePath);
  let nodeInfoList = service.convertToNodeInfoList(workflow);

  console.log('\n所有可修改的节点信息:');
  console.log(JSON.stringify(nodeInfoList, null, 2));

  // 4. 交互式修改节点
  const modifiedNodes: any[] = [];

  while (true) {
    const nodeIdInput = await promptUser("\n请输入 nodeId（输入 'exit' 结束修改）: ");

    if (nodeIdInput.toLowerCase() === 'exit') {
      break;
    }

    // 查找该节点的所有字段
    const nodeFields = service.findNodeField(nodeInfoList, nodeIdInput);

    if (!nodeFields || (Array.isArray(nodeFields) && nodeFields.length === 0)) {
      console.log('❌ 未找到该 nodeId 对应的节点');
      continue;
    }

    console.log(`\n🧩 找到节点 ${nodeIdInput} 的字段如下：`);
    (nodeFields as any[]).forEach((field, index) => {
      console.log(`(${index}) ${JSON.stringify(field)}`);
    });

    // 选择要修改的字段
    const fieldNameInput = await promptUser('\n请输入要修改的 fieldName: ');
    const targetNode = service.findNodeField(nodeInfoList, nodeIdInput, fieldNameInput);

    if (!targetNode) {
      console.log('❌ 未找到该 fieldName');
      continue;
    }

    console.log(`选中字段: ${JSON.stringify(targetNode)}`);

    // 根据类型处理
    if (['image', 'audio', 'video'].includes(fieldNameInput)) {
      // 文件类型：上传文件
      const filePath = await promptUser(`请输入您本地 ${fieldNameInput} 文件路径或 URL: `);

      console.log('等待文件上传中...');
      const uploadResult = await service.uploadImage(filePath);

      // 更新节点信息列表
      service.updateNodeField(nodeInfoList, nodeIdInput, fieldNameInput, uploadResult);
      console.log(`✅ 已更新 ${fieldNameInput} fieldValue: ${uploadResult}`);

      modifiedNodes.push({
        nodeId: nodeIdInput,
        fieldName: fieldNameInput,
        fieldValue: uploadResult,
      });
    } else {
      // 其他类型：直接修改
      const newValue = await promptUser(`请输入新的 fieldValue (${fieldNameInput}): `);

      service.updateNodeField(nodeInfoList, nodeIdInput, fieldNameInput, newValue);
      console.log(`✅ 已更新 fieldValue: ${newValue}`);

      modifiedNodes.push({
        nodeId: nodeIdInput,
        fieldName: fieldNameInput,
        fieldValue: newValue,
      });
    }
  }

  console.log('\n修改的节点信息:');
  console.log(JSON.stringify(modifiedNodes, null, 2));

  // 5. 提交任务
  console.log('\n开始提交任务，请等待...');
  const submitResult = await service.createTask({
    workflowId,
    nodeInfoList: modifiedNodes,
  });

  console.log('📌 提交任务返回:', submitResult);

  if (submitResult.code !== 0) {
    console.log('❌ 提交任务失败:', submitResult);
    rl.close();
    return;
  }

  const taskId = submitResult.data.taskId;
  console.log(`📝 taskId: ${taskId}`);
  console.log('✅ 无节点错误，任务提交成功。');

  // 6. 轮询任务状态
  const result = await service.pollTaskUntilComplete(taskId, {
    pollingInterval: 5000,
    timeout: 600000,
    onProgress: (status) => {
      if (status.code === 804) {
        console.log('⏳ 任务运行中...');
      } else if (status.code === 813) {
        console.log('⏸ 任务排队中...');
      } else if (status.code === 805) {
        console.log('❌ 任务失败！');
        console.log('失败原因:', status.failedReason);
      }
    },
  });

  // 7. 输出结果
  console.log('\n🎉 生成结果完成！');
  console.log(JSON.stringify(result.data, null, 2));
  console.log('✅ 任务完成！');

  rl.close();
}

main().catch(console.error);
```

---

## 🔧 API 参考

### `loadWorkflowJson(filePath: string)`
从本地加载工作流 JSON 配置文件。

**参数：**
- `filePath`: 工作流 JSON 文件的完整路径

**返回：**
- `Promise<Record<string, any>>`: 解析后的工作流对象

---

### `convertToNodeInfoList(workflow: Record<string, any>)`
将工作流对象转换为可修改的节点信息列表。

**参数：**
- `workflow`: 工作流配置对象（通过 `loadWorkflowJson` 获取）

**返回：**
- `NodeInfo[]`: 所有可修改的节点信息

---

### `findNodeField(nodeInfoList, nodeId, fieldName?)`
查找指定节点的字段信息。

**参数：**
- `nodeInfoList`: 节点信息列表
- `nodeId`: 节点 ID
- `fieldName`: 字段名（可选）

**返回：**
- 如果提供 `fieldName`：返回单个 `NodeInfo` 或 `null`
- 如果不提供 `fieldName`：返回该节点的所有字段数组或 `null`

---

### `updateNodeField(nodeInfoList, nodeId, fieldName, fieldValue)`
更新节点信息列表中的字段值。

**参数：**
- `nodeInfoList`: 节点信息列表
- `nodeId`: 节点 ID
- `fieldName`: 字段名
- `fieldValue`: 新的字段值

**返回：**
- `NodeInfo[]`: 更新后的节点信息列表

---

### `uploadImage(file, filename?)`
上传图片到 RunningHub。

**参数：**
- `file`: 可以是以下类型之一：
  - `Buffer`: 图片的二进制数据
  - `string`: 本地文件路径或 URL
- `filename`: 文件名（可选）

**返回：**
- `Promise<string>`: 上传后的文件路径（格式如 `api/user123/abc123.png`）

**示例：**
```typescript
// 从 URL 上传
const path1 = await service.uploadImage('https://example.com/image.png');

// 从文件路径上传
const path2 = await service.uploadImage('D:\\images\\input.jpg');

// 从 Buffer 上传
const buffer = Buffer.from(/* ... */);
const path3 = await service.uploadImage(buffer, 'my-image.png');
```

---

### `createTask(request: CreateTaskRequest)`
创建渲染任务。

**参数：**
- `request.workflowId`: 工作流 ID
- `request.nodeInfoList`: 节点信息列表
- `request.webhookUrl`: 回调 URL（可选）

**返回：**
- `Promise<CreateTaskResponse>`: 包含任务 ID 的响应

---

### `queryTaskOutputs(request: QueryOutputsRequest)`
查询任务输出和状态。

**参数：**
- `request.taskId`: 任务 ID

**返回：**
- `Promise<QueryOutputsResponse>`: 任务状态和输出文件

---

### `pollTaskUntilComplete(taskId, options?)`
轮询任务直到完成。

**参数：**
- `taskId`: 任务 ID
- `options.pollingInterval`: 轮询间隔（毫秒，默认 5000）
- `options.timeout`: 超时时间（毫秒，默认 600000）
- `options.onProgress`: 进度回调函数

**返回：**
- `Promise<QueryOutputsResponse>`: 任务结果

---

## 📚 相关文档

- [工作流完整接入事例.md](./工作流完整接入事例.md) - Python 版本的完整示例
- [runningbubAPI.md](./runningbubAPI.md) - RunningHub API 官方文档
- [runningHubService.ts](./services/cloudRender/engines/runningHubService.ts) - 服务实现源码

---

## ✨ 总结

改进后的 `RunningHubService` 完全实现了文档示例中的所有功能：

✅ **加载工作流** - `loadWorkflowJson()`
✅ **生成节点列表** - `convertToNodeInfoList()`
✅ **查找节点** - `findNodeField()`
✅ **更新节点** - `updateNodeField()`
✅ **上传文件** - `uploadImage()` (支持 URL/路径/Buffer)
✅ **提交任务** - `createTask()`
✅ **查询状态** - `queryTaskOutputs()`
✅ **自动轮询** - `pollTaskUntilComplete()`

现在您可以灵活地使用 RunningHub 工作流，无需硬编码节点信息！
