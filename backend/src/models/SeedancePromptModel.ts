/**
 * SeedancePromptModel - Seedance 提示词数据模型
 */

import pool from '../database/pool';
import {
  SeedancePromptRecord,
  SeedancePrompt,
  AssetReference,
  ReviewStatus
} from './storyboard-types';

export class SeedancePromptModel {
  /**
   * 创建 Seedance 提示词记录
   * v3.7.3更新：适配新的数据结构
   */
  static async create(
    projectId: number,
    episode: string,
    prompts: SeedancePrompt[],
    assetMapping: Record<string, AssetReference>
  ): Promise<SeedancePromptRecord> {
    // v3.7.3更新：计算统计信息
    // 节拍数：就是prompts数组的长度
    const totalBeats = prompts.length;

    // 总时长：新版本不再追踪时长，设置为0
    const totalDuration = 0;

    const characterRefs = new Set<string>();
    const sceneRefs = new Set<string>();

    Object.values(assetMapping).forEach(asset => {
      if (asset.type === 'character') characterRefs.add(asset.id);
      if (asset.type === 'scene') sceneRefs.add(asset.id);
    });

    const query = `
      INSERT INTO seedance_prompts (
        project_id, episode, prompts_json, asset_mapping_json,
        total_beats, total_duration_seconds, character_count, scene_count
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (project_id, episode)
      DO UPDATE SET
        prompts_json = EXCLUDED.prompts_json,
        asset_mapping_json = EXCLUDED.asset_mapping_json,
        total_beats = EXCLUDED.total_beats,
        total_duration_seconds = EXCLUDED.total_duration_seconds,
        character_count = EXCLUDED.character_count,
        scene_count = EXCLUDED.scene_count,
        updated_at = NOW()
      RETURNING *
    `;

    const values = [
      projectId,
      episode,
      JSON.stringify(prompts),
      JSON.stringify(assetMapping),
      totalBeats,
      totalDuration,
      characterRefs.size,
      sceneRefs.size
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 获取指定集数的 Seedance 提示词
   */
  static async findByEpisode(
    projectId: number,
    episode: string
  ): Promise<SeedancePromptRecord | null> {
    const query = `
      SELECT * FROM seedance_prompts
      WHERE project_id = $1 AND episode = $2
    `;

    const result = await pool.query(query, [projectId, episode]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * v3.12.0 新增：按 projectId+episode 删除旧记录
   * 用于阶段三重新生成前的显式覆盖（蓝图决策 1：旧数据全量覆盖）
   * 返回被删除的行数
   */
  static async deleteByEpisode(
    projectId: number,
    episode: string
  ): Promise<number> {
    const query = `
      DELETE FROM seedance_prompts
      WHERE project_id = $1 AND episode = $2
    `;
    const result = await pool.query(query, [projectId, episode]);
    return result.rowCount ?? 0;
  }

  /**
   * 更新审核状态
   */
  static async updateReviewStatus(
    id: number,
    reviewType: 'business' | 'compliance',
    status: ReviewStatus,
    feedback?: string
  ): Promise<SeedancePromptRecord | null> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    const query = `
      UPDATE seedance_prompts
      SET ${statusField} = $1, ${feedbackField} = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [status, feedback, id]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 更新提示词内容
   * v3.7.3更新：适配新的数据结构
   */
  static async update(
    id: number,
    prompts: SeedancePrompt[],
    assetMapping: Record<string, AssetReference>
  ): Promise<SeedancePromptRecord | null> {
    // v3.7.3更新：重新计算统计信息
    const totalBeats = prompts.length;
    const totalDuration = 0;

    const characterRefs = new Set<string>();
    const sceneRefs = new Set<string>();

    Object.values(assetMapping).forEach(asset => {
      if (asset.type === 'character') characterRefs.add(asset.id);
      if (asset.type === 'scene') sceneRefs.add(asset.id);
    });

    const query = `
      UPDATE seedance_prompts
      SET prompts_json = $1,
          asset_mapping_json = $2,
          total_beats = $3,
          total_duration_seconds = $4,
          character_count = $5,
          scene_count = $6,
          business_review_status = 'pending',
          compliance_review_status = 'pending'
      WHERE id = $7
      RETURNING *
    `;

    const values = [
      JSON.stringify(prompts),
      JSON.stringify(assetMapping),
      totalBeats,
      totalDuration,
      characterRefs.size,
      sceneRefs.size,
      id
    ];

    const result = await pool.query(query, values);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 检查是否两步审核都通过
   */
  static async isBothReviewsPassed(id: number): Promise<boolean> {
    const query = `
      SELECT business_review_status, compliance_review_status
      FROM seedance_prompts
      WHERE id = $1
    `;

    const result = await pool.query(query, [id]);
    if (!result.rows[0]) return false;

    return (
      result.rows[0].business_review_status === 'pass' &&
      result.rows[0].compliance_review_status === 'pass'
    );
  }

  private static mapRow(row: any): SeedancePromptRecord {
    return {
      id: row.id,
      project_id: row.project_id,
      episode: row.episode,
      prompts_json: row.prompts_json,
      asset_mapping_json: row.asset_mapping_json,
      total_beats: row.total_beats,
      total_duration_seconds: row.total_duration_seconds,
      character_count: row.character_count,
      scene_count: row.scene_count,
      business_review_status: row.business_review_status,
      business_review_feedback: row.business_review_feedback,
      compliance_review_status: row.compliance_review_status,
      compliance_review_feedback: row.compliance_review_feedback,
      output_file_url: row.output_file_url,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}

// ===========================================
// ReviewLogModel - 审核日志模型
// ===========================================

import { ReviewLog } from './storyboard-types';

export class ReviewLogModel {
  /**
   * 创建审核日志
   */
  static async create(
    projectId: number,
    targetType: string,
    targetId: number,
    reviewType: 'business' | 'compliance',
    reviewResult: 'pass' | 'fail',
    feedback?: string,
    suggestions?: string[],
    episode?: string
  ): Promise<ReviewLog> {
    const query = `
      INSERT INTO review_logs (
        project_id, episode, target_type, target_id,
        review_type, review_result, feedback, suggestions_json
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *
    `;

    const values = [
      projectId,
      episode,
      targetType,
      targetId,
      reviewType,
      reviewResult,
      feedback,
      suggestions ? JSON.stringify(suggestions) : null
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 获取项目的审核日志
   */
  static async listByProject(
    projectId: number,
    limit: number = 100
  ): Promise<ReviewLog[]> {
    const query = `
      SELECT * FROM review_logs
      WHERE project_id = $1
      ORDER BY created_at DESC
      LIMIT $2
    `;

    const result = await pool.query(query, [projectId, limit]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 获取特定目标的审核日志
   */
  static async listByTarget(
    targetType: string,
    targetId: number
  ): Promise<ReviewLog[]> {
    const query = `
      SELECT * FROM review_logs
      WHERE target_type = $1 AND target_id = $2
      ORDER BY created_at DESC
    `;

    const result = await pool.query(query, [targetType, targetId]);
    return result.rows.map(row => this.mapRow(row));
  }

  private static mapRow(row: any): ReviewLog {
    return {
      id: row.id,
      project_id: row.project_id,
      episode: row.episode,
      target_type: row.target_type,
      target_id: row.target_id,
      review_type: row.review_type,
      review_result: row.review_result,
      feedback: row.feedback,
      suggestions_json: row.suggestions_json,
      reviewer_type: row.reviewer_type,
      reviewer_id: row.reviewer_id,
      created_at: row.created_at
    };
  }
}
