import express from 'express';
import { ApiMonitorController } from '../controllers/ApiMonitorController';

const router = express.Router();

/**
 * GET /api/monitor/stats
 * API 监控统计数据（按引擎分组）
 */
router.get('/stats', ApiMonitorController.getStats);

/**
 * GET /api/monitor/logs
 * 查询 API 调用日志（支持分页、过滤）
 * Query: engine, status, page, limit, startDate, endDate
 */
router.get('/logs', ApiMonitorController.getLogs);

/**
 * GET /api/monitor/trends
 * 获取趋势数据（按时间序列）
 * Query: days, interval
 */
router.get('/trends', ApiMonitorController.getTrends);

export default router;
