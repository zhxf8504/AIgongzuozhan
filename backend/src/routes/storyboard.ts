/**
 * Storyboard API Routes
 * Seedance 2.0 四阶段分镜生成系统的 API 路由（v3.11.0：阶段顺序重排）
 *
 * 阶段顺序（v3.11.0）：
 *   阶段一：导演分析
 *   阶段二：服化道设计
 *   阶段三：分镜编写（依赖 1+2）
 *   阶段四：故事分镜（依赖 3，按节拍每节拍一张）
 */

import { Router } from 'express';
import { StoryboardController } from '../controllers/StoryboardController';
import { authenticateToken } from '../middlewares/auth';

const router = Router();

// 所有路由都需要认证
router.use(authenticateToken);

// ===========================================
// 项目管理
// ===========================================
router.post('/projects', StoryboardController.createProject);
router.get('/projects', StoryboardController.listProjects);
router.get('/projects/:id', StoryboardController.getProject);
router.put('/projects/:id', StoryboardController.updateProject);
router.delete('/projects/:id', StoryboardController.deleteProject);
router.delete('/projects/:id/generated-data', StoryboardController.clearProjectData);

// ===========================================
// 阶段一：导演分析
// ===========================================
router.post('/projects/:id/director-analysis', StoryboardController.generateDirectorAnalysis);
router.get('/projects/:id/director-analysis/:episode', StoryboardController.getDirectorAnalysis);
router.put('/projects/:id/director-analysis/:analysisId', StoryboardController.updateDirectorAnalysis);

// ===========================================
// 阶段二：服化道设计
// ===========================================
router.post('/projects/:id/art-design', StoryboardController.generateArtDesign);
router.get('/projects/:id/characters', StoryboardController.listCharacters);
router.get('/projects/:id/scenes', StoryboardController.listScenes);
router.put('/projects/:id/characters/:charId', StoryboardController.updateCharacter);
router.put('/projects/:id/scenes/:sceneId', StoryboardController.updateScene);

// ===========================================
// 阶段三：分镜编写（v3.11.0：从原阶段四提前到阶段三）
// ===========================================
router.post('/projects/:id/seedance-prompts', StoryboardController.generateSeedancePrompts);
router.get('/projects/:id/seedance-prompts/:episode', StoryboardController.getSeedancePrompts);
router.put('/projects/:id/seedance-prompts/:promptId', StoryboardController.updateSeedancePrompts);

// ===========================================
// 阶段四：故事分镜（v3.11.0：按节拍每节拍一张，依赖阶段三）
// ===========================================
router.post('/projects/:id/storyboard-grid', StoryboardController.generateStoryboardGrid);
router.get('/projects/:id/storyboard-grid/:episode', StoryboardController.getStoryboardGrid);

// ===========================================
// 审核
// ===========================================
router.post('/projects/:id/review', StoryboardController.runReview);
router.get('/projects/:id/review-logs', StoryboardController.getReviewLogs);

// ===========================================
// 文件导出
// ===========================================
router.get('/projects/:id/export/:episode', StoryboardController.exportEpisode);

export default router;
