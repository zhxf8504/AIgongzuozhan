/**
 * RunningHub API 服务 - 完整实现
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 基于 RunningHub API 文档实现的完整服务类
 * 支持：任务创建、状态查询、结果获取、图片上传
 *
 * API 文档参考：runningbubAPI.md
 * ComfyUI 工作流：wan 2.2 超强细节重绘
 */

/**
 * RunningHub API 配置
 */
export interface RunningHubConfig {
  apiKey: string;
  baseUrl?: string;
  workflowId?: string;  // 默认工作流 ID（可在运行时覆盖）
}

/**
 * 节点参数修改项
 * 用于修改 ComfyUI 工作流中的节点参数
 */
export interface NodeInfo {
  nodeId: string;      // 节点 ID（如 "17"）
  fieldName: string;   // 字段名（如 "image"）
  fieldValue: any;     // 字段值（如图片路径、denoise 强度等）
}

/**
 * 创建任务请求参数
 */
export interface CreateTaskRequest {
  workflowId: string;         // ComfyUI 工作流 ID
  nodeInfoList: NodeInfo[];   // 要修改的节点参数列表
  webhookUrl?: string;        // 任务完成后的回调 URL（可选）
}

/**
 * 创建任务响应
 */
export interface CreateTaskResponse {
  code: number;
  message: string;
  data: {
    taskId: string;           // 任务 ID
    status?: string;          // 任务状态（可选）
  };
}

/**
 * 查询任务输出请求
 */
export interface QueryOutputsRequest {
  taskId: string;
}

/**
 * 查询任务输出响应
 */
export interface QueryOutputsResponse {
  code: number;               // 0=成功, 804=运行中, 805=失败, 813=排队中
  message: string;
  data?: Array<{             // 成功时返回输出文件列表
    fileName: string;
    url: string;
  }>;
  netWssUrl?: string;        // 运行中时返回 WebSocket URL
  failedReason?: string;     // 失败时返回原因
}

/**
 * 任务状态枚举（对应 RunningHub API 返回的 code）
 */
export enum TaskStatusCode {
  SUCCESS = 0,               // 任务成功完成
  RUNNING = 804,            // 任务运行中
  FAILED = 805,             // 任务失败
  QUEUED = 813,             // 任务排队中
}

/**
 * RunningHub API 服务类
 */
export class RunningHubService {
  private config: RunningHubConfig;

  constructor(config: RunningHubConfig) {
    this.config = {
      baseUrl: 'https://www.runninghub.cn',
      ...config,
    };

    if (!this.config.apiKey) {
      throw new Error('RunningHub API Key is required');
    }
  }

  /**
   * 创建渲染任务
   *
   * @param request 创建任务请求参数
   * @returns 任务 ID 和初始状态
   *
   * @example
   * ```typescript
   * const response = await service.createTask({
   *   workflowId: '2012756942103519233',
   *   nodeInfoList: [
   *     { nodeId: '17', fieldName: 'image', fieldValue: 'api/user123/input.png' },
   *     { nodeId: '7', fieldName: 'denoise', fieldValue: 0.5 }
   *   ]
   * });
   * console.log('Task ID:', response.data.taskId);
   * ```
   */
  async createTask(request: CreateTaskRequest): Promise<CreateTaskResponse> {
    try {
      const url = `${this.config.baseUrl}/task/openapi/create`;

      const payload = {
        apiKey: this.config.apiKey,
        workflowId: request.workflowId || this.config.workflowId,
        nodeInfoList: request.nodeInfoList,
        ...(request.webhookUrl && { webhookUrl: request.webhookUrl }),
      };

      console.log('🚀 [RunningHub] Creating task with payload:', JSON.stringify(payload, null, 2));

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`HTTP ${response.status}: ${error}`);
      }

      const result: CreateTaskResponse = await response.json();

      if (result.code !== 0) {
        throw new Error(`Failed to create task: ${result.message} (code: ${result.code})`);
      }

