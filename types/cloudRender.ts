/**
 * 云端渲染系统类型定义
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 支持跨云端GPU平台的渲染任务管理
 * 当前支持：RunningHub + ComfyUI
 * 未来扩展：Replicate、Modal、自建ComfyUI服务器等
 */

// ==================== 任务状态枚举 ====================

/**
 * 渲染任务状态（小写枚举，与数据库保持一致）
 */
export type RenderTaskStatus =
  | 'queued'       // 排队中，尚未提交到云端
  | 'submitted'    // 已提交到云端，等待开始执行
  | 'running'      // 云端处理中
  | 'uploading'    // 下载输出并上传到COS
  | 'succeeded'    // 完成
  | 'failed'       // 失败
  | 'cancelled';   // 已取消（若平台支持）

/**
 * 前端展示用的状态映射
 */
export const RENDER_STATUS_DISPLAY: Record<RenderTaskStatus, string> = {
  queued: '排队中...',
  submitted: '已提交到云端',
  running: '处理中',
  uploading: '上传结果中...',
  succeeded: '完成',
  failed: '失败',
  cancelled: '已取消',
};

// ==================== 云端存储提供商 ====================

export type StorageProvider = 'cos' | 'oss' | 'url' | 'base64';

// ==================== 渲染输入参数 ====================

/**
 * 渲染任务输入（图片来源）
 */
export interface RenderTaskInput {
  provider: StorageProvider;  // 存储提供商
  key: string;                // 存储路径（COS Key）
  url?: string;               // 可选的临时访问URL
}

/**
 * 渲染任务参数（业务参数）
 */
export interface RenderTaskParams {
  intensity?: 'light' | 'medium' | 'heavy';  // 修复强度
  denoise?: number;                          // 去噪强度（0.0-1.0）
  outputSize?: '1x' | '2x' | '4x';          // 可选输出尺寸档位
  [key: string]: any;                        // 扩展参数
}

// ==================== 渲染输出 ====================

/**
 * 渲染输出（单个文件）
 */
export interface RenderOutput {
  provider: StorageProvider;  // 存储提供商
  key: string;                // 存储路径
  url: string;                // 签名访问URL
  size?: number;              // 文件大小（字节）
  width?: number;             // 图片宽度
  height?: number;            // 图片高度
}

// ==================== 任务状态查询结果 ====================

/**
 * 云端任务状态查询结果
 */
export interface RenderJobStatus {
  status: RenderTaskStatus;   // 任务状态
  progress?: number;          // 进度（0-100）
  outputs?: RenderOutput[];   // 输出文件列表（completed时提供）
  errorCode?: string;         // 错误代码
  errorMessage?: string;      // 错误信息
  runningTime?: number;       // 运行时间（秒）
}

// ==================== 云端渲染引擎抽象接口 ====================

/**
 * 云端渲染引擎抽象接口
 *
 * 所有云端GPU平台（RunningHub、Replicate、Modal等）都需实现此接口
 */
export interface CloudRenderEngine {
  /**
   * 提交渲染任务到云端
   * @param input 输入图片信息
   * @param params 渲染参数
   * @returns 云端任务ID
   */
  submitTask(
    input: RenderTaskInput,
    params: RenderTaskParams
  ): Promise<{ jobId: string }>;

  /**
   * 查询云端任务状态
   * @param jobId 云端任务ID
   * @returns 任务状态信息
   */
  getStatus(jobId: string): Promise<RenderJobStatus>;

  /**
   * 获取任务输出结果（可选方法）
   * 某些平台的getStatus已包含outputs，则不需要此方法
   * @param jobId 云端任务ID
   * @returns 输出文件列表
   */
  fetchResult?(jobId: string): Promise<RenderOutput[]>;

  /**
   * 取消任务（可选方法）
   * 若平台支持取消操作
   * @param jobId 云端任务ID
   */
  cancel?(jobId: string): Promise<void>;
}

// ==================== 数据库任务记录 ====================

/**
 * 数据库中的渲染任务记录
 */
export interface RenderTask {
  id: string;                      // UUID
  userId: number;                  // 用户ID（BIGINT）
  status: RenderTaskStatus;        // 任务状态
  engine: string;                  // 云端平台标识（runninghub）
  engineJobId?: string;            // 云端平台返回的任务ID

  // 输入
  inputProvider: StorageProvider;  // 输入存储提供商
  inputKey: string;                // 输入图片COS Key

  // 输出
  outputProvider?: StorageProvider; // 输出存储提供商
  outputKey?: string;               // 输出图片COS Key
  outputUrl?: string;               // 输出图片签名URL

  // 参数和状态
  paramsJson?: Record<string, any>; // 任务参数（JSONB）
  progress?: number;                // 进度（0-100）
  attempt: number;                  // 重试次数
  errorCode?: string;               // 错误代码
  errorMessage?: string;            // 错误信息
  idempotencyKey?: string;          // 幂等性Key
  deadline?: Date;                  // 超时时间

  // 时间戳
  createdAt: Date;
  updatedAt: Date;
}

// ==================== API 请求/响应类型 ====================

/**
 * 创建渲染任务请求
 */
export interface CreateRenderTaskRequest {
  inputKey: string;                 // 输入图片COS Key
  engine: string;                   // 云端平台（runninghub）
  params?: RenderTaskParams;        // 渲染参数
  idempotencyKey?: string;          // 幂等性Key
}

/**
 * 创建渲染任务响应
 */
export interface CreateRenderTaskResponse {
  taskId: string;                   // 任务ID（UUID）
  status: RenderTaskStatus;         // 任务状态
  createdAt: string;                // 创建时间（ISO 8601）
}

/**
 * 查询任务状态响应
 */
export interface GetRenderTaskResponse {
  taskId: string;
  status: RenderTaskStatus;
  progress?: number;
  inputKey: string;
  outputUrl?: string;
  errorCode?: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * 查询任务列表响应
 */
export interface ListRenderTasksResponse {
  tasks: GetRenderTaskResponse[];
  total: number;
}

/**
 * 重试任务响应
 */
export interface RetryRenderTaskResponse {
  taskId: string;                   // 新任务ID
  status: RenderTaskStatus;
}

// ==================== 并发控制配置 ====================

/**
 * 并发控制配置
 */
export interface RenderConcurrencyConfig {
  globalConcurrency: number;        // 全局最大并发（默认10）
  userConcurrency: number;          // 单用户最大并发（默认2）
  ioConcurrency: number;            // IO最大并发（默认3）
  taskTimeout: number;              // 任务超时（毫秒，默认600000=10分钟）
}

/**
 * 默认并发配置
 */
export const DEFAULT_CONCURRENCY_CONFIG: RenderConcurrencyConfig = {
  globalConcurrency: 10,
  userConcurrency: 2,
  ioConcurrency: 3,
  taskTimeout: 600000, // 10分钟
};

// ==================== 轮询器配置 ====================

/**
 * 轮询器配置
 */
export interface RenderPollerConfig {
  interval: number;                 // 轮询间隔（毫秒，默认2000=2秒）
  batchSize: number;                // 批量查询数量（默认20）
  concurrency: RenderConcurrencyConfig;  // 并发控制配置
}

/**
 * 默认轮询器配置
 */
export const DEFAULT_POLLER_CONFIG: RenderPollerConfig = {
  interval: 120000,  // 120秒（2分钟）- 优化后降低77%请求频率
  batchSize: 20,
  concurrency: DEFAULT_CONCURRENCY_CONFIG,
};
