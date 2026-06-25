import { Request, Response } from 'express';
import pool from '../database/pool';

export interface ApiMonitorStats {
  totalCalls: number;
  totalCost: number;
  avgResponseTime: number;
  successRate: number;
  byEngine: EngineStats[];
  recentLogs: ApiLogEntry[];
}

export interface EngineStats {
  engine: string;
  totalCalls: number;
  successCount: number;
  failCount: number;
  totalCost: number;
  avgResponseTime: number;
  successRate: number;
}

export interface ApiLogEntry {
  id: number;
  endpoint: string;
  method: string;
  engine: string | null;
  status_code: number;
  response_time_ms: number;
  credits_charged: number;
  created_at: string;
}

/**
 * GET /api/monitor/stats
 * API 监控统计数据（按引擎分组）
 */
export class ApiMonitorController {
  static async getStats(req: Request, res: Response) {
    try {
      const { days, engine } = req.query;

      // 构建时间过滤条件
      let whereClause = '';
      const params: any[] = [];
      let paramIndex = 1;

      if (days) {
        const daysNum = parseInt(days as string, 10);
        if (!isNaN(daysNum) && daysNum > 0) {
          whereClause += ` AND created_at >= NOW() - INTERVAL '${daysNum} DAY'`;
        }
      }

      if (engine) {
        whereClause += ` AND engine = $${paramIndex}`;
        params.push(engine as string);
        paramIndex++;
      }

      // 1. 总览统计
      const totalRow = await pool.query(
        `SELECT 
          COUNT(*) as total,
          COALESCE(SUM(credits_charged), 0) as total_cost,
          COALESCE(AVG(response_time_ms), 0) as avg_response_time,
          COALESCE(SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 0) as success_rate
         FROM api_logs
         WHERE engine IS NOT NULL AND engine != '' ${whereClause}`
      );

      const totalStats = totalRow.rows[0];

      // 2. 按引擎分组统计
      const byEngineResult = await pool.query(
        `SELECT 
          engine,
          COUNT(*) as total_calls,
          COALESCE(SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END), 0) as success_count,
          COALESCE(SUM(CASE WHEN status_code < 200 OR status_code >= 300 THEN 1 ELSE 0 END), 0) as fail_count,
          COALESCE(SUM(credits_charged), 0) as total_cost,
          COALESCE(AVG(response_time_ms), 0) as avg_response_time
         FROM api_logs
         WHERE engine IS NOT NULL AND engine != '' ${whereClause}
         GROUP BY engine
         ORDER BY total_calls DESC`
      );

      const byEngine: EngineStats[] = byEngineResult.rows.map((row: any) => ({
        engine: row.engine,
        totalCalls: parseInt(row.total_calls, 10),
        successCount: parseInt(row.success_count, 10),
        failCount: parseInt(row.fail_count, 10),
        totalCost: parseFloat(row.total_cost),
        avgResponseTime: parseFloat(row.avg_response_time),
        successRate: parseFloat(row.success_count) / parseInt(row.total_calls, 10) * 100 || 0
      }));

      // 3. 最近调用日志（最近 50 条）
      const recentResult = await pool.query(
        `SELECT id, endpoint, method, engine, status_code, response_time_ms, credits_charged, 
                TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS') as created_at
         FROM api_logs
         WHERE engine IS NOT NULL AND engine != '' ${whereClause}
         ORDER BY created_at DESC
         LIMIT 50`,
        params
      );

      const recentLogs: ApiLogEntry[] = recentResult.rows;

      res.json({
        success: true,
        data: {
          overview: {
            totalCalls: parseInt(totalStats.total, 10),
            totalCost: parseFloat(totalStats.total_cost),
            avgResponseTime: parseFloat(totalStats.avg_response_time),
            successRate: parseFloat(totalStats.success_rate)
          },
          byEngine,
          recentLogs
        }
      });
    } catch (error: any) {
      console.error('[ApiMonitor] Get stats error:', error.message);
      res.status(500).json({
        success: false,
        error: '查询 API 监控统计失败',
        message: error.message
      });
    }
  }

