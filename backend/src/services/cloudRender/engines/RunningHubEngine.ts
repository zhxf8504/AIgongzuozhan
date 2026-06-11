/**
 * RunningHub 云端渲染引擎
 * 基于官方API文档：工作流完整接入事例.md
 * 
 * ✅ 已集成令牌池：支持多API Key轮询 + 健康评分 + 速率限制自动切换
 */
import axios from 'axios';
import {
  CloudRenderEngine,
  SubmitTaskParams,
  SubmitTaskResult,
  QueryTaskResult,
} from '../CloudRenderEngine';
import config from '../../../config';
import { RunningHubTokenPool } from '../../../utils/tokenPool';

/**
 * 提交任务响应（POST /task/openapi/create）
 */
interface RunningHubSubmitResponse {
  code: number;
  message?: string;
  msg?: string;
  data: {
    taskId: string;      // ✅ 正确：API返回 taskId（驼峰）
    promptTips?: string;
  };
}

/**
 * 查询任务输出响应（POST /task/openapi/outputs）
 */
interface RunningHubQueryResponse {
  code: number;  // 0=成功, 804=运行中, 805=失败, 813=排队中
  message?: string;
  msg?: string;
  data?: Array<{
    fileUrl: string;     // ✅ 正确：输出文件URL
    fileType: string;    // 文件类型（如 "png"）
    taskCostTime?: string;
    nodeId?: string;
  }> | {
    failedReason?: {
      node_name: string;
      exception_message: string;
      traceback: string;
    };
  };
  netWssUrl?: string;    // 运行中时返回的WebSocket URL
}

export class RunningHubEngine extends CloudRenderEngine {
  private tokenPool: RunningHubTokenPool | null = null;
  private baseUrl: string;
  private workflowId: string;

  constructor() {
    super();
    this.baseUrl = config.runningHub?.baseUrl || 'https://www.runninghub.cn';
    this.workflowId = config.runningHub?.workflowId || '';

    // 初始化令牌池
    const keys = config.runningHubKeys || [];
    if (keys.length > 0) {
      this.tokenPool = new RunningHubTokenPool(keys);
    } else {
      console.warn('⚠️ [RunningHub] 令牌池未配置，将使用单Key降级模式');
    }

    console.log('🔧 [RunningHub] 引擎初始化');
    console.log('🌐 [RunningHub] Base URL:', this.baseUrl);
    console.log('📋 [RunningHub] Workflow ID:', this.workflowId || '未配置');
    console.log('🔑 [RunningHub] 令牌数量:', keys.length > 0 ? keys.length : '0 (单Key模式)');
  }

  /**
   * 从令牌池获取令牌，如果未启用则返回null
   */
  private getToken(): string {
    if (this.tokenPool) {
      return this.tokenPool.getNextToken();
    }
    // 降级：使用 config 中的单个 API Key
    const fallbackKey = config.runningHub?.apiKey || '';
    if (!fallbackKey) {
      throw new Error('[RunningHub] 无可用API Key');
    }
    return fallbackKey;
  }

  /**
   * 记录请求成功
   */
  private recordSuccess(token: string, responseTime: number): void {
    this.tokenPool?.recordSuccess(token, responseTime);
  }

  /**
   * 记录请求失败
   */
  private recordFailure(token: string, errorMessage: string): void {
    if (
      errorMessage.toLowerCase().includes('rate limit') ||
      errorMessage.toLowerCase().includes('too many') ||
      errorMessage.toLowerCase().includes('429')
    ) {
      this.tokenPool?.markRateLimited(token, 60000);
    }
    this.tokenPool?.recordFailure(token);
  }

