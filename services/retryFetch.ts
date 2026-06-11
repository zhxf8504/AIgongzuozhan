/**
 * HTTP/2 错误重试封装
 * 用于处理 ERR_HTTP2_PROTOCOL_ERROR 导致的请求失败
 */

const MAX_RETRIES = 2;
const BASE_DELAY = 1000; // 基础延迟 1 秒

/**
 * 判断是否是可重试的网络错误
 */
function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    message.includes('err_http2_protocol_error') ||
    message.includes('failed to fetch') ||
    message.includes('networkerror') ||
    message.includes('connection reset') ||
    message.includes('aborted')
  );
}

/**
 * 计算重试延迟（指数退避）
 */
function getRetryDelay(retryCount: number): number {
  return BASE_DELAY * Math.pow(2, retryCount);
}

/**
 * 带重试的 fetch 封装
 * @param url 请求 URL
 * @param options fetch 选项
 * @param maxRetries 最大重试次数
 */
export async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries: number = MAX_RETRIES
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(url, options);
      return response;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));

      if (isRetryableError(lastError) && attempt < maxRetries) {
        const delay = getRetryDelay(attempt);
        console.warn(
          `[API 重试] ${url} - 第 ${attempt + 1} 次失败，${delay}ms 后重试 (剩余 ${maxRetries - attempt} 次)`,
          lastError.message
        );
        await new Promise(resolve => setTimeout(resolve, delay));
      } else {
        // 不可重试的错误或已达到最大重试次数
        break;
      }
    }
  }

  throw lastError || new Error('请求失败');
}

/**
 * 带重试的 JSON 请求封装
 */
export async function requestWithRetry<T = any>(
  url: string,
  options: RequestInit = {},
  maxRetries: number = MAX_RETRIES
): Promise<T> {
  const response = await fetchWithRetry(url, options, maxRetries);

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    return await response.json();
  }

  const text = await response.text();
  throw new Error(`非 JSON 响应: ${text.substring(0, 200)}`);
}
