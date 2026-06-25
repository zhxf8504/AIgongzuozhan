/**
 * AI引擎路由器
 * 统一的API调用入口，负责根据模型选择合适的引擎
 */

import { AIEngineInterface } from './aiEngineInterface';
import { KegeAIEngine } from './engines/kegeaiEngine';
import { VolcanoEngine } from './engines/volcanoEngine';
import { MiniMaxEngine } from './engines/minimaxEngine';
import { PolloEngine } from './engines/polloEngine';
import { MODEL_MAPPING, EngineName, ModelName, ImageGenerationParams, VideoGenerationParams } from './apiConfig';

export class AIEngineRouter {
  private engines: Map<EngineName, AIEngineInterface>;

  constructor() {
    this.engines = new Map();
    this.engines.set('kegeai', new KegeAIEngine());
    this.engines.set('volcano', new VolcanoEngine());
    this.engines.set('minimax', new MiniMaxEngine());
    this.engines.set('pollo', new PolloEngine());
  }

  /**
   * 生成图片（统一入口）
   * @param modelName 模型名称（如 'gemini-3-pro-image-preview'）
   * @param params 图片生成参数
   * @returns Base64图片数据
   */
  async generateImage(modelName: ModelName, params: ImageGenerationParams): Promise<string | null> {
    const modelInfo = MODEL_MAPPING[modelName];

    if (!modelInfo) {
      console.error(`未知模型: ${modelName}`);
      return null;
    }

    if (modelInfo.type !== 'image') {
      console.error(`模型 ${modelName} 不支持图片生成`);
      return null;
    }

    const engine = this.engines.get(modelInfo.engine);

    if (!engine) {
      console.error(`引擎 ${modelInfo.engine} 未初始化`);
      return null;
    }

    console.log(`[API Router] 使用引擎: ${modelInfo.engine}, 模型: ${modelInfo.actualModel}`);

    try {
      const result = await engine.generateImage(params, modelInfo.actualModel);
      return result;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      // 上游过载错误直接向上抛出，让UI层显示弹窗
      if (msg.includes('上游负载')) throw error;
      console.error(`[API Router] 图片生成失败:`, error);
      return null;
    }
  }

  /**
   * 生成视频（统一入口）
   * @param modelName 模型名称（如 'veo-3.1-fast-generate-preview'）
   * @param params 视频生成参数
   * @returns 视频URL
   */
  async generateVideo(modelName: ModelName, params: VideoGenerationParams): Promise<string | null> {
    const modelInfo = MODEL_MAPPING[modelName];

    if (!modelInfo) {
      console.error(`未知模型: ${modelName}`);
      return null;
    }

    if (modelInfo.type !== 'video') {
      console.error(`模型 ${modelName} 不支持视频生成`);
      return null;
    }

    const engine = this.engines.get(modelInfo.engine);

    if (!engine) {
      console.error(`引擎 ${modelInfo.engine} 未初始化`);
      return null;
    }

    console.log(`[API Router] 使用引擎: ${modelInfo.engine}, 模型: ${modelInfo.actualModel}`);

    try {
      const result = await engine.generateVideo(params, modelInfo.actualModel);
      return result;
    } catch (error) {
      console.error(`[API Router] 视频生成失败:`, error);
      return null;
    }
  }

  /**
   * 检查指定引擎的健康状态
   */
  async checkEngineHealth(engineName: EngineName): Promise<boolean> {
    const engine = this.engines.get(engineName);
    if (!engine) return false;
    return await engine.healthCheck();
  }

  /**
   * 检查所有引擎的健康状态
   */
  async checkAllEnginesHealth(): Promise<Record<EngineName, boolean>> {
    const results: Record<string, boolean> = {};

    for (const [name, engine] of this.engines.entries()) {
      results[name] = await engine.healthCheck();
    }

    return results as Record<EngineName, boolean>;
  }

  /**
   * 获取指定模型的引擎信息
   */
  getModelInfo(modelName: ModelName) {
    return MODEL_MAPPING[modelName];
  }

  /**
   * 获取所有可用的图片生成模型
   */
  getImageModels(): ModelName[] {
    return Object.keys(MODEL_MAPPING).filter(
      (key) => MODEL_MAPPING[key as ModelName].type === 'image'
    ) as ModelName[];
  }

  /**
   * 获取所有可用的视频生成模型
   */
  getVideoModels(): ModelName[] {
    return Object.keys(MODEL_MAPPING).filter(
      (key) => MODEL_MAPPING[key as ModelName].type === 'video'
    ) as ModelName[];
  }

  /**
   * 根据引擎名称获取可用模型
   */
  getModelsByEngine(engineName: EngineName): ModelName[] {
    return Object.keys(MODEL_MAPPING).filter(
      (key) => MODEL_MAPPING[key as ModelName].engine === engineName
    ) as ModelName[];
  }
}

// 导出全局单例
export const aiRouter = new AIEngineRouter();
