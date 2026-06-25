/**
 * StoryboardController
 * Seedance 2.0 分镜生成系统主控制器
 */

import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { StoryboardProjectModel } from '../models/StoryboardProjectModel';
import { DirectorAnalysisModel } from '../models/DirectorAnalysisModel';
import { CharacterPromptModel, ScenePromptModel } from '../models/AssetPromptModels';
import { SeedancePromptModel } from '../models/SeedancePromptModel';
import { StoryboardGridModel } from '../models/StoryboardGridModel';
import { DirectorAnalysisService } from '../services/DirectorAnalysisService';
import { ArtDesignService } from '../services/ArtDesignService';
import { SeedancePromptService } from '../services/SeedancePromptService';
import { StoryboardGridService } from '../services/StoryboardGridService';
import pool from '../database/pool';
import { ReviewService } from '../services/ReviewService';
import { PointsModel } from '../models/PointsModel';
import { PricingService } from '../services/PricingService';
import { randomUUID } from 'crypto';

// 各功能点数消耗参考值（已由 PricingService 动态查询替代，仅保留作文档参考）
// const POINTS_COST = {
//   DIRECTOR_ANALYSIS: 20,    // 导演分析
//   ART_DESIGN: 20,           // 服化道设计
//   STORYBOARD_WRITING: 20,   // 分镜编写
//   STORYBOARD_GRID: 100,     // 故事分镜
// };

export class StoryboardController {
  // ===========================================
  // v4.5 统一退点：任务行 + 扣点同事务辅助方法
  // ===========================================
  //
  // 五审-5 红线：StoryboardController 只就地替换「扣点 / 退点」片段，
  //   force=true / project.name / visual_style / directorAnalysis / 审核 / 进度更新
  //   等主业务逻辑一行不动。
  //
  // 设计：每个阶段在调用 AI 服务前，用本方法在【同一事务】内：
  //   1) 建 generation_tasks(status='running') 任务行，related_id = UUID 幂等键；
  //   2) 扣点（consumePoints 复用同事务）；
  //   3) 把消费流水 ID 写回任务行 consume_record_id（绑定退款金额来源）。
  // 任意一步失败整体回滚（余额不足不会留下脏任务行）。
  // AI 成功 -> markTaskSucceeded；AI 失败 -> markTaskFailed，
  //   退点由 SyncRefundChecker 读 failed + consume_record_id NOT NULL 异步执行
  //   （不再在 catch 内直接 refundPoints，避免与统一服务竞争 / 旧签名不兼容）。

  /**
   * 建任务行 + 扣点 + 绑定消费流水（同事务）。
   * @returns { taskRowId, relatedId, consumeRecordId }
   * @throws err.code='INSUFFICIENT_BALANCE'（余额不足，调用方返回 402）
   */
  private static async chargeWithTask(params: {
    userId: number;
    type: string;          // 'director_analysis' / 'art_design' / 'seedance_prompts' / 'storyboard_grid'
    points: number;
    description: string;
  }): Promise<{ taskRowId: number; relatedId: string; consumeRecordId: number }> {
    const { userId, type, points, description } = params;
    const relatedId = `storyboard:${type}:${userId}:${randomUUID()}`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1) 建任务行（running）
      const taskRes = await client.query(
        `INSERT INTO generation_tasks
           (user_id, type, status, points_cost, related_id, prompt, created_at, updated_at)
         VALUES ($1, $2, 'running', $3, $4, $5, NOW(), NOW())
         RETURNING id`,
        [userId, type, points, relatedId, description]
      );
      const taskRowId = taskRes.rows[0].id;

      // 2) 扣点（复用同事务；余额不足抛 INSUFFICIENT_BALANCE，整体回滚）
      const consumeRecord = await PointsModel.consumePoints(
        userId,
        points,
        description,
        relatedId,   // 消费流水 related_id 与任务行一致（统一服务校验依据）
        client
      );

      // 3) 回写 consume_record_id（退款金额来源）
      await client.query(
        `UPDATE generation_tasks SET consume_record_id = $1, updated_at = NOW() WHERE id = $2`,
        [consumeRecord.id, taskRowId]
      );

