/**
 * API配置文件
 * 统一管理所有AI引擎的API配置信息
 */

export interface APIConfig {
  baseURL: string;
  apiKey?: string;
  headers?: Record<string, string>;
  timeout?: number;
}

export interface ImageGenerationParams {
  prompt: string;
  aspectRatio?: string;
  imageSize?: string;
  referenceImages?: string[]; // Base64 or URLs
  numberOfImages?: number;
}

export interface VideoGenerationParams {
  prompt: string;
  imageUrl?: string; // HTTPS URL (首帧图片，可选)
  lastFrameImageUrl?: string; // HTTPS URL (尾帧图片，可选 - 用于 MiniMax 首尾帧模式)
  imageUrls?: string[]; // HTTPS URL数组 (序列帧模式，可选 - 用于 FRAME_SEQUENCE 模式)
  aspectRatio?: string;
  resolution?: string;
  duration?: number;
}

// KegeAI配置 (api.kegeai.top)
export const KEGE_AI_CONFIG: APIConfig = {
  baseURL: 'https://api.kegeai.top',
  apiKey: 'sk-RnYoDZpPopwxt4WQZparR2X8IcAcyAgxIxcMo0m9Xss6R7nR',
  timeout: 120000 // 2分钟
};

// Volcano配置 (火山引擎)
export const VOLCANO_CONFIG: APIConfig = {
  baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
  apiKey: '50201278-fa96-48bf-91ef-b6b01a541ccc',
  timeout: 120000
};

// MiniMax配置 (海螺AI)
export const MINIMAX_CONFIG: APIConfig = {
  baseURL: 'https://api.minimaxi.com/v1',
  apiKey: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJHcm91cE5hbWUiOiLml6XnhafluILngqvlvanmmbrmmJ_kvKDlqpIiLCJVc2VyTmFtZSI6IuaXpeeFp-W4gueCq-W9qeaZuuaYn-S8oOWqkiIsIkFjY291bnQiOiIiLCJTdWJqZWN0SUQiOiIyMDAwMDk4MzE4MTE3NTA3MTg2IiwiUGhvbmUiOiIxNzc2MzM5NTY5MSIsIkdyb3VwSUQiOiIyMDAwMDk4MzE4MTEzMzEyODgyIiwiUGFnZU5hbWUiOiIiLCJNYWlsIjoiIiwiQ3JlYXRlVGltZSI6IjIwMjUtMTItMjQgMTA6MjQ6MjQiLCJUb2tlblR5cGUiOjEsImlzcyI6Im1pbmltYXgifQ.US5tYrmsvkggbiWLa8MSaTsEFSVB1szJY-bSoFx2A7Ia5Orghj5APJOkFVrzmEpVQejoSHmKihGAtmWppwsxdySVce96-5_4YJWfzN40olsFfX3Xw3eDQxyRj3O9H4mizf9RegUU5wsJRjHqQBCIX208ZTuCwfou0WaWShTxOwEAKLm6aRuEOU5w29PFGj4_y6yGIdivcGKqjg2sn4JU-iIJC0eYmgFB-q2gnep6vsdzfbfzvpdvKFv6nlfAxLM-22EmT_OpwD4hv_d7PZKi6rsbmkLEVjIkaV9xnXwSC6IsB9At7g8zu6QXNbHMfnU6dpQGyf6g08x1gDh1yP4kug',
  timeout: 300000 // 5分钟（视频生成较慢）
};

// Pollo配置
export const POLLO_CONFIG: APIConfig = {
  baseURL: 'https://pollo.ai/api/platform',
  apiKey: 'pollo_zPUcCUldWQEnr2uDmFDSqwtbpn0Z4peczSzXbWbrnqI8',
  timeout: 300000
};

