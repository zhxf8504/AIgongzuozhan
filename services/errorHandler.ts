/**
 * 统一错误处理模块
 * 提供三层错误处理：网络错误、HTTP状态码错误、业务错误码错误
 * 同时提供日志脱敏功能，避免敏感信息泄露
 */

import { EngineName } from './apiConfig';

/**
 * API 错误类
 */
export class APIError extends Error {
  constructor(
    public engine: EngineName,
    public statusCode: number,
    public errorMessage: string,
    public rawResponse?: any
  ) {
    super(`[${engine}] API Error (${statusCode}): ${errorMessage}`);
    this.name = 'APIError';
  }
}

/**
 * 敏感信息脱敏
 * 移除日志中的 API Key、Token 等敏感信息
 *
 * @param text - 原始文本
 * @returns 脱敏后的文本
 */
export function redactSecrets(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }

  return text
    // 脱敏 KegeAI API Key (sk-开头)
    .replace(/sk-[a-zA-Z0-9]{20,}/g, 'sk-***REDACTED***')
    // 脱敏 Bearer Token
    .replace(/Bearer\s+[a-zA-Z0-9\-_.]+/gi, 'Bearer ***REDACTED***')
    // 脱敏 x-api-key
    .replace(/x-api-key:\s*[a-zA-Z0-9\-_]+/gi, 'x-api-key: ***REDACTED***')
    // 脱敏 Pollo API Key (pollo_开头)
    .replace(/pollo_[a-zA-Z0-9]+/g, 'pollo_***REDACTED***')
    // 脱敏 JWT Token (长度超过50的点分字符串)
    .replace(/eyJ[a-zA-Z0-9\-_]{50,}\.[a-zA-Z0-9\-_]+\.[a-zA-Z0-9\-_]+/g, '***JWT_REDACTED***')
    // 脱敏通用 UUID 格式的 API Key
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '***UUID_REDACTED***');
}

/**
 * 处理 API 响应错误
 * 三层错误处理：
 * 1. HTTP 状态码检查
 * 2. 业务错误码解析
 * 3. 友好的错误消息构建
 *
 * @param response - Fetch Response 对象
 * @param engine - 引擎名称
 * @throws APIError
 */
export async function handleAPIError(response: Response, engine: EngineName): Promise<never> {
  const statusCode = response.status;

  // 尝试解析错误响应体
  let errorBody: any;
  let errorMessage = '未知错误';

  try {
    const contentType = response.headers.get('content-type');

    if (contentType?.includes('application/json')) {
      errorBody = await response.json();
    } else {
      errorBody = await response.text();
    }
  } catch (e) {
    errorBody = '无法解析错误响应';
  }

  // 根据不同服务商解析错误消息
  errorMessage = parseErrorMessage(engine, statusCode, errorBody);

  // 脱敏后记录错误日志
  const redactedError = redactSecrets(JSON.stringify(errorBody));
  console.error(`[${engine}] API Error (${statusCode}):`, redactedError);

  // 抛出统一的 API 错误
  throw new APIError(engine, statusCode, errorMessage, errorBody);
}

/**
 * 根据服务商和错误响应解析错误消息
 */
function parseErrorMessage(engine: EngineName, statusCode: number, errorBody: any): string {
  // 通用 HTTP 状态码处理
  if (statusCode === 401) {
    return 'API Key 无效或已过期';
  }
  if (statusCode === 403) {
    return '权限不足，无法访问此资源';
  }
  if (statusCode === 429) {
    return '请求过于频繁，已触发限流';
  }
  if (statusCode >= 500) {
    return `${engine} 服务器内部错误`;
  }

  // 根据不同服务商解析业务错误
  switch (engine) {
    case 'kegeai':
      return parseKegeAIError(errorBody);

    case 'volcano':
      return parseVolcanoError(errorBody);

    case 'minimax':
      return parseMinimaxError(errorBody);

    case 'pollo':
      return parsePolloError(errorBody);

    default:
      return typeof errorBody === 'string' ? errorBody : JSON.stringify(errorBody);
  }
}

/**
 * 解析 KegeAI 错误
 */
function parseKegeAIError(errorBody: any): string {
  if (typeof errorBody === 'string') {
    return errorBody;
  }

  // KegeAI 使用 Gemini 格式
  if (errorBody.error) {
    return errorBody.error.message || errorBody.error.code || '请求失败';
  }

  return JSON.stringify(errorBody);
}

/**
 * 解析 Volcano (火山引擎) 错误
 */
function parseVolcanoError(errorBody: any): string {
  if (typeof errorBody === 'string') {
    return errorBody;
  }

  // Volcano 错误格式
  if (errorBody.error) {
    return errorBody.error.message || errorBody.error;
  }

  if (errorBody.message) {
    return errorBody.message;
  }

  return JSON.stringify(errorBody);
}

/**
 * 解析 MiniMax (海螺AI) 错误
 */
function parseMinimaxError(errorBody: any): string {
  if (typeof errorBody === 'string') {
    return errorBody;
  }

  // MiniMax 错误格式
  if (errorBody.base_resp) {
    return errorBody.base_resp.status_msg || '请求失败';
  }

  if (errorBody.error_message) {
    return errorBody.error_message;
  }

  return JSON.stringify(errorBody);
}

/**
 * 解析 Pollo 错误
 */
function parsePolloError(errorBody: any): string {
  if (typeof errorBody === 'string') {
    return errorBody;
  }

  // Pollo 错误格式
  if (errorBody.error) {
    return typeof errorBody.error === 'string' ? errorBody.error : errorBody.error.message;
  }

  if (errorBody.message) {
    return errorBody.message;
  }

  return JSON.stringify(errorBody);
}

/**
 * 安全地记录日志（自动脱敏）
 */
export function safeLog(message: string, ...args: any[]) {
  if (!import.meta.env.DEV) {
    return;
  }
  const redactedMessage = redactSecrets(message);
  const redactedArgs = args.map(arg =>
    typeof arg === 'string' ? redactSecrets(arg) : arg
  );
  console.log(redactedMessage, ...redactedArgs);
}

/**
 * 安全地记录错误日志（自动脱敏）
 */
export function safeError(message: string, ...args: any[]) {
  if (!import.meta.env.DEV) {
    return;
  }
  const redactedMessage = redactSecrets(message);
  const redactedArgs = args.map(arg =>
    typeof arg === 'string' ? redactSecrets(arg) : arg
  );
  console.error(redactedMessage, ...redactedArgs);
}
