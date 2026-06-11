/**
 * 诊断路由
 * 用于系统诊断和问题排查
 */

import express from 'express';
import { DiagnosticController } from '../controllers/DiagnosticController';

const router = express.Router();

/**
 * GET /api/diagnose/health
 * 健康检查
 */
router.get('/health', DiagnosticController.healthCheck);

/**
 * GET /api/diagnose/scene-numbering
 * 场景编号一致性诊断
 * Query参数:
 *   - projectId: 项目ID
 *   - episode: 剧集名称
 */
router.get('/scene-numbering', DiagnosticController.diagnoseSceneNumbering);

export default router;
