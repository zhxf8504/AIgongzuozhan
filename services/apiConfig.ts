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
  apiKey: '',
  timeout: 300000 // 5分钟
};

// Volcano配置 (火山引擎)
export const VOLCANO_CONFIG: APIConfig = {
  baseURL: 'https://ark.cn-beijing.volces.com/api/v3',
  apiKey: '',
  timeout: 300000 // 5分钟
};

// MiniMax配置 (海螺AI)
export const MINIMAX_CONFIG: APIConfig = {
  baseURL: 'https://api.minimaxi.com/v1', // ✅ 官方文档确认：https://api.minimaxi.com
  apiKey: '',
  timeout: 300000 // 5分钟（视频生成较慢）
};

// Pollo配置
export const POLLO_CONFIG: APIConfig = {
  baseURL: 'https://pollo.ai/api/platform',
  apiKey: '',
  timeout: 300000
};

// 模型映射
export const MODEL_MAPPING = {
  // KegeAI 图片模型
  'gpt-image-2': {
    engine: 'kegeai',
    actualModel: 'gpt-image-2',
    type: 'image'
  },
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
  'doubao-seedream-5-0-260128': {
    engine: 'volcano',
    actualModel: 'doubao-seedream-5-0-260128',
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
 * 从后端获取令牌池配置
 *
 * @param engine - 引擎名称
 * @returns API配置对象或null
 */
async function fetchTokenFromBackend(engine: EngineName): Promise<APIConfig | null> {
  try {
    const token = localStorage.getItem('dazzling_star_token');

    if (!token) {
      console.warn(`[${engine}] 未登录，无法从后端获取令牌`);
      return null;
    }

    const response = await fetch(`/api/tokens/${engine}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      console.warn(`[${engine}] 从后端获取令牌失败: ${response.status}`);
      return null;
    }

    const data = await response.json();

    if (data.success && data.data?.apiKey && data.data?.baseURL) {
      console.log(`[${engine}] 成功从后端令牌池获取配置`);
      return {
        baseURL: data.data.baseURL,
        apiKey: data.data.apiKey,
        timeout: 120000
      };
    }

    return null;
  } catch (error) {
    console.error(`[${engine}] 从后端获取令牌异常:`, error);
    return null;
  }
}

/**
 * 从缓存读取运行时配置
 *
 * 优先级：
 * 1. 后端令牌池（自动从服务器获取最新令牌）
 * 2. LocalStorage 中的用户自定义配置
 * 3. 代码中硬编码的默认配置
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
 * 异步获取 API 配置（优先从后端令牌池获取）
 *
 * 优先级：
 * 1. 后端令牌池（需要登录）
 * 2. LocalStorage 用户配置
 * 3. 硬编码默认配置
 *
 * @param engine - 引擎名称
 * @returns API配置对象
 */
export async function resolveProviderRuntimeConfigAsync(engine: EngineName): Promise<APIConfig> {
  // 1. 尝试从后端令牌池获取
  const backendConfig = await fetchTokenFromBackend(engine);
  if (backendConfig) {
    return backendConfig;
  }

  // 2. 降级到同步方法（LocalStorage 或默认配置）
  return resolveProviderRuntimeConfig(engine);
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

