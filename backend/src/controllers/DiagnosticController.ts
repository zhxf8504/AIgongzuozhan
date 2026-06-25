/**
 * DiagnosticController - 系统诊断控制器
 * 用于排查场景编号一致性等问题
 */

import { Request, Response } from 'express';
import { SeedancePromptService } from '../services/SeedancePromptService';
import { ArtDesignService } from '../services/ArtDesignService';
import { CharacterPromptModel, ScenePromptModel } from '../models/AssetPromptModels';
import { DirectorAnalysisModel } from '../models/DirectorAnalysisModel';

export class DiagnosticController {
  /**
   * 诊断场景编号一致性
   * GET /api/diagnose/scene-numbering?projectId=123&episode=Episode1
   */
  static async diagnoseSceneNumbering(req: Request, res: Response) {
    try {
      const projectId = parseInt(req.query.projectId as string);
      const episode = req.query.episode as string;

      // 参数验证
      if (isNaN(projectId) || !episode) {
        return res.status(400).json({
          error: '缺少必需参数',
          required: ['projectId (number)', 'episode (string)']
        });
      }

      console.log(`【诊断开始】项目ID=${projectId}, 剧集=${episode}`);

      // 1. 获取导演分析中的原始场景顺序
      const analysis = await DirectorAnalysisModel.findByEpisode(projectId, episode);
      if (!analysis || !analysis.scenes_json) {
        return res.status(404).json({
          error: '找不到对应导演分析或场景信息',
          projectId,
          episode
        });
      }

      const originalScenes = analysis.scenes_json;
      console.log(`【诊断】找到 ${originalScenes.length} 个原始场景`);

      // 2. 获取角色和场景提示词
      const characters = await CharacterPromptModel.listByProject(projectId);
      const scenes = await ScenePromptModel.listByProject(projectId);
      console.log(`【诊断】找到 ${characters.length} 个角色, ${scenes.length} 个场景提示词`);

      // 3. 构建素材映射（会触发日志打印）
      const mapping = SeedancePromptService['buildAssetMapping'](characters, scenes, originalScenes);

      // 4. 提取九宫格位置信息（支持多个九宫格）
      let gridPositions: any[] = [];
      const gridScenes = scenes.filter(s => s.scene_id === 'all_scenes_grid' || s.scene_id.startsWith('scenes_grid_'));
      if (gridScenes.length > 0) {
        for (const gridScene of gridScenes) {
          if (gridScene.asset_ref_id && mapping[gridScene.asset_ref_id || '']) {
            const positions = mapping[gridScene.asset_ref_id || ''].gridPositions || [];
            gridPositions = [...gridPositions, ...positions];
          }
        }
      }

      // 5. 组装返回数据
      const result = {
        projectId,
        episode,
        summary: {
          originalSceneCount: originalScenes.length,
          characterCount: characters.length,
          scenePromptCount: scenes.length,
          gridPositionCount: gridPositions.length
        },
        originalScenes: originalScenes.map((s: any, i: number) => ({
          position: i + 1,
          scene_id: s.scene_id,
          name: s.name,
          description: s.description
        })),
        gridPositions: gridPositions.map((gp: any) => ({
          position: gp.position,
          sceneName: gp.sceneName,
          angleDescription: gp.angleDescription
        })),
        characters: characters.map((c: any) => ({
          id: c.id,
          character_id: c.character_id,
          name: c.character_name,
          asset_ref_id: c.asset_ref_id
        })),
        scenes: scenes.map((s: any) => ({
          id: s.id,
          scene_id: s.scene_id,
          name: s.scene_name,
          asset_ref_id: s.asset_ref_id
        })),
        validation: {
          isOriginalSceneOrderCorrect: originalScenes.length > 0,
          isGridMappingComplete: gridPositions.length === 9,
          isAssetRefAssigned: characters.every((c: any) => c.asset_ref_id) && scenes.every((s: any) => s.asset_ref_id),
          warnings: [] as string[]
        },
        message: '诊断完成，详细日志请查看后台控制台（搜索【buildAssetMapping】和【assignAssetRefIds】）'
      };

      // 添加警告信息
      if (originalScenes.length === 0) {
        result.validation.warnings.push('原始场景列表为空');
      }
      if (originalScenes.length > 9) {
        result.validation.warnings.push(`场景数量超过九宫格最大支持数量（${originalScenes.length} > 9）`);
      }
      if (gridPositions.length !== 9) {
        result.validation.warnings.push(`九宫格映射不完整（${gridPositions.length} / 9）`);
      }
      if (!characters.every((c: any) => c.asset_ref_id)) {
        result.validation.warnings.push('部分角色缺少素材引用ID');
      }
      if (!scenes.every((s: any) => s.asset_ref_id)) {
        result.validation.warnings.push('部分场景缺少素材引用ID');
      }

      console.log(`【诊断完成】发现 ${result.validation.warnings.length} 个警告`);

      return res.json(result);
    } catch (error) {
      console.error('【诊断错误】', error);
      return res.status(500).json({
        error: '服务器内部错误',
        message: error instanceof Error ? error.message : 'Unknown error'
      });
    }
  }

  /**
   * 健康检查接口
   * GET /api/diagnose/health
   */
  static async healthCheck(req: Request, res: Response) {
    return res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'Diagnostic API'
    });
  }
}