  /**
   * GET /api/monitor/logs
   * 查询 API 调用日志（支持分页）
   */
  static async getLogs(req: Request, res: Response) {
    try {
      const { engine, status, page = '1', limit = '20', startDate, endDate } = req.query;
      const pageNum = parseInt(page as string, 10) || 1;
      const limitNum = Math.min(parseInt(limit as string, 10) || 20, 100);
      const offset = (pageNum - 1) * limitNum;

      // 构建 WHERE 子句
      const conditions: string[] = ['engine IS NOT NULL AND engine != \'\''];
      const params: any[] = [];
      let paramIndex = 1;

      if (engine) {
        conditions.push(`engine = $${paramIndex}`);
        params.push(engine as string);
        paramIndex++;
      }

      if (status) {
        const statusCodes = (status as string).split(',').map(Number);
        if (statusCodes.every(c => !isNaN(c))) {
          const placeholders = statusCodes.map((_, i) => `$${paramIndex + i}`).join(',');
          conditions.push(`status_code IN (${placeholders})`);
          params.push(...statusCodes);
          paramIndex += statusCodes.length;
        }
      }

      if (startDate) {
        conditions.push(`created_at >= $${paramIndex}`);
        params.push(startDate as string);
        paramIndex++;
      }

      if (endDate) {
        conditions.push(`created_at <= $${paramIndex}`);
        params.push(endDate as string);
        paramIndex++;
      }

      const whereClause = `WHERE ${conditions.join(' AND ')}`;

      // 获取总数
      const countResult = await pool.query(
        `SELECT COUNT(*) as total FROM api_logs ${whereClause}`,
        params
      );
      const total = parseInt(countResult.rows[0].total, 10);

      // 获取数据
      const dataResult = await pool.query(
        `SELECT id, endpoint, method, engine, status_code, response_time_ms, 
                credits_charged, ip_address,
                TO_CHAR(created_at, 'YYYY-MM-DD HH24:MI:SS') as created_at
         FROM api_logs
         ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        [...params, limitNum, offset]
      );

      res.json({
        success: true,
        data: {
          total,
          page: pageNum,
          limit: limitNum,
          items: dataResult.rows
        }
      });
    } catch (error: any) {
      console.error('[ApiMonitor] Get logs error:', error.message);
      res.status(500).json({
        success: false,
        error: '查询 API 日志失败',
        message: error.message
      });
    }
  }

  /**
   * GET /api/monitor/trends
   * 获取趋势数据（按时间序列）
   */
  static async getTrends(req: Request, res: Response) {
    try {
      const { days = '7', interval = 'hour' } = req.query;
      const daysNum = parseInt(days as string, 10) || 7;

      // 根据间隔选择分组方式
      let dateFormat: string;
      if (interval === 'day') {
        dateFormat = 'YYYY-MM-DD';
      } else if (interval === 'hour') {
        dateFormat = 'YYYY-MM-DD HH24';
      } else {
        dateFormat = 'YYYY-MM-DD';
      }

      const result = await pool.query(
        `SELECT 
          TO_CHAR(created_at, $1) as time_bucket,
          engine,
          COUNT(*) as total_calls,
          COALESCE(SUM(credits_charged), 0) as total_cost,
          COALESCE(AVG(response_time_ms), 0) as avg_response_time,
          COALESCE(SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(*), 0), 0) as success_rate
         FROM api_logs
         WHERE engine IS NOT NULL AND engine != ''
           AND created_at >= NOW() - INTERVAL '${daysNum} DAY'
         GROUP BY TO_CHAR(created_at, $1), engine
         ORDER BY time_bucket ASC`
      , [dateFormat]);

      res.json({
        success: true,
        data: result.rows
      });
    } catch (error: any) {
      console.error('[ApiMonitor] Get trends error:', error.message);
      res.status(500).json({
        success: false,
        error: '查询趋势数据失败',
        message: error.message
      });
    }
  }
}
