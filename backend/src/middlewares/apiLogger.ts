import { Request, Response, NextFunction } from 'express';
import pool from '../database/pool';
import { AuthRequest } from './auth';

/**
 * 从请求路径提取 AI 引擎名称
 * 规则：
 *   /api/proxy/{engine}/... → engine
 *   /api/proxy/runninghub/... → runninghub
 *   其他 → null
 */
function extractEngineFromPath(path: string): string | null {
  const match = path.match(/^\/api\/proxy\/(kegeai|volcano|minimax|pollo|runninghub|inspiration)\//i);
  if (!match) return null;
  const engine = match[1].toLowerCase();
  if (engine === 'inspiration') return 'kegeai'; // 灵感对话走 KegeAI
  return engine;
}

/**
 * API 请求日志记录中间件
 * 记录所有API请求到数据库的 api_logs 表
 * 
 * 扩展：通过在 req 上挂载 _apiLog 属性来传递额外信息
 * req._apiLog = { creditsCharged?: number, requestBody?: any, engine?: string }
 */
export const apiLogger = async (req: Request, res: Response, next: NextFunction) => {
  const startTime = Date.now();
  const engine = (req as any)._apiLog?.engine || extractEngineFromPath(req.path);

  // 保存原始的 res.json 方法
  const originalJson = res.json.bind(res);

  // 重写 res.json 方法以捕获响应状态
  res.json = function (body: any) {
    const responseTime = Date.now() - startTime;
    const statusCode = res.statusCode;

    // 异步记录日志到数据库（不阻塞响应）
    recordApiLog(req, statusCode, responseTime, engine).catch((error) => {
      console.error('[API Logger] Failed to log request:', error);
    });

    // 调用原始的 json 方法返回响应
    return originalJson(body);
  };

  next();
};

/**
 * 记录API日志到数据库
 */
async function recordApiLog(req: Request, statusCode: number, responseTime: number, engine: string | null) {
  try {
    // 获取用户ID（如果已认证）
    const authReq = req as AuthRequest;
    const userId = authReq.user?.userId || null;

    // 获取客户端IP地址
    const ipAddress = req.ip || req.socket.remoteAddress || null;

    // 获取额外信息（从 req 上挂载）
    const creditsCharged = (req as any)._apiLog?.creditsCharged || 0;
    const requestBody = (req as any)._apiLog?.requestBody;

    // 记录到数据库
    await pool.query(
      `INSERT INTO api_logs (user_id, endpoint, method, engine, status_code, response_time_ms, ip_address, credits_charged, request_body, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())`,
      [userId, req.path, req.method, engine, statusCode, responseTime, ipAddress, creditsCharged, requestBody]
    );
  } catch (error) {
    // 记录失败不应影响正常请求流程
    console.error('[API Logger] Database insert failed:', error);
  }
}
