/**
 * 云端渲染引擎抽象接口
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 所有云端GPU平台的实现都必须继承此抽象类
 */

import type {
  CloudRenderEngine as ICloudRenderEngine,
  RenderTaskInput,
  RenderTaskParams,
  RenderJobStatus,
  RenderOutput,
} from '../../types/cloudRender';

/**
 * CloudRenderEngine 抽象基类
 *
 * 提供通用的日志、错误处理等功能
 * 子类只需实现核心的提交、查询、获取结果方法
 */
export abstract class CloudRenderEngine implements ICloudRenderEngine {
  protected readonly engineName: string;

  constructor(engineName: string) {
    this.engineName = engineName;
  }

  /**
   * 提交渲染任务到云端
   * 子类必须实现
   */
  abstract submitTask(
    input: RenderTaskInput,
    params: RenderTaskParams
  ): Promise<{ jobId: string }>;

  /**
   * 查询云端任务状态
   * 子类必须实现
   */
  abstract getStatus(jobId: string): Promise<RenderJobStatus>;

  /**
   * 获取任务输出结果（可选）
   * 如果getStatus已包含outputs，子类可不实现此方法
   */
  async fetchResult?(jobId: string): Promise<RenderOutput[]>;

  /**
   * 取消任务（可选）
   * 如果平台支持取消操作，子类可实现此方法
   */
  async cancel?(jobId: string): Promise<void>;

  /**
   * 日志工具方法
   */
  protected log(message: string, ...args: any[]): void {
    console.log(`[${this.engineName}] ${message}`, ...args);
  }

  protected logError(message: string, error?: any): void {
    console.error(`[${this.engineName}] ❌ ${message}`, error);
  }

  protected logSuccess(message: string, ...args: any[]): void {
    console.log(`[${this.engineName}] ✅ ${message}`, ...args);
  }

  /**
   * 错误处理工具方法
   */
  protected handleError(error: any, context: string): never {
    const errorMessage = error?.message || error?.toString() || 'Unknown error';
    this.logError(`${context}: ${errorMessage}`, error);

    throw new Error(`[${this.engineName}] ${context}: ${errorMessage}`);
  }

  /**
   * 验证输入参数
   */
  protected validateInput(input: RenderTaskInput): void {
    if (!input.key) {
      throw new Error(`[${this.engineName}] Missing input key`);
    }
    if (!input.provider) {
      throw new Error(`[${this.engineName}] Missing storage provider`);
    }
  }

  /**
   * 验证任务ID
   */
  protected validateJobId(jobId: string): void {
    if (!jobId || typeof jobId !== 'string') {
      throw new Error(`[${this.engineName}] Invalid job ID: ${jobId}`);
    }
  }
}

/**
 * 云端渲染引擎工厂
 *
 * 根据引擎名称创建对应的引擎实例
 */
export class CloudRenderEngineFactory {
  private static engines: Map<string, CloudRenderEngine> = new Map();

  /**
   * 注册引擎
   */
  static register(name: string, engine: CloudRenderEngine): void {
    this.engines.set(name.toLowerCase(), engine);
    console.log(`✅ Registered cloud render engine: ${name}`);
  }

  /**
   * 获取引擎实例
   */
  static getEngine(name: string): CloudRenderEngine {
    const engine = this.engines.get(name.toLowerCase());
    if (!engine) {
      throw new Error(`Cloud render engine not found: ${name}`);
    }
    return engine;
  }

  /**
   * 获取所有已注册的引擎名称
   */
  static getEngineNames(): string[] {
    return Array.from(this.engines.keys());
  }

  /**
   * 清空所有引擎（用于测试）
   */
  static clear(): void {
    this.engines.clear();
  }
}