  /**
   * 上传图片到 RunningHub
   * API端点：POST /task/openapi/upload
   */
  private async uploadImage(imageInput: string): Promise<string> {
    try {
      console.log('📤 [RunningHub] 开始上传图片...');

      let imageData: Buffer;
      let filename: string;

      // 处理不同的图片输入格式
      if (imageInput.startsWith('data:image')) {
        // Base64 图片
        console.log('📤 [RunningHub] 检测到Base64图片，转换为Buffer...');
        const base64Data = imageInput.split(',')[1];
        imageData = Buffer.from(base64Data, 'base64');

        // 从MIME类型提取文件扩展名
        const mimeMatch = imageInput.match(/data:image\/([^;]+)/);
        const ext = mimeMatch ? mimeMatch[1] : 'png';
        filename = `image_${Date.now()}.${ext}`;
      } else if (imageInput.startsWith('http://') || imageInput.startsWith('https://')) {
        // URL 图片，下载后上传
        console.log('📤 [RunningHub] 检测到图片URL，下载中...', imageInput);
        const imageResponse = await axios.get(imageInput, { responseType: 'arraybuffer' });
        imageData = Buffer.from(imageResponse.data);

        // 从URL提取文件名
        filename = imageInput.split('/').pop()?.split('?')[0] || `image_${Date.now()}.png`;
      } else {
        throw new Error(`不支持的图片格式: ${imageInput.substring(0, 50)}`);
      }

      // 上传到 RunningHub
      const formData = require('form-data');
      const form = new formData();
      form.append('file', imageData, { filename });
      form.append('apiKey', this.getToken());
      form.append('fileType', 'input');

      const uploadResponse = await axios.post(
        `${this.baseUrl}/task/openapi/upload`,
        form,
        {
          headers: {
            ...form.getHeaders(),
          },
          timeout: 60000,  // 上传超时60秒
        }
      );

      if (uploadResponse.data.code !== 0) {
        throw new Error(uploadResponse.data.message || uploadResponse.data.msg || '上传失败');
      }

      const uploadedFileName = uploadResponse.data.data.fileName;
      console.log('✅ [RunningHub] 图片上传成功:', uploadedFileName);

      return uploadedFileName;
    } catch (error: any) {
      console.error('❌ [RunningHub] 图片上传失败:', error.message);
      throw new Error(`RunningHub 图片上传失败: ${error.message}`);
    }
  }