      console.log('✅ [RunningHub] Task created successfully:', result.data.taskId);
      return result;

    } catch (error: any) {
      console.error('❌ [RunningHub] Create task failed:', error);
      throw new Error(`Failed to create RunningHub task: ${error.message}`);
    }
  }

  /**
   * 查询任务输出和状态
   *
   * @param request 查询请求参数
   * @returns 任务状态和输出文件列表
   *
   * @example
   * ```typescript
   * const response = await service.queryTaskOutputs({ taskId: 'xxx' });
   *
   * if (response.code === TaskStatusCode.SUCCESS) {
   *   console.log('Task completed! Output files:', response.data);
   * } else if (response.code === TaskStatusCode.RUNNING) {
   *   console.log('Task is running, WSS URL:', response.netWssUrl);
   * } else if (response.code === TaskStatusCode.FAILED) {
   *   console.error('Task failed:', response.failedReason);
   * } else if (response.code === TaskStatusCode.QUEUED) {
   *   console.log('Task is queued');
   * }
   * ```
   */
  async queryTaskOutputs(request: QueryOutputsRequest): Promise<QueryOutputsResponse> {
    try {
      const url = `${this.config.baseUrl}/task/openapi/outputs`;

      const payload = {
        apiKey: this.config.apiKey,
        taskId: request.taskId,
      };

      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`HTTP ${response.status}: ${error}`);
      }

      const result: QueryOutputsResponse = await response.json();

      // 不同 code 的日志输出
      switch (result.code) {
        case TaskStatusCode.SUCCESS:
          console.log(`✅ [RunningHub] Task ${request.taskId} completed, ${result.data?.length || 0} files`);
          break;
        case TaskStatusCode.RUNNING:
          console.log(`⏳ [RunningHub] Task ${request.taskId} is running, WSS: ${result.netWssUrl}`);
          break;
        case TaskStatusCode.FAILED:
          console.error(`❌ [RunningHub] Task ${request.taskId} failed: ${result.failedReason}`);
          break;
        case TaskStatusCode.QUEUED:
          console.log(`⏸ [RunningHub] Task ${request.taskId} is queued`);
          break;
        default:
          console.warn(`⚠️ [RunningHub] Task ${request.taskId} unknown status code: ${result.code}`);
      }

      return result;

    } catch (error: any) {
      console.error('❌ [RunningHub] Query task outputs failed:', error);
      throw new Error(`Failed to query RunningHub task outputs: ${error.message}`);
    }
  }

  /**
   * 上传图片文件（用于 Img2Img 场景）
   *
   * @param file 文件 Buffer、文件路径或 URL
   * @param filename 文件名（可选）
   * @returns 上传后的文件路径（用于 nodeInfoList）
   *
   * @example
   * ```typescript
   * // 从 Buffer 上传
   * const imagePath = await service.uploadImage(imageBuffer, 'input.png');
   *
   * // 从文件路径上传
   * const imagePath = await service.uploadImage('/path/to/image.png');
   *
   * // 从 URL 上传
   * const imagePath = await service.uploadImage('https://example.com/image.png');
   *
   * // 然后在 createTask 中使用
   * await service.createTask({
   *   workflowId: 'xxx',
   *   nodeInfoList: [
   *     { nodeId: '17', fieldName: 'image', fieldValue: imagePath }
   *   ]
   * });
   * ```
   */
  async uploadImage(file: Buffer | string, filename?: string): Promise<string> {
    try {
      const url = `${this.config.baseUrl}/task/openapi/upload`;

      // 构造 FormData
      const FormData = (await import('form-data')).default;
      const form = new FormData();

      if (Buffer.isBuffer(file)) {
        // 从 Buffer 上传
        console.log('📤 [RunningHub] Uploading image from Buffer...');
        form.append('file', file, {
          filename: filename || 'image.png',
          contentType: 'image/png',
        });
      } else if (file.startsWith('http://') || file.startsWith('https://')) {
        // 从 URL 下载并上传
        console.log('📤 [RunningHub] Downloading and uploading image from URL:', file);

        const imageResponse = await fetch(file);
        if (!imageResponse.ok) {
          throw new Error(`Failed to download image: HTTP ${imageResponse.status}`);
        }

        const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
        const contentType = imageResponse.headers.get('content-type') || 'image/png';

        // 从 URL 提取文件名，如果没有则使用默认名称
        const urlFilename = filename || file.split('/').pop()?.split('?')[0] || 'image.png';

        form.append('file', imageBuffer, {
          filename: urlFilename,
          contentType: contentType,
        });
      } else {
        // 从文件路径上传
        console.log('📤 [RunningHub] Uploading image from file path:', file);
        const fs = await import('fs');
        form.append('file', fs.createReadStream(file), {
          filename: filename || file.split(/[/\\]/).pop() || 'image.png',
        });
      }

      form.append('apiKey', this.config.apiKey);
      form.append('fileType', 'input');  // 'input' 表示输入文件

      const response = await fetch(url, {
        method: 'POST',
        body: form as any,
      });

      if (!response.ok) {
        const error = await response.text();
        throw new Error(`HTTP ${response.status}: ${error}`);
      }

      const result: any = await response.json();

      if (result.code !== 0) {
        throw new Error(`Upload failed: ${result.message} (code: ${result.code})`);
      }

      const uploadedPath = result.data.fileName;
      console.log('✅ [RunningHub] Image uploaded successfully:', uploadedPath);

      return uploadedPath;

    } catch (error: any) {
      console.error('❌ [RunningHub] Upload image failed:', error);
      throw new Error(`Failed to upload image to RunningHub: ${error.message}`);
    }
  }

  /**
   * 轮询任务直到完成
   *
   * @param taskId 任务 ID
   * @param options 轮询选项
   * @returns 任务结果
   *
   * @example
   * ```typescript
   * const result = await service.pollTaskUntilComplete('xxx', {
   *   pollingInterval: 5000,  // 每5秒查询一次
   *   timeout: 600000,        // 10分钟超时
   * });
   * console.log('Task completed:', result);
   * ```
   */
  async pollTaskUntilComplete(
    taskId: string,
    options: {
      pollingInterval?: number;  // 轮询间隔（毫秒），默认 5000
      timeout?: number;          // 超时时间（毫秒），默认 600000（10分钟）
      onProgress?: (response: QueryOutputsResponse) => void;  // 进度回调
    } = {}
  ): Promise<QueryOutputsResponse> {
    const {
      pollingInterval = 5000,
      timeout = 600000,
      onProgress,
    } = options;

    const startTime = Date.now();

    while (true) {
      // 检查超时
      if (Date.now() - startTime > timeout) {
        throw new Error(`Task polling timeout after ${timeout}ms`);
      }

      // 查询任务状态
      const response = await this.queryTaskOutputs({ taskId });

      // 调用进度回调
      if (onProgress) {
        onProgress(response);
      }

      // 判断任务是否完成
      if (response.code === TaskStatusCode.SUCCESS) {
        return response;  // 成功完成
      } else if (response.code === TaskStatusCode.FAILED) {
        throw new Error(`Task failed: ${response.failedReason}`);
      }

      // 任务还在运行或排队，等待后继续轮询
      await this.sleep(pollingInterval);
    }
  }

  /**
   * 辅助函数：延迟执行
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 从本地加载工作流 JSON 配置
   *
   * @param filePath 工作流 JSON 文件路径
   * @returns 解析后的工作流配置对象
   *
   * @example
   * ```typescript
   * const workflow = await service.loadWorkflowJson('/path/to/workflow.json');
   * console.log('Workflow nodes:', Object.keys(workflow));
   * ```
   */
  async loadWorkflowJson(filePath: string): Promise<Record<string, any>> {
    try {
      const fs = await import('fs/promises');
      const content = await fs.readFile(filePath, 'utf-8');
      const workflow = JSON.parse(content);

      console.log('✅ [RunningHub] Workflow JSON loaded successfully');
      console.log(`📊 [RunningHub] Found ${Object.keys(workflow).length} nodes`);

      return workflow;
    } catch (error: any) {
      console.error('❌ [RunningHub] Failed to load workflow JSON:', error);
      throw new Error(`Failed to load workflow JSON: ${error.message}`);
    }
  }

  /**
   * 将工作流 JSON 转换为节点信息列表
   *
   * @param workflow 工作流配置对象（通过 loadWorkflowJson 加载）
   * @returns 所有可修改的节点信息列表
   *
   * @example
   * ```typescript
   * const workflow = await service.loadWorkflowJson('/path/to/workflow.json');
   * const nodeInfoList = service.convertToNodeInfoList(workflow);
   * console.log('Editable fields:', nodeInfoList);
   * // 输出示例：
   * // [
   * //   { nodeId: '17', fieldName: 'image', fieldValue: 'xxx.jpg' },
   * //   { nodeId: '7', fieldName: 'denoise', fieldValue: 0.5 },
   * //   ...
   * // ]
   * ```
   */
  convertToNodeInfoList(workflow: Record<string, any>): NodeInfo[] {
    const nodeInfoList: NodeInfo[] = [];

    for (const [nodeId, nodeContent] of Object.entries(workflow)) {
      const inputs = nodeContent?.inputs;

      if (!inputs || typeof inputs !== 'object') {
        continue;
      }

      for (const [fieldName, fieldValue] of Object.entries(inputs)) {
        // 转换字段值
        let convertedValue: any;

        if (Array.isArray(fieldValue) || (typeof fieldValue === 'object' && fieldValue !== null)) {
          // 列表或对象转换为 JSON 字符串
          convertedValue = JSON.stringify(fieldValue);
        } else {
          // 其他类型转换为字符串
          convertedValue = String(fieldValue);
        }

        nodeInfoList.push({
          nodeId: String(nodeId),
          fieldName: String(fieldName),
          fieldValue: convertedValue,
        });
      }
    }

    console.log(`✅ [RunningHub] Converted ${nodeInfoList.length} editable fields from workflow`);

    return nodeInfoList;
  }

  /**
   * 根据节点ID和字段名查找节点信息
   *
   * @param nodeInfoList 节点信息列表
   * @param nodeId 节点ID
   * @param fieldName 字段名（可选）
   * @returns 匹配的节点信息
   *
   * @example
   * ```typescript
   * // 查找特定节点的特定字段
   * const imageField = service.findNodeField(nodeInfoList, '17', 'image');
   *
   * // 查找特定节点的所有字段
   * const node17Fields = service.findNodeField(nodeInfoList, '17');
   * ```
   */
  findNodeField(
    nodeInfoList: NodeInfo[],
    nodeId: string,
    fieldName?: string
  ): NodeInfo | NodeInfo[] | null {
    if (fieldName) {
      // 查找特定字段
      const field = nodeInfoList.find(
        node => node.nodeId === nodeId && node.fieldName === fieldName
      );
      return field || null;
    } else {
      // 查找该节点的所有字段
      const fields = nodeInfoList.filter(node => node.nodeId === nodeId);
      return fields.length > 0 ? fields : null;
    }
  }

  /**
   * 更新节点信息列表中的字段值
   *
   * @param nodeInfoList 节点信息列表
   * @param nodeId 节点ID
   * @param fieldName 字段名
   * @param fieldValue 新的字段值
   * @returns 更新后的节点信息列表
   *
   * @example
   * ```typescript
   * // 更新 Node 17 的 image 字段
   * const updatedList = service.updateNodeField(
   *   nodeInfoList,
   *   '17',
   *   'image',
   *   'api/user123/new_image.png'
   * );
   *
   * // 更新 Node 7 的 denoise 字段
   * service.updateNodeField(nodeInfoList, '7', 'denoise', 0.7);
   * ```
   */
  updateNodeField(
    nodeInfoList: NodeInfo[],
    nodeId: string,
    fieldName: string,
    fieldValue: any
  ): NodeInfo[] {
    const targetNode = nodeInfoList.find(
      node => node.nodeId === nodeId && node.fieldName === fieldName
    );

    if (!targetNode) {
      console.warn(`⚠️ [RunningHub] Node field not found: nodeId=${nodeId}, fieldName=${fieldName}`);
      return nodeInfoList;
    }

    targetNode.fieldValue = fieldValue;
    console.log(`✅ [RunningHub] Updated node field: ${nodeId}.${fieldName} = ${fieldValue}`);

    return nodeInfoList;
  }
}

/**
 * 全局单例实例
 */
let globalRunningHubService: RunningHubService | null = null;

/**
 * 初始化 RunningHub 服务
 */
export function initRunningHub(config: RunningHubConfig): void {
  globalRunningHubService = new RunningHubService(config);
  console.log('✅ [RunningHub] Service initialized with workflow ID:', config.workflowId);
}

/**
 * 获取 RunningHub 服务实例
 */
export function getRunningHub(): RunningHubService {
  if (!globalRunningHubService) {
    throw new Error('RunningHub service not initialized. Call initRunningHub() first.');
  }
  return globalRunningHubService;
}