// 模型映射
export const MODEL_MAPPING = {
  // KegeAI 图片模型
  'gemini-3-pro-image-preview': {
    engine: 'kegeai',
    actualModel: 'gemini-3-pro-image-preview',
    type: 'image'
  },
  'gpt-4o-image-vip': {
    engine: 'kegeai',
    actualModel: 'gpt-4o-image-vip',
    type: 'image'
  },

  // Volcano 图片模型
  'doubao-seedream-4-5-251128': {
    engine: 'volcano',
    actualModel: 'doubao-seedream-4-5-251128',
    type: 'image'
  },

  // Volcano 文本分析模型（用于剧本解析）
  'doubao-seed-1-6-vision-250815': {
    engine: 'volcano',
    actualModel: 'doubao-seed-1-6-vision-250815',
    type: 'text'
  },

  // KegeAI 视频模型
  'veo-3.1-fast-generate-preview': {
    engine: 'kegeai',
    actualModel: 'veo-3.1-fast-generate-preview',
    type: 'video'
  },
  'veo3.1-components': {
    engine: 'kegeai',
    actualModel: 'veo3.1-components',
    type: 'video'
  },
  'veo3.1-pro': {
    engine: 'kegeai',
    actualModel: 'veo3.1-pro',
    type: 'video'
  },
  'grok-video-3': {
    engine: 'kegeai',
    actualModel: 'grok-video-3',
    type: 'video'
  },

  // Volcano 视频模型
  'doubao-seedance-1-0-pro-fast-251015': {
    engine: 'volcano',
    actualModel: 'doubao-seedance-1-0-pro-fast-251015',
    type: 'video'
  },
  'doubao-seedance-1-5-pro-251215': {
    engine: 'volcano',
    actualModel: 'doubao-seedance-1-5-pro-251215',
    type: 'video'
  },

  // MiniMax 视频模型
  'MiniMax-Hailuo-02': {
    engine: 'minimax',
    actualModel: 'MiniMax-Hailuo-02', // 首尾帧模式专用
    type: 'video'
  },
  'MiniMax-Hailuo-2.3': {
    engine: 'minimax',
    actualModel: 'MiniMax-Hailuo-2.3', // 首帧、文生视频模式
    type: 'video'
  },

  // Pollo 视频模型
  'pollo-sora-2': {
    engine: 'pollo',
    actualModel: 'sora-v2',
    type: 'video'
  },
  'pollo-veo-3.1': {
    engine: 'pollo',
    actualModel: 'veo-3.1',
    type: 'video'
  }
} as const;

export type ModelName = keyof typeof MODEL_MAPPING;
export type EngineName = 'kegeai' | 'volcano' | 'minimax' | 'pollo';

/**
 * 从 LocalStorage 读取运行时配置
 *
 * 优先级：
 * 1. LocalStorage 中的用户自定义配置
 * 2. 代码中硬编码的默认配置
 *
 * @param engine - 引擎名称
 * @returns API配置对象
 */
export function resolveProviderRuntimeConfig(engine: EngineName): APIConfig {
  try {
    // 尝试从 LocalStorage 读取用户自定义配置
    const storageKey = `api_config_${engine}`;
    const storedConfig = localStorage.getItem(storageKey);

    if (storedConfig) {
      const parsedConfig = JSON.parse(storedConfig) as APIConfig;

      // 验证配置完整性
      if (parsedConfig.baseURL && parsedConfig.apiKey) {
        console.log(`[${engine}] 使用 LocalStorage 配置`);
        return parsedConfig;
      }
    }
  } catch (e) {
    console.warn(`[${engine}] 读取 LocalStorage 配置失败，使用默认配置:`, e);
  }

  // 降级到硬编码默认配置
  const defaultConfigs: Record<EngineName, APIConfig> = {
    kegeai: KEGE_AI_CONFIG,
    volcano: VOLCANO_CONFIG,
    minimax: MINIMAX_CONFIG,
    pollo: POLLO_CONFIG
  };

  console.log(`[${engine}] 使用默认配置`);
  return defaultConfigs[engine];
}

/**
 * 保存 API 配置到 LocalStorage
 *
 * @param engine - 引擎名称
 * @param config - API配置对象
 */
export function saveProviderConfig(engine: EngineName, config: APIConfig): void {
  try {
    const storageKey = `api_config_${engine}`;
    localStorage.setItem(storageKey, JSON.stringify(config));
    console.log(`[${engine}] 配置已保存到 LocalStorage`);
  } catch (e) {
    console.error(`[${engine}] 保存配置到 LocalStorage 失败:`, e);
  }
}

/**
 * 清除 API 配置（恢复默认）
 *
 * @param engine - 引擎名称
 */
export function clearProviderConfig(engine: EngineName): void {
  try {
    const storageKey = `api_config_${engine}`;
    localStorage.removeItem(storageKey);
    console.log(`[${engine}] 配置已清除，将使用默认配置`);
  } catch (e) {
    console.error(`[${engine}] 清除配置失败:`, e);
  }
}