  /**
   * 提交渲染任务到 RunningHub
   * API端点：POST /task/openapi/create
   */
  async submitTask(params: SubmitTaskParams): Promise<SubmitTaskResult> {
    const apiKey = this.getToken();
    const startTime = Date.now();

    try {
      const { inputImageUrl, workflowParams } = params;

      console.log('🚀 [RunningHub] 提交任务到:', `${this.baseUrl}/task/openapi/create`);
      console.log('📋 [RunningHub] 工作流ID:', this.workflowId);
      console.log('🖼️ [RunningHub] 输入图片:', inputImageUrl.substring(0, 100));

      // ✅ 先上传图片到 RunningHub
      let uploadedImagePath: string;

      if (inputImageUrl.startsWith('http') || inputImageUrl.startsWith('data:image')) {
        // 需要上传
        uploadedImagePath = await this.uploadImage(inputImageUrl);
      } else {
        // 已经是 RunningHub 的路径（如 "api/xxx.jpg"）
        uploadedImagePath = inputImageUrl;
      }

      // 构建节点信息列表（nodeInfoList）
      const nodeInfoList: Array<{nodeId: string, fieldName: string, fieldValue: string}> = [];

      // 判断使用哪个工作流（通过 workflowParams.workflowId 传入覆盖配置）
      const effectiveWorkflowId = (workflowParams?.workflowId as string) || this.workflowId;

      console.log('⚙️ [RunningHub] 使用工作流ID:', effectiveWorkflowId);

      if (effectiveWorkflowId === '2042949784834678786') {
        // Seedance 2.0 Fast 全能参考视频工作流（真人模型）
        // 节点1：RH_RhartVideoSparkvideo20FastMultimodalVideo（主生成节点）
        // 节点2,8,9,10,11,12,13,14,15：LoadImage（参考图片，最多9张）
        // 节点3：LoadVideo（参考视频，可选）
        const extraImages: string[] = (workflowParams?.extraImages as string[]) || [];
        const referenceVideoUrl: string = (workflowParams?.referenceVideoUrl as string) || '';

        // 第1张图片 -> 节点2 (LoadImage)
        nodeInfoList.push({ nodeId: '2', fieldName: 'image', fieldValue: uploadedImagePath });

        // 第2-9张图片 -> 对应节点
        const imageNodeMap = ['9', '8', '10', '11', '12', '13', '14', '15'];
        extraImages.forEach((img, idx) => {
          if (idx < imageNodeMap.length) {
            nodeInfoList.push({ nodeId: imageNodeMap[idx], fieldName: 'image', fieldValue: img });
          }
        });

        // 参考视频（可选）-> 节点3 (LoadVideo)
        if (referenceVideoUrl) {
          const videoPath = await this.uploadImage(referenceVideoUrl);
          nodeInfoList.push({ nodeId: '3', fieldName: 'file', fieldValue: videoPath });
        }

        // 节点1 文本参数
        if (workflowParams?.prompt) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'prompt', fieldValue: workflowParams.prompt as string });
        }
        if (workflowParams?.resolution) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'resolution', fieldValue: workflowParams.resolution as string });
        }
        if (workflowParams?.duration) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'duration', fieldValue: String(workflowParams.duration) });
        }
        if (workflowParams?.ratio) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'ratio', fieldValue: workflowParams.ratio as string });
        }
        if (workflowParams?.generateAudio !== undefined) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'generateAudio', fieldValue: String(workflowParams.generateAudio) });
        }
        if (workflowParams?.real_person_mode !== undefined) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'real_person_mode', fieldValue: String(workflowParams.real_person_mode) });
        }
        if (workflowParams?.conversion_slots !== undefined) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'conversion_slots', fieldValue: workflowParams.conversion_slots as string });
        }
        if (workflowParams?.skip_error !== undefined) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'skip_error', fieldValue: String(workflowParams.skip_error) });
        }
        if (workflowParams?.seed !== undefined) {
          nodeInfoList.push({ nodeId: '1', fieldName: 'seed', fieldValue: String(workflowParams.seed) });
        }

      } else if (effectiveWorkflowId === '2040756351814602754') {
        // 多角度调整工作流（Qwen Multiangle Camera）
        // Node 41: LoadImage - 图片输入
        // Node 126: QwenMultiangleCameraNode - 角度和缩放参数
        nodeInfoList.push({
          nodeId: '41',
          fieldName: 'image',
          fieldValue: uploadedImagePath,
        });

        if (workflowParams) {
          console.log('⚙️ [RunningHub] 多角度工作流参数:', workflowParams);

          // 水平角度 → 节点126 horizontal_angle
          if (workflowParams.horizontalAngle !== undefined) {
            nodeInfoList.push({
              nodeId: '126',
              fieldName: 'horizontal_angle',
              fieldValue: String(workflowParams.horizontalAngle),
            });
            console.log('✅ [RunningHub] 已设置水平角度:', workflowParams.horizontalAngle);
          }

          // 垂直角度 → 节点126 vertical_angle
          if (workflowParams.verticalAngle !== undefined) {
            nodeInfoList.push({
              nodeId: '126',
              fieldName: 'vertical_angle',
              fieldValue: String(workflowParams.verticalAngle),
            });
            console.log('✅ [RunningHub] 已设置垂直角度:', workflowParams.verticalAngle);
          }

          // 缩放/景别 → 节点126 zoom（INT类型，取整）
          if (workflowParams.zoom !== undefined) {
            nodeInfoList.push({
              nodeId: '126',
              fieldName: 'zoom',
              fieldValue: String(Math.round(Number(workflowParams.zoom))),
            });
            console.log('✅ [RunningHub] 已设置缩放景别:', Math.round(Number(workflowParams.zoom)));
          }
        }
      } else {
        // 默认：细节重绘工作流
        // 使用上传后的文件名
        nodeInfoList.push({
          nodeId: '17',        // 图片输入节点ID
          fieldName: 'image',
          fieldValue: uploadedImagePath,
        });

        // ✨ 映射工作流参数到对应节点
        if (workflowParams) {
          console.log('⚙️ [RunningHub] 工作流参数:', workflowParams);

          // 正向提示词 → 节点28 (PrimitiveString)
          if (workflowParams.positivePrompt) {
            nodeInfoList.push({
              nodeId: '28',
              fieldName: 'value',
              fieldValue: workflowParams.positivePrompt,
            });
            console.log('✅ [RunningHub] 已设置正向提示词:', workflowParams.positivePrompt);
          }

          // 负向提示词 → 节点5 (CLIPTextEncode)
          if (workflowParams.negativePrompt) {
            nodeInfoList.push({
              nodeId: '5',
              fieldName: 'text',
              fieldValue: workflowParams.negativePrompt,
            });
            console.log('✅ [RunningHub] 已设置负向提示词:', workflowParams.negativePrompt);
          }

          // 重绘强度 → 节点7 (KSampler) 的 denoise 参数
          if (workflowParams.intensity) {
            const denoiseMap: Record<string, number> = {
              'light': 0.08,    // 轻度：去噪8%
              'medium': 0.12,   // 中度：去噪12%
              'heavy': 0.15,    // 重度：去噪15%
            };
            const denoiseValue = denoiseMap[workflowParams.intensity] || 0.12;

            nodeInfoList.push({
              nodeId: '7',
              fieldName: 'denoise',
              fieldValue: denoiseValue.toString(),
            });
            console.log('✅ [RunningHub] 已设置去噪强度:', `${workflowParams.intensity} = ${denoiseValue}`);
          }
        }
      }

      console.log('📋 [RunningHub] 最终 nodeInfoList:', JSON.stringify(nodeInfoList, null, 2));

      // 调用正确的 RunningHub API
      const response = await axios.post<RunningHubSubmitResponse>(
        `${this.baseUrl}/task/openapi/create`,
        {
          apiKey,
          workflowId: effectiveWorkflowId,
          nodeInfoList: nodeInfoList,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 30000,
        }
      );

      console.log('📡 [RunningHub] API响应:', JSON.stringify(response.data));

      if (response.data.code !== 0) {
        const errorMsg = response.data.message || response.data.msg || 'RunningHub 提交任务失败';
        throw new Error(errorMsg);
      }

      const taskId = response.data.data.taskId;

      // 记录成功
      const responseTime = Date.now() - startTime;
      this.recordSuccess(apiKey, responseTime);

      console.log('✅ [RunningHub] 任务创建成功，taskId:', taskId);

      return {
        externalTaskId: taskId,
        status: 'queued',
      };
    } catch (error: any) {
      this.recordFailure(apiKey, error.message);
      console.error('❌ RunningHub submitTask 失败:', error.message);
      if (error.response) {
        console.error('📡 错误响应:', error.response.data);
      }
      throw new Error(`RunningHub 提交失败: ${error.message}`);
    }
  }

  /**
   * 查询任务状态和输出
   * API端点：POST /task/openapi/outputs
   */
  async queryTask(externalTaskId: string): Promise<QueryTaskResult> {
    const apiKey = this.getToken();

    try {
      console.log(`🔍 [RunningHub] 查询任务状态: ${externalTaskId}`);

      const response = await axios.post<RunningHubQueryResponse>(
        `${this.baseUrl}/task/openapi/outputs`,
        {
          apiKey,
          taskId: externalTaskId,
        },
        {
          headers: {
            'Content-Type': 'application/json',
          },
          timeout: 15000,
        }
      );

      const { code, data, message, msg, netWssUrl } = response.data;

      console.log(`📡 [RunningHub] 任务 ${externalTaskId} 返回 code:`, code);

      // 状态码映射（根据 Python 示例）
      let mappedStatus: QueryTaskResult['status'];
      let outputImageUrl: string | undefined;
      let errorMessage: string | undefined;
      let progress: number = 0;

      switch (code) {
        case 0:
          // 成功完成
          progress = 100;

          // 记录成功查询
          this.recordSuccess(apiKey, 0);

          // ✅ 关键修复：正确提取 fileUrl
          if (Array.isArray(data) && data.length > 0) {
            const firstOutput = data[0];
            if ('fileUrl' in firstOutput) {
              outputImageUrl = firstOutput.fileUrl;
              mappedStatus = 'succeeded';
              console.log('✅ [RunningHub] 任务完成，输出URL:', outputImageUrl);
            } else {
              mappedStatus = 'failed';
              errorMessage = '任务完成但输出格式错误';
              console.warn('⚠️ [RunningHub] 输出格式错误:', data);
            }
          } else {
            // data为空数组，说明节点有参数错误导致无输出
            mappedStatus = 'failed';
            errorMessage = '任务完成但无输出图片（请检查参数范围是否正确）';
            console.warn('⚠️ [RunningHub] 任务成功但 data 为空，可能存在节点参数错误:', data);
          }
          break;

        case 804:
          // 运行中
          mappedStatus = 'running';
          progress = 50;  // 默认进度50%
          console.log('⏳ [RunningHub] 任务运行中, WSS:', netWssUrl);
          break;

        case 813:
          // 排队中
          mappedStatus = 'pending';
          progress = 0;
          console.log('⏸ [RunningHub] 任务排队中');
          break;

        case 805:
          // 失败
          mappedStatus = 'failed';
          progress = 0;

          // 提取失败原因
          if (data && !Array.isArray(data) && 'failedReason' in data) {
            const failedReason = data.failedReason;
            errorMessage = `节点 ${failedReason?.node_name} 失败: ${failedReason?.exception_message}`;
            console.error('❌ [RunningHub] 任务失败:', errorMessage);
          } else {
            errorMessage = message || msg || '任务失败';
          }
          break;

        default:
          console.warn('⚠️ [RunningHub] 未知状态码:', code);
          mappedStatus = 'pending';
      }

      return {
        externalTaskId,
        status: mappedStatus,
        progress,
        outputImageUrl,
        errorMessage,
      };
    } catch (error: any) {
      this.recordFailure(apiKey, error.message);
      console.error('❌ RunningHub queryTask 失败:', error.message);
      if (error.response) {
        console.error('📡 错误响应:', error.response.data);
      }
      throw new Error(`RunningHub 查询失败: ${error.message}`);
    }
  }

  /**
   * 取消任务
   */
  async cancelTask(externalTaskId: string): Promise<void> {
    try {
      await axios.delete(`${this.baseUrl}/v1/tasks/${externalTaskId}`, {
        headers: {
          'Authorization': `Bearer ${this.getToken()}`,
        },
        timeout: 15000,
      });
    } catch (error: any) {
      console.error('❌ RunningHub cancelTask 失败:', error.message);
    }
  }
}
