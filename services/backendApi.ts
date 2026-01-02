/**
 * 后端 API 配置和通用请求方法
 */

// 后端 API 基础地址（生产环境使用空字符串，使用相对路径）
export const BACKEND_API_BASE_URL = '';

// 开发模式：设置为 true 时跳过后端API调用，使用 mock 数据
export const DEV_MODE_SKIP_BACKEND = false;

// Token 存储键
const TOKEN_KEY = 'dazzling_star_token';
const USER_KEY = 'dazzling_star_user';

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
    const response = await fetch(url, config);
    const data = await response.json();

    if (!response.ok) {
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