      await client.query('COMMIT');
      return { taskRowId, relatedId, consumeRecordId: consumeRecord.id };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** AI 成功后标记任务完成 */
  private static async markTaskSucceeded(taskRowId: number): Promise<void> {
    try {
      await pool.query(
        `UPDATE generation_tasks
           SET status = 'completed', completed_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [taskRowId]
      );
    } catch (e) {
      console.error('[markTaskSucceeded] 更新任务状态失败:', e);
    }
  }

  /** AI 失败后标记任务 failed（退点交 SyncRefundChecker 异步处理） */
  private static async markTaskFailed(taskRowId: number, errorMessage: string): Promise<void> {
    try {
      await pool.query(
        `UPDATE generation_tasks
           SET status = 'failed', error_message = $2, updated_at = NOW()
         WHERE id = $1 AND status = 'running'`,
        [taskRowId, errorMessage.slice(0, 500)]
      );
    } catch (e) {
      console.error('[markTaskFailed] 更新任务状态失败:', e);
    }
  }

  // ===========================================
  // 项目管理
  // ===========================================

  /**
   * 创建分镜项目
   * POST /api/storyboard/projects
   */
  static async createProject(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { name, description, visual_style, target_medium, script_files } = req.body;

      // 验证必需字段
      if (!name || !visual_style || !target_medium || !script_files) {
        return res.status(400).json({
          error: 'Missing required fields',
          required: ['name', 'visual_style', 'target_medium', 'script_files']
        });
      }

      if (!Array.isArray(script_files) || script_files.length === 0) {
        return res.status(400).json({ error: 'script_files must be a non-empty array' });
      }

      // 创建项目
      const project = await StoryboardProjectModel.create({
        user_id: userId,
        name,
        description,
        visual_style,
        target_medium,
        script_files
      });

      return res.status(201).json({
        message: 'Project created successfully',
        project
      });
    } catch (error) {
      console.error('Create project error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取用户的项目列表
   * GET /api/storyboard/projects
   */
  static async listProjects(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const projects = await StoryboardProjectModel.listByUser(userId, limit, offset);
      const total = await StoryboardProjectModel.countByUser(userId);

      return res.json({
        projects,
        pagination: {
          total,
          limit,
          offset,
          has_more: offset + projects.length < total
        }
      });
    } catch (error) {
      console.error('List projects error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取项目详情
   * GET /api/storyboard/projects/:id
   */
  static async getProject(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const project = await StoryboardProjectModel.findById(projectId, userId);

      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      return res.json({ project });
    } catch (error) {
      console.error('Get project error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新项目
   * PUT /api/storyboard/projects/:id
   */
  static async updateProject(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const updates = req.body;

      const project = await StoryboardProjectModel.update(projectId, userId, updates);

      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      return res.json({
        message: 'Project updated successfully',
        project
      });
    } catch (error) {
      console.error('Update project error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 删除项目
   * DELETE /api/storyboard/projects/:id
   */
  static async deleteProject(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const success = await StoryboardProjectModel.delete(projectId, userId);

      if (!success) {
        return res.status(404).json({ error: 'Project not found' });
      }

      return res.json({ message: 'Project deleted successfully' });
    } catch (error) {
      console.error('Delete project error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ===========================================
  // 阶段一：导演分析
  // ===========================================

  /**
   * 生成导演分析
   * POST /api/storyboard/projects/:id/director-analysis
   * 支持 force=true 参数强制重新生成
   */
  static async generateDirectorAnalysis(req: AuthRequest, res: Response) {
    let dirTaskRowId: number | undefined; // v4.5：失败时标记任务 failed，退点交 SyncRefundChecker
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.body;
      const force = req.query.force === 'true' || req.body.force === true;

      if (!episode) {
        return res.status(400).json({ error: 'Episode is required' });
      }

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 🔍 历史记录检测：如果不是强制重新生成，检查是否已存在
      if (!force) {
        const existingAnalysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);

        if (existingAnalysis) {
          console.log('[导演分析] 检测到历史记录，直接返回:', existingAnalysis.id);

          // 构造审核结果
          const reviewResult = {
            business_review: {
              result: existingAnalysis.business_review_status,
              feedback: existingAnalysis.business_review_feedback || '',
              suggestions: []
            },
            compliance_review: {
              result: existingAnalysis.compliance_review_status,
              feedback: existingAnalysis.compliance_review_feedback || '',
              suggestions: []
            },
            all_passed:
              existingAnalysis.business_review_status === 'pass' &&
              existingAnalysis.compliance_review_status === 'pass',
            combined_feedback:
              [existingAnalysis.business_review_feedback, existingAnalysis.compliance_review_feedback]
                .filter(Boolean)
                .join('\n') || '历史记录'
          };

          // 生成 Markdown 格式文本
          const markdownText = DirectorAnalysisService.formatToMarkdown(
            existingAnalysis,
            episode,
            project.name
          );

          return res.json({
            message: 'Director analysis loaded from history',
            analysis: existingAnalysis,
            review: reviewResult,
            markdown: markdownText,
            from_history: true  // 标记为历史记录
          });
        }
      }

      // 获取对应集数的剧本
      console.log('[DEBUG] project.script_files_json type:', typeof project.script_files_json);
      console.log('[DEBUG] project.script_files_json:', JSON.stringify(project.script_files_json, null, 2));

      const scriptFile = project.script_files_json?.find(f => f.episode === episode);
      console.log('[DEBUG] Found scriptFile:', scriptFile ? 'YES' : 'NO');
      console.log('[DEBUG] scriptFile.content length:', scriptFile?.content?.length);
      console.log('[DEBUG] scriptFile.content preview:', scriptFile?.content?.substring(0, 200));

      if (!scriptFile || !scriptFile.content) {
        return res.status(400).json({ error: `Script not found for episode ${episode}` });
      }

      // 扣除点数（动态价格）—— v4.5：建任务行 + 扣点 + 绑定消费流水（同事务）
      const directorAnalysisPoints = await PricingService.getPrice('director_analysis', req.user?.agentId);
      try {
        const charge = await StoryboardController.chargeWithTask({
          userId,
          type: 'director_analysis',
          points: directorAnalysisPoints,
          description: `导演分析 - ${project.name} 第${episode}集`,
        });
        dirTaskRowId = charge.taskRowId;
      } catch (pointsError: any) {
        if (pointsError.code === 'INSUFFICIENT_BALANCE' || pointsError.message === 'Insufficient points balance') {
          return res.status(402).json({ error: '点数不足，请充值后再试' });
        }
        throw pointsError;
      }

      // 调用导演分析服务
      const analysis = await DirectorAnalysisService.generateAnalysis(
        projectId,
        episode,
        scriptFile.content,
        project.visual_style,
        project.target_medium
      );

      // 运行两步审核
      const reviewResult = await ReviewService.runTwoStepReview(
        projectId,
        'director_analysis',
        analysis.id,
        episode
      );

      // 生成 Markdown 格式文本
      const markdownText = DirectorAnalysisService.formatToMarkdown(
        analysis,
        episode,
        project.name
      );

      // 更新项目进度
      await StoryboardProjectModel.updateProgress(
        projectId,
        userId,
        'director_analysis',
        episode
      );

      // v4.5：AI 成功，标记任务完成
      if (dirTaskRowId) await StoryboardController.markTaskSucceeded(dirTaskRowId);

      return res.json({
        message: 'Director analysis generated successfully',
        analysis,
        review: reviewResult,
        markdown: markdownText,
        from_history: false  // 标记为新生成
      });
    } catch (error) {
      console.error('Generate director analysis error:', error);
      // v4.5：标记任务 failed，退点交 SyncRefundChecker 异步执行（绑定 consume_record_id）
      if (dirTaskRowId) {
        await StoryboardController.markTaskFailed(dirTaskRowId, error instanceof Error ? error.message : '导演分析生成失败');
      }
      return res.status(500).json({ error: '导演分析生成失败，点数将自动返还' });
    }
  }

  /**
   * 获取导演分析
   * GET /api/storyboard/projects/:id/director-analysis/:episode
   */
  static async getDirectorAnalysis(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.params;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const analysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);

      if (!analysis) {
        return res.json({ analysis: null, markdown: '' });
      }

      // 生成 Markdown 格式文本
      const markdownText = DirectorAnalysisService.formatToMarkdown(
        analysis,
        episode,
        project.name
      );

      return res.json({
        analysis,
        markdown: markdownText
      });
    } catch (error) {
      console.error('Get director analysis error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新导演分析
   * PUT /api/storyboard/projects/:id/director-analysis/:analysisId
   */
  static async updateDirectorAnalysis(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const analysisId = parseInt(req.params.analysisId);
      const updates = req.body;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 更新分析内容
      const analysis = await DirectorAnalysisModel.update(analysisId, {
        scriptBreakdown: updates.script_breakdown,
        directorNotes: updates.director_notes,
        characters: updates.characters,
        scenes: updates.scenes
      });

      if (!analysis) {
        return res.status(404).json({ error: 'Analysis not found' });
      }

      // 重新审核
      const reviewResult = await ReviewService.runTwoStepReview(
        projectId,
        'director_analysis',
        analysisId,
        analysis.episode
      );

      return res.json({
        message: 'Director analysis updated successfully',
        analysis,
        review: reviewResult
      });
    } catch (error) {
      console.error('Update director analysis error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ===========================================
  // 阶段二：服化道设计
  // ===========================================

  /**
   * 生成服化道设计
   * POST /api/storyboard/projects/:id/art-design
   * 支持 force=true 参数强制重新生成
   */
  static async generateArtDesign(req: AuthRequest, res: Response) {
    let artTaskRowId: number | undefined; // v4.5：失败标记任务 failed，退点交 SyncRefundChecker
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.body;
      const force = req.query.force === 'true' || req.body.force === true;

      if (!episode) {
        return res.status(400).json({ error: 'Episode is required' });
      }

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 获取导演分析
      const analysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);
      if (!analysis) {
        return res.status(400).json({ error: 'Director analysis not found. Please complete stage 1 first.' });
      }

      // 检查导演分析是否通过审核
      const isPassed = await DirectorAnalysisModel.isBothReviewsPassed(analysis.id);
      if (!isPassed) {
        return res.status(400).json({ error: 'Director analysis has not passed review yet' });
      }

      // ⚠️ 验证：必须有场景清单才能生成服化道
      if (!analysis.scenes_json || analysis.scenes_json.length === 0) {
        return res.status(400).json({
          error: '导演分析中缺少场景清单，无法生成服化道提示词。请在导演分析中至少定义一个场景。',
          error_code: 'MISSING_SCENES'
        });
      }

      // 提取该集涉及的角色和场景ID列表
      const expectedCharacterIds = (analysis.characters_json || []).map((c: any) => c.character_id || c.id);
      const expectedSceneIds = (analysis.scenes_json || []).map((s: any) => s.scene_id || s.id);

      console.log('[服化道设计] 该集涉及的角色:', expectedCharacterIds);
      console.log('[服化道设计] 该集涉及的场景:', expectedSceneIds);

      // 🔍 历史记录检测：查询已存在的角色和场景提示词
      const existingCharacters = await CharacterPromptModel.listByProject(projectId);
      const existingScenes = await ScenePromptModel.listByProject(projectId);

      const existingCharacterIds = existingCharacters.map(c => c.character_id);
      const existingSceneIds = existingScenes.map(s => s.scene_id);

      console.log('[服化道设计] 已存在的角色:', existingCharacterIds);
      console.log('[服化道设计] 已存在的场景:', existingSceneIds);

      // 计算缺失的角色和场景
      const missingCharacterIds = expectedCharacterIds.filter(id => !existingCharacterIds.includes(id));
      const missingSceneIds = expectedSceneIds.filter(id => !existingSceneIds.includes(id));

      console.log('[服化道设计] 缺失的角色:', missingCharacterIds);
      console.log('[服化道设计] 缺失的场景:', missingSceneIds);

      let charactersToReturn = [];
      let scenesToReturn = [];
      let needsGeneration = force || missingCharacterIds.length > 0 || missingSceneIds.length > 0;

      // 如果不需要生成，直接返回历史记录
      if (!needsGeneration) {
        console.log('[服化道设计] 所有角色和场景都已存在，直接返回历史记录');

        // 筛选出该集涉及的角色和场景
        charactersToReturn = existingCharacters.filter(c => expectedCharacterIds.includes(c.character_id));
        scenesToReturn = existingScenes.filter(s => expectedSceneIds.includes(s.scene_id));

        // 🔧 修复：检查筛选后的数据是否为空
        if (charactersToReturn.length === 0 && scenesToReturn.length === 0) {
          console.warn('[服化道设计] 历史记录筛选后为空，可能数据异常，强制重新生成');
          needsGeneration = true;
        } else {
          // 构造审核结果
          let reviewResult: any = {
            business_review: { result: 'pass', feedback: '', suggestions: [] },
            compliance_review: { result: 'pass', feedback: '', suggestions: [] },
            all_passed: true,
            combined_feedback: '服化道设计（历史记录）'
          };

          // 如果有角色，获取第一个的审核状态
          if (charactersToReturn.length > 0) {
            const firstChar = charactersToReturn[0];
            reviewResult = {
              business_review: {
                result: firstChar.business_review_status,
                feedback: firstChar.business_review_feedback || '',
                suggestions: []
              },
              compliance_review: {
                result: firstChar.compliance_review_status,
                feedback: firstChar.compliance_review_feedback || '',
                suggestions: []
              },
              all_passed:
                firstChar.business_review_status === 'pass' &&
                firstChar.compliance_review_status === 'pass',
              combined_feedback: '服化道设计（历史记录）'
            };
          }

          return res.json({
            message: 'Art design loaded from history',
            characters: charactersToReturn,
            scenes: scenesToReturn,
            review: reviewResult,
            from_history: true
          });
        }
      }

      // 需要生成：调用服化道设计服务
      console.log('[服化道设计] 需要生成，调用服务...');

      // 扣除点数（动态价格）—— v4.5：建任务行 + 扣点 + 绑定消费流水（同事务）
      const artDesignPoints = await PricingService.getPrice('art_design', req.user?.agentId);
      try {
        const charge = await StoryboardController.chargeWithTask({
          userId,
          type: 'art_design',
          points: artDesignPoints,
          description: `服化道设计 - ${project.name} 第${episode}集`,
        });
        artTaskRowId = charge.taskRowId;
      } catch (pointsError: any) {
        if (pointsError.code === 'INSUFFICIENT_BALANCE' || pointsError.message === 'Insufficient points balance') {
          return res.status(402).json({ error: '点数不足，请充值后再试' });
        }
        throw pointsError;
      }

      // 强制重新生成时，先清除该项目的旧记录，避免历史垃圾数据混入导致 @图片N 编号错乱
      if (force) {
        await pool.query('DELETE FROM character_prompts WHERE project_id = $1', [projectId]);
        await pool.query('DELETE FROM scene_prompts WHERE project_id = $1', [projectId]);
        console.log(`[服化道设计] force=true，已清除项目 ${projectId} 的旧角色/场景记录`);
      }

      // 如果是强制重新生成，传入完整的角色和场景列表
      const charactersToGenerate = force ? analysis.characters_json : analysis.characters_json.filter((c: any) => missingCharacterIds.includes(c.character_id || c.id));
      const scenesToGenerate = force ? analysis.scenes_json : analysis.scenes_json.filter((s: any) => missingSceneIds.includes(s.scene_id || s.id));

      const result = await ArtDesignService.generateArtDesign(
        projectId,
        episode,
        charactersToGenerate,
        scenesToGenerate,
        project.visual_style
      );

      // 合并历史记录和新生成的结果
      if (!force) {
        const historyCharacters = existingCharacters.filter(c => expectedCharacterIds.includes(c.character_id));
        const historyScenes = existingScenes.filter(s => expectedSceneIds.includes(s.scene_id));
        charactersToReturn = [...historyCharacters, ...(result.characters || [])];
        scenesToReturn = [...historyScenes, ...(result.scenes || [])];
      } else {
        charactersToReturn = result.characters || [];
        scenesToReturn = result.scenes || [];
      }

      // 运行两步审核（为人物和场景提示词审核）
      let reviewResult: any = {
        business_review: { result: 'pass', feedback: '', suggestions: [] },
        compliance_review: { result: 'pass', feedback: '', suggestions: [] },
        all_passed: true,
        combined_feedback: '服化道设计质量良好，审核通过'
      };

      // 如果有新生成的角色提示词，审核第一个作为代表
      if (result.characters && result.characters.length > 0) {
        reviewResult = await ReviewService.runTwoStepReview(
          projectId,
          'character_prompt',
          result.characters[0].id,
          episode
        );
      }
      // 如果只有场景提示词，审核第一个作为代表
      else if (result.scenes && result.scenes.length > 0) {
        reviewResult = await ReviewService.runTwoStepReview(
          projectId,
          'scene_prompt',
          result.scenes[0].id,
          episode
        );
      }

      // 更新项目进度
      await StoryboardProjectModel.updateProgress(
        projectId,
        userId,
        'art_design',
        episode
      );

      // v4.5：AI 成功，标记任务完成
      if (artTaskRowId) await StoryboardController.markTaskSucceeded(artTaskRowId);

      return res.json({
        message: force ? 'Art design regenerated successfully' : 'Art design generated successfully',
        characters: charactersToReturn,
        scenes: scenesToReturn,
        review: reviewResult,
        from_history: !force && missingCharacterIds.length === 0 && missingSceneIds.length === 0
      });
    } catch (error) {
      console.error('Generate art design error:', error);
      // v4.5：标记任务 failed，退点交 SyncRefundChecker 异步执行（绑定 consume_record_id）
      if (artTaskRowId) {
        await StoryboardController.markTaskFailed(artTaskRowId, error instanceof Error ? error.message : '服化道设计生成失败');
      }
      return res.status(500).json({ error: '服化道设计生成失败，点数将自动返还' });
    }
  }

  /**
   * 获取人物列表
   * GET /api/storyboard/projects/:id/characters
   */
  static async listCharacters(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const characters = await CharacterPromptModel.listByProject(projectId);

      return res.json({ characters });
    } catch (error) {
      console.error('List characters error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取场景列表
   * GET /api/storyboard/projects/:id/scenes
   */
  static async listScenes(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const scenes = await ScenePromptModel.listByProject(projectId);

      return res.json({ scenes });
    } catch (error) {
      console.error('List scenes error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新人物提示词
   * PUT /api/storyboard/projects/:id/characters/:charId
   */
  static async updateCharacter(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const charId = parseInt(req.params.charId);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // TODO: 实现更新逻辑

      return res.json({ message: 'Character updated successfully' });
    } catch (error) {
      console.error('Update character error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新场景提示词
   * PUT /api/storyboard/projects/:id/scenes/:sceneId
   */
  static async updateScene(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const sceneId = parseInt(req.params.sceneId);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // TODO: 实现更新逻辑

      return res.json({ message: 'Scene updated successfully' });
    } catch (error) {
      console.error('Update scene error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ===========================================
  // 阶段三：分镜编写
  // ===========================================

  /**
   * 生成 Seedance 提示词
   * POST /api/storyboard/projects/:id/seedance-prompts
   * 支持 force=true 参数强制重新生成
   */
  static async generateSeedancePrompts(req: AuthRequest, res: Response) {
    let seedanceTaskRowId: number | undefined; // v4.5：失败标记任务 failed，退点交 SyncRefundChecker
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.body;
      const force = req.query.force === 'true' || req.body.force === true;

      if (!episode) {
        return res.status(400).json({ error: 'Episode is required' });
      }

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 获取导演分析
      const analysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);
      if (!analysis) {
        return res.status(400).json({ error: 'Director analysis not found' });
      }

      // 🔍 历史记录检测：如果不是强制重新生成，检查是否已存在
      if (!force) {
        const existingPrompts = await SeedancePromptModel.findByEpisode(projectId, episode);

        if (existingPrompts) {
          console.log('[分镜编写] 检测到历史记录，直接返回:', existingPrompts.id);

          // 构造审核结果
          const reviewResult = {
            business_review: {
              result: existingPrompts.business_review_status,
              feedback: existingPrompts.business_review_feedback || '',
              suggestions: []
            },
            compliance_review: {
              result: existingPrompts.compliance_review_status,
              feedback: existingPrompts.compliance_review_feedback || '',
              suggestions: []
            },
            all_passed:
              existingPrompts.business_review_status === 'pass' &&
              existingPrompts.compliance_review_status === 'pass',
            combined_feedback:
              [existingPrompts.business_review_feedback, existingPrompts.compliance_review_feedback]
                .filter(Boolean)
                .join('\n') || '历史记录'
          };

          return res.json({
            message: 'Seedance prompts loaded from history',
            prompts: existingPrompts.prompts_json,
            asset_mapping: existingPrompts.asset_mapping_json,
            review: reviewResult,
            from_history: true  // 标记为历史记录
          });
        }
      }

      // 获取人物和场景提示词
      const characters = await CharacterPromptModel.listByProject(projectId);
      const scenes = await ScenePromptModel.listByProject(projectId);

      // 扣除点数（动态价格）—— v4.5：建任务行 + 扣点 + 绑定消费流水（同事务）
      const seedancePromptsPoints = await PricingService.getPrice('seedance_prompts', req.user?.agentId);
      try {
        const charge = await StoryboardController.chargeWithTask({
          userId,
          type: 'seedance_prompts',
          points: seedancePromptsPoints,
          description: `分镜编写 - ${project.name} 第${episode}集`,
        });
        seedanceTaskRowId = charge.taskRowId;
      } catch (pointsError: any) {
        if (pointsError.code === 'INSUFFICIENT_BALANCE' || pointsError.message === 'Insufficient points balance') {
          return res.status(402).json({ error: '点数不足，请充值后再试' });
        }
        throw pointsError;
      }

      // v3.7.2：调用 Seedance 提示词生成服务，传递 scriptBreakdown 以提取对白
      const result = await SeedancePromptService.generatePrompts(
        projectId,
        episode,
        analysis.director_notes_json,
        characters,
        scenes,
        analysis.script_breakdown_json  // v3.7.2新增：传递节拍拆解数据（包含scriptSegment）
      );

      // 运行两步审核（审核第一条提示词作为代表）
      let reviewResult: any = {
        business_review: { result: 'pass', feedback: '', suggestions: [] },
        compliance_review: { result: 'pass', feedback: '', suggestions: [] },
        all_passed: true,
        combined_feedback: 'Seedance 提示词质量良好，审核通过'
      };

      if (result.prompts && result.prompts.length > 0) {
        // 获取刚生成的第一条提示词的 ID
        const firstPrompt = await SeedancePromptModel.findByEpisode(projectId, episode);
        if (firstPrompt && firstPrompt.prompts_json && firstPrompt.prompts_json.length > 0) {
          reviewResult = await ReviewService.runTwoStepReview(
            projectId,
            'seedance_prompt',
            firstPrompt.id,
            episode
          );
        }
      }

      // 更新项目进度
      await StoryboardProjectModel.updateProgress(
        projectId,
        userId,
        'storyboard_writing',
        episode
      );

      // v4.5：AI 成功，标记任务完成
      if (seedanceTaskRowId) await StoryboardController.markTaskSucceeded(seedanceTaskRowId);

      return res.json({
        message: 'Seedance prompts generated successfully',
        prompts: result.prompts,
        asset_mapping: result.assetMapping,
        review: reviewResult,
        from_history: false  // 标记为新生成
      });
    } catch (error) {
      console.error('Generate Seedance prompts error:', error);
      // v4.5：标记任务 failed，退点交 SyncRefundChecker 异步执行（绑定 consume_record_id）
      if (seedanceTaskRowId) {
        await StoryboardController.markTaskFailed(seedanceTaskRowId, error instanceof Error ? error.message : '分镜编写生成失败');
      }
      return res.status(500).json({ error: '分镜编写生成失败，点数将自动返还' });
    }
  }

  /**
   * 获取 Seedance 提示词
   * GET /api/storyboard/projects/:id/seedance-prompts/:episode
   */
  static async getSeedancePrompts(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.params;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const record = await SeedancePromptModel.findByEpisode(projectId, episode);

      if (!record) {
        return res.json(null);
      }

      return res.json(record);
    } catch (error) {
      console.error('Get Seedance prompts error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新 Seedance 提示词
   * PUT /api/storyboard/projects/:id/seedance-prompts/:promptId
   */
  static async updateSeedancePrompts(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const promptId = parseInt(req.params.promptId);
      const { prompts, asset_mapping } = req.body;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 更新提示词
      const record = await SeedancePromptModel.update(promptId, prompts, asset_mapping);

      if (!record) {
        return res.status(404).json({ error: 'Seedance prompts not found' });
      }

      // 重新审核
      const reviewResult = await ReviewService.runTwoStepReview(
        projectId,
        'seedance_prompt',
        promptId,
        record.episode
      );

      return res.json({
        message: 'Seedance prompts updated successfully',
        record,
        review: reviewResult
      });
    } catch (error) {
      console.error('Update Seedance prompts error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  // ===========================================
  // 审核相关
  // ===========================================

  /**
   * 运行审核
   * POST /api/storyboard/projects/:id/review
   */
  static async runReview(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { target_type, target_id, episode } = req.body;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const reviewResult = await ReviewService.runTwoStepReview(
        projectId,
        target_type,
        target_id,
        episode
      );

      return res.json({ review: reviewResult });
    } catch (error) {
      console.error('Run review error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取审核日志
   * GET /api/storyboard/projects/:id/review-logs
   */
  static async getReviewLogs(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const logs = await ReviewService.getProjectReviewLogs(projectId);

      return res.json({ logs });
    } catch (error) {
      console.error('Get review logs error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 导出集数产出
   * GET /api/storyboard/projects/:id/export/:episode
   */
  static async exportEpisode(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.params;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // TODO: 实现导出逻辑（生成 Markdown 文件）

      return res.json({ message: 'Export in progress' });
    } catch (error) {
      console.error('Export episode error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
  /**
   * 清空项目所有生成数据
   * DELETE /api/storyboard/projects/:id/generated-data
   */
  static async clearProjectData(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      console.log(`[清空数据] 开始清空项目 ${projectId} 的所有生成数据`);

      // 使用事务确保数据一致性
      const client = await pool.connect();

      try {
        await client.query('BEGIN');

        // 1. 删除导演分析
        const directorResult = await client.query(
          'DELETE FROM director_analyses WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除导演分析: ${directorResult.rowCount} 条`);

        // 2. 删除角色提示词
        const characterResult = await client.query(
          'DELETE FROM character_prompts WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除角色提示词: ${characterResult.rowCount} 条`);

        // 3. 删除场景提示词
        const sceneResult = await client.query(
          'DELETE FROM scene_prompts WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除场景提示词: ${sceneResult.rowCount} 条`);

        // 4. 删除故事分镜
        const gridResult = await client.query(
          'DELETE FROM storyboard_grids WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除故事分镜: ${gridResult.rowCount} 条`);

        // 5. 删除Seedance分镜
        const seedanceResult = await client.query(
          'DELETE FROM seedance_prompts WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除Seedance分镜: ${seedanceResult.rowCount} 条`);

        // 6. 删除审核日志
        const reviewResult = await client.query(
          'DELETE FROM review_logs WHERE project_id = $1',
          [projectId]
        );
        console.log(`[清空数据] 删除审核日志: ${reviewResult.rowCount} 条`);

        await client.query('COMMIT');

        const totalDeleted = 
          (directorResult.rowCount || 0) +
          (characterResult.rowCount || 0) +
          (sceneResult.rowCount || 0) +
          (gridResult.rowCount || 0) +
          (seedanceResult.rowCount || 0) +
          (reviewResult.rowCount || 0);

        console.log(`[清空数据] ✅ 项目 ${projectId} 生成数据清空完成，共删除 ${totalDeleted} 条记录`);

        return res.json({
          message: 'Generated data cleared successfully',
          deleted: {
            director_analyses: directorResult.rowCount || 0,
            characters: characterResult.rowCount || 0,
            scenes: sceneResult.rowCount || 0,
            storyboard_grids: gridResult.rowCount || 0,
            seedance_prompts: seedanceResult.rowCount || 0,
            review_logs: reviewResult.rowCount || 0,
            total: totalDeleted
          }
        });
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error('[清空数据] ❌ 清空项目生成数据失败:', error);
      return res.status(500).json({ 
        error: 'Failed to clear generated data',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  // ===========================================
  // 阶段2.5：故事分镜（N宫格叙事提示词）
  // ===========================================

  /**
   * 生成故事分镜（v3.11.0：按节拍生成，每节拍一张）
   * POST /api/storyboard/projects/:id/storyboard-grid
   * 支持 force=true 参数强制重新生成
   *
   * v3.11.0 变化：
   * - 依赖：从「导演分析」改为「分镜编写 + 服化道设计」
   * - 输出：从「整集一张N宫格」改为「每节拍一张分镜」（数组）
   * - 计费：按节拍数 × 30 点
   * - 旧数据：自动识别 is_per_beat=false 的旧记录，返回时附带 is_legacy_readonly: true
   * - 审核：整集统一审核（业务+合规各一次），结果同步到所有节拍记录
   */
  static async generateStoryboardGrid(req: AuthRequest, res: Response) {
    let userId: number | undefined;
    let consumedPoints = 0;
    let storyboardTaskRowId: number | undefined; // v4.5：失败标记任务 failed，退点交 SyncRefundChecker
    try {
      userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const { episode } = req.body;
      const force = req.query.force === 'true' || req.body.force === true;

      if (!episode) {
        return res.status(400).json({ error: 'Episode is required' });
      }

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // v3.11.0：旧数据兼容 —— 若已有旧版整集一张记录，仅做只读返回
      if (!force) {
        const legacyGrid = await StoryboardGridModel.findByEpisode(projectId, episode);
        if (legacyGrid) {
          console.log('[故事分镜] 检测到旧版（is_per_beat=false）历史记录，返回只读视图:', legacyGrid.id);
          const reviewResult = {
            business_review: {
              result: legacyGrid.business_review_status,
              feedback: legacyGrid.business_review_feedback || '',
              suggestions: []
            },
            compliance_review: {
              result: legacyGrid.compliance_review_status,
              feedback: legacyGrid.compliance_review_feedback || '',
              suggestions: []
            },
            all_passed:
              legacyGrid.business_review_status === 'pass' &&
              legacyGrid.compliance_review_status === 'pass',
            combined_feedback:
              [legacyGrid.business_review_feedback, legacyGrid.compliance_review_feedback]
                .filter(Boolean)
                .join('\n') || '历史记录'
          };

          return res.json({
            message: 'Legacy storyboard grid loaded (read-only)',
            grids: [legacyGrid],
            review: reviewResult,
            from_history: true,
            is_legacy_readonly: true
          });
        }
      }

      // v3.11.0：按节拍历史检测
      if (!force) {
        const hasPerBeat = await StoryboardGridModel.hasPerBeatRecords(projectId, episode);
        if (hasPerBeat) {
          const existingGrids = await StoryboardGridModel.listPerBeatByEpisode(projectId, episode);
          console.log('[故事分镜] 检测到按节拍历史记录，直接返回:', existingGrids.length, '条');

          // 整集统一审核：取首张记录的状态作为整集状态
          const first = existingGrids[0];
          const reviewResult = {
            business_review: {
              result: first.business_review_status,
              feedback: first.business_review_feedback || '',
              suggestions: []
            },
            compliance_review: {
              result: first.compliance_review_status,
              feedback: first.compliance_review_feedback || '',
              suggestions: []
            },
            all_passed:
              first.business_review_status === 'pass' &&
              first.compliance_review_status === 'pass',
            combined_feedback:
              [first.business_review_feedback, first.compliance_review_feedback]
                .filter(Boolean)
                .join('\n') || '历史记录'
          };

          return res.json({
            message: 'Per-beat storyboard grids loaded from history',
            grids: existingGrids,
            review: reviewResult,
            from_history: true,
            is_legacy_readonly: false
          });
        }
      }

      // v3.11.0：依赖检查 —— 分镜编写已生成且通过审核
      const seedanceRecord = await SeedancePromptModel.findByEpisode(projectId, episode);
      if (!seedanceRecord) {
        return res.status(400).json({ error: 'Seedance prompts not found, please complete storyboard writing stage first' });
      }
      const seedancePassed = await SeedancePromptModel.isBothReviewsPassed(seedanceRecord.id);
      if (!seedancePassed) {
        return res.status(400).json({ error: 'Seedance prompts have not passed review yet' });
      }

      const seedancePrompts = Array.isArray(seedanceRecord.prompts_json) ? seedanceRecord.prompts_json : [];
      if (seedancePrompts.length === 0) {
        return res.status(400).json({ error: 'Seedance prompts is empty' });
      }

      // v3.11.0：依赖检查 —— 服化道（人物 + 场景）已生成
      const characters = await CharacterPromptModel.listByProject(projectId);
      const scenes = await ScenePromptModel.listByProject(projectId);
      if (characters.length === 0 && scenes.length === 0) {
        return res.status(400).json({ error: 'Art design (characters/scenes) not found, please complete art design stage first' });
      }

      // v3.14.1：故事分镜动态价格 —— v4.5：建任务行 + 扣点 + 绑定消费流水（同事务）
      consumedPoints = await PricingService.getPrice('storyboard_grid', req.user?.agentId);
      try {
        const charge = await StoryboardController.chargeWithTask({
          userId,
          type: 'storyboard_grid',
          points: consumedPoints,
          description: `故事分镜 - ${project.name} 第${episode}集`,
        });
        storyboardTaskRowId = charge.taskRowId;
      } catch (pointsError: any) {
        if (pointsError.code === 'INSUFFICIENT_BALANCE' || pointsError.message === 'Insufficient points balance') {
          return res.status(402).json({ error: '点数不足，请充值后再试' });
        }
        throw pointsError;
      }

      // v3.15.2：force=true 时自动删除该集所有旧分镜数据
      if (force) {
        const deletedCount = await StoryboardGridModel.deleteByEpisode(projectId, episode);
        console.log(`[故事分镜] force=true，已删除该集 ${deletedCount} 条旧分镜记录`);
      }

      // v3.15.0：读取导演分析，用于新格式提示词（片名、调性色调、道具提取）
      const directorAnalysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);

      // v3.11.0：调用按节拍故事分镜生成服务
      const grids = await StoryboardGridService.generatePerBeatGrids(
        projectId,
        episode,
        seedancePrompts,
        characters,
        scenes,
        project.visual_style,
        project.name,           // projectName（片名）
        directorAnalysis?.global_style, // globalStyle（全集统一全局风格段）
        directorAnalysis || undefined        // DirectorAnalysis（节拍时长、道具提取）
      );

      // v3.11.0：整集统一审核 —— 业务+合规各一次，结果同步到所有节拍记录
      // 取首张作为审核目标
      let reviewResult: any = {
        business_review: { result: 'pass', feedback: '', suggestions: [] },
        compliance_review: { result: 'pass', feedback: '', suggestions: [] },
        all_passed: true,
        combined_feedback: '故事分镜质量良好，审核通过'
      };

      if (grids.length > 0) {
        const firstGrid = grids[0];
        reviewResult = await ReviewService.runTwoStepReview(
          projectId,
          'storyboard_grid',
          firstGrid.id,
          episode
        );

        // 将首张记录的审核结果同步到该集所有按节拍记录
        const businessStatus = reviewResult.business_review?.result === 'pass' ? 'pass' : 'fail';
        const complianceStatus = reviewResult.compliance_review?.result === 'pass' ? 'pass' : 'fail';
        await StoryboardGridModel.updatePerBeatReviewStatusByEpisode(
          projectId, episode, 'business', businessStatus,
          reviewResult.business_review?.feedback || ''
        );
        await StoryboardGridModel.updatePerBeatReviewStatusByEpisode(
          projectId, episode, 'compliance', complianceStatus,
          reviewResult.compliance_review?.feedback || ''
        );
      }

      // 更新项目进度
      await StoryboardProjectModel.updateProgress(
        projectId,
        userId,
        'storyboard_grid',
        episode
      );

      // 重新拉取一次（带最新审核状态）
      const finalGrids = await StoryboardGridModel.listPerBeatByEpisode(projectId, episode);

      // v4.5：AI 成功，标记任务完成
      if (storyboardTaskRowId) await StoryboardController.markTaskSucceeded(storyboardTaskRowId);

      return res.json({
        message: 'Per-segment storyboard grids generated successfully',
        grids: finalGrids,
        review: reviewResult,
        from_history: false,
        is_legacy_readonly: false
      });
    } catch (error) {
      console.error('Generate storyboard grid error:', error);
      // v4.5：标记任务 failed，退点交 SyncRefundChecker 异步执行（绑定 consume_record_id）
      if (storyboardTaskRowId) {
        await StoryboardController.markTaskFailed(storyboardTaskRowId, error instanceof Error ? error.message : '故事分镜生成失败');
      }
      return res.status(500).json({ error: '故事分镜生成失败，点数将自动返还' });
    }
  }

  /**
   * 获取故事分镜（v3.11.0：返回该集所有按节拍记录数组；旧数据返回单条 + 标记 legacy）
   * GET /api/storyboard/projects/:id/storyboard-grid/:episode
   */
  static async getStoryboardGrid(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const projectId = parseInt(req.params.id);
      const episode = req.params.episode;

      // 验证项目权限
      const project = await StoryboardProjectModel.findById(projectId, userId);
      if (!project) {
        return res.status(404).json({ error: 'Project not found' });
      }

      // 优先尝试按节拍数据
      const hasPerBeat = await StoryboardGridModel.hasPerBeatRecords(projectId, episode);
      if (hasPerBeat) {
        const grids = await StoryboardGridModel.listPerBeatByEpisode(projectId, episode);
        return res.json({
          grids,
          is_legacy_readonly: false
        });
      }

      // 回退查询旧版整集一张
      const legacyGrid = await StoryboardGridModel.findByEpisode(projectId, episode);
      if (!legacyGrid) {
        return res.status(404).json({ error: 'Storyboard grid not found' });
      }

      return res.json({
        grids: [legacyGrid],
        is_legacy_readonly: true
      });
    } catch (error) {
      console.error('Get storyboard grid error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
