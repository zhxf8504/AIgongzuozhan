/**
 * AI引擎统一接口
 * 定义所有AI引擎必须实现的标准接口
 */

import { ImageGenerationParams, VideoGenerationParams } from './apiConfig';

export interface AIEngineInterface {
  /**
   * 生成图片
   * @param params 图片生成参数
   * @param model 模型名称
   * @returns Base64图片数据
   */
  generateImage(params: ImageGenerationParams, model: string): Promise<string | null>;

  /**
   * 生成视频
   * @param params 视频生成参数
   * @param model 模型名称
   * @returns 视频URL
   */
  generateVideo(params: VideoGenerationParams, model: string): Promise<string | null>;

  /**
   * 检查引擎健康状态
   */
  healthCheck(): Promise<boolean>;
}

export interface ImageGenerationResponse {
  success: boolean;
  data?: string; // Base64
  error?: string;
}

export interface VideoGenerationResponse {
  success: boolean;
  data?: string; // URL
  error?: string;
  taskId?: string; // 用于异步查询
}
