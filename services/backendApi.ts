/**
 * 后端 API 配置和通用请求方法
 */

// 后端 API 基础地址（生产环境使用空字符串，使用相对路径）
export const BACKEND_API_BASE_URL = '';

// 开发模式：仅在 development 模式下且 VITE_USE_MOCK=true 时才跳过真实后端
export const DEV_MODE_SKIP_BACKEND =
  import.meta.env?.MODE === 'development' &&
  import.meta.env?.VITE_USE_MOCK === 'true';

// Token 存储键
const TOKEN_KEY = 'dazzling_star_token';
const USER_KEY = 'dazzling_star_user';

// HTTP/2 重试配置
const MAX_HTTP2_RETRIES = 2;
const HTTP2_RETRY_BASE_DELAY = 1000;

/**
 * 获取存储的 token
 */
export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

/**
 * 设置 token
 */
export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

/**
 * 清除 token
 */
export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

/**
 * 获取存储的用户信息
 */
export function getStoredUser(): any {
  const userStr = localStorage.getItem(USER_KEY);
  return userStr ? JSON.parse(userStr) : null;
}

/**
 * 设置用户信息
 */
export function setStoredUser(user: any): void {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * 判断是否是 HTTP/2 协议错误（可重试）
 */
function isHttp2ProtocolError(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    message.includes('err_http2_protocol_error') ||
    message.includes('failed to fetch')
  );
}

/**
 * 带 HTTP/2 重试的 fetch 封装
 */
async function fetchWithHttp2Retry(
  url: string,
  config: RequestInit,
  retries: number = MAX_HTTP2_RETRIES
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, config);
      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (isHttp2ProtocolError(lastError) && attempt < retries) {
        const delay = HTTP2_RETRY_BASE_DELAY * Math.pow(2, attempt);
        console.warn(
          `[HTTP/2 重试] ${url} - 第 ${attempt + 1} 次失败，${delay}ms 后重试`,
          lastError.message
        );
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        break;
      }
    }
  }

  throw lastError || new Error('请求失败');
}

/**
 * 通用 API 请求方法
 */
export async function request<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const url = `${BACKEND_API_BASE_URL}${endpoint}`;
  const token = getToken();

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  // 添加认证 token
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config: RequestInit = {
    ...options,
    headers,
  };

  try {
    // 使用带 HTTP/2 重试的 fetch
    const response = await fetchWithHttp2Retry(url, config);

    // 特殊处理：429 Too Many Requests
    if (response.status === 429) {
      console.warn(`[API] 请求频率过高 (429): ${endpoint}`);
      throw new Error('请求频率过高，请稍后再试');
    }

    // 🔧 修复：克隆 response 以防 body 被重复读取
    const responseClone = response.clone();

    // 尝试解析 JSON，如果失败则使用纯文本
    let data: any;
    const contentType = response.headers.get('content-type');

    if (contentType && contentType.includes('application/json')) {
      try {
        data = await response.json();
      } catch (jsonError) {
        // JSON 解析失败，使用克隆的 response 读取文本
        const text = await responseClone.text();
        throw new Error(`无法解析响应: ${text.substring(0, 100)}`);
      }
    } else {
      // 非 JSON 响应，使用克隆的 response 读取文本
      const text = await responseClone.text();
      throw new Error(`服务器返回非 JSON 响应 (${response.status}): ${text.substring(0, 100)}`);
    }

    if (!response.ok) {
      // 检查是否是 Token 过期或无效 (403 Forbidden)
      if (response.status === 403 && data.error &&
          (data.error.includes('token') || data.error.includes('Token'))) {
        console.warn('[Auth] Token 已过期或无效，清除凭证并跳转登录');
        clearToken();
        // 延迟跳转，给用户看到提示信息的时间
        setTimeout(() => {
          window.location.reload();
        }, 1000);
        throw new Error('登录已过期，请重新登录');
      }

      // 检查是否是无效用户ID错误
      if (data.code === 'INVALID_USER_ID') {
        clearToken();
        window.location.reload();
        throw new Error('Session expired. Please log in again.');
      }

      throw new Error(data.error || `Request failed with status ${response.status}`);
    }

    return data;
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }
    throw new Error('Network request failed');
  }
}
