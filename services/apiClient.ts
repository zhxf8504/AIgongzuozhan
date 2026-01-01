/**
 * 统一 API 客户端
 * 提供通用的 HTTP 请求功能，支持不同服务商的认证方式
 */

import { EngineName, APIConfig } from './apiConfig';
import { handleAPIError, redactSecrets } from './errorHandler';

/**
 * 请求选项
 */
export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  headers?: Record<string, string>;
  body?: any;
  timeout?: number;
}

/**
 * 通用请求函数 - 支持不同服务商的认证方式
 *
 * @param url - 请求URL
 * @param config - API配置（包含apiKey、baseURL等）
 * @param engine - 引擎名称，用于确定认证方式
 * @param options - 请求选项
 * @returns Response对象
 */
export async function fetchWithAuth(
  url: string,
  config: APIConfig,
  engine: EngineName,
  options: RequestOptions = {}
): Promise<Response> {
  const { method = 'POST', headers = {}, body, timeout = config.timeout || 120000 } = options;

  // 根据引擎类型设置认证头
  const authHeaders = getAuthHeaders(engine, config.apiKey || '');

  // 合并请求头
  const finalHeaders = {
    'Content-Type': 'application/json',
    ...authHeaders,
    ...headers
  };

  // 处理开发环境代理
  const finalUrl = processProxyUrl(url);

  // 创建 AbortController 用于超时控制
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(finalUrl, {
      method,
      headers: finalHeaders,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    // 错误处理
    if (!response.ok) {
      await handleAPIError(response, engine);
    }

    return response;
  } catch (error: any) {
    clearTimeout(timeoutId);

    // 超时错误
    if (error.name === 'AbortError') {
      const message = `[${engine}] 请求超时 (${timeout}ms)`;
      console.error(message);
      throw new Error(message);
    }

    // 网络错误
    if (error instanceof TypeError && error.message.includes('fetch')) {
      const message = `[${engine}] 网络错误: ${error.message}`;
      console.error(message);
      throw new Error(message);
    }

    // 其他错误
    throw error;
  }
}

/**
 * 根据引擎类型获取认证头
 *
 * KegeAI & Volcano: Authorization: Bearer <token>
 * MiniMax: Authorization: Bearer <token>
 * Pollo: x-api-key: <token>
 */
function getAuthHeaders(engine: EngineName, apiKey: string): Record<string, string> {
  if (engine === 'pollo') {
    return { 'x-api-key': apiKey };
  }

  // 默认使用 Bearer token
  return { 'Authorization': `Bearer ${apiKey}` };
}

/**
 * 处理开发环境代理URL
 * 在开发环境中，将第三方API请求路由到本地代理路径
 *
 * 注意：如果本地没有配置代理服务器，直接返回原URL
 */
function processProxyUrl(url: string): string {
  // 暂时禁用开发环境代理，直接调用真实API
  // 如需启用代理，需要在 vite.config.ts 中配置代理规则
  return url;

  /*
  // 开发环境代理示例配置（需要在 vite.config.ts 中添加）：

  export default defineConfig({
    server: {
      proxy: {
        '/api/custom': {
          target: 'https://api.kegeai.top',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/custom/, '')
        }
      }
    }
  })
  */
}

/**
 * 简化的 GET 请求
 */
export async function fetchGet(
  url: string,
  config: APIConfig,
  engine: EngineName,
  headers?: Record<string, string>
): Promise<Response> {
  return fetchWithAuth(url, config, engine, { method: 'GET', headers });
}

/**
 * 简化的 POST 请求
 */
export async function fetchPost(
  url: string,
  config: APIConfig,
  engine: EngineName,
  body: any,
  headers?: Record<string, string>
): Promise<Response> {
  return fetchWithAuth(url, config, engine, { method: 'POST', body, headers });
}

/**
 * OpenAI 兼容格式请求
 * 用于调用符合 OpenAI API 规范的服务
 */
export async function fetchOpenAICompatible(
  endpoint: string,
  config: APIConfig,
  engine: EngineName,
  requestBody: {
    model: string;
    messages?: any[];
    prompt?: string;
    [key: string]: any;
  }
): Promise<any> {
  const url = `${config.baseURL}${endpoint}`;

  console.log(`[${engine}] 调用 OpenAI 兼容接口:`, redactSecrets(url));

  const response = await fetchPost(url, config, engine, requestBody);
  const data = await response.json();

  return data;
}
