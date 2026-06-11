/**
 * StoryboardGridModel - 故事分镜数据模型（v3.11.0 扩展）
 * 操作 storyboard_grids 表
 *
 * v3.11.0 新增：
 * - createPerBeat / listPerBeatByEpisode / deletePerBeatByEpisode：按节拍存储
 * - hasPerBeatRecords：判断该集是否已有按节拍数据
 * - 旧方法 create/findByEpisode/listByProject 保留供旧版数据兼容查看
 */

import { pool } from '../database/pool';
import {
  StoryboardGrid,
  BeatGridItem,
  ReviewStatus,
  SeedancePromptSegmentSnapshot
} from './storyboard-types';

export class StoryboardGridModel {
  // =========================================
  // v3.11.0 新方法：按节拍存储
  // =========================================

  /**
   * 创建按节拍故事分镜记录（is_per_beat = true）
   */
  static async createPerBeat(
    projectId: number,
    episode: string,
    data: {
      grid_count: number;
      grid_prompt_text: string;
      total_beats: number;
      beats_mapping: BeatGridItem[];
      beat_id: string;
      beat_index: number;
      segments_count: number;
      source_segments_json: SeedancePromptSegmentSnapshot[];
    }
  ): Promise<StoryboardGrid> {
    const query = `
      INSERT INTO storyboard_grids (
        project_id, episode, grid_count, grid_prompt_text,
        total_beats, beats_mapping,
        beat_id, beat_index, segments_count, is_per_beat, source_segments_json
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10)
      RETURNING *
    `;
    const values = [
      projectId,
      episode,
      data.grid_count,
      data.grid_prompt_text,
      data.total_beats,
      JSON.stringify(data.beats_mapping),
      data.beat_id,
      data.beat_index,
      data.segments_count,
      JSON.stringify(data.source_segments_json)
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 按节拍模式查询：返回该集所有按节拍故事分镜记录（按 beat_index 升序）
   */
  static async listPerBeatByEpisode(projectId: number, episode: string): Promise<StoryboardGrid[]> {
    const query = `
      SELECT * FROM storyboard_grids
      WHERE project_id = $1 AND episode = $2 AND is_per_beat = true
      ORDER BY beat_index ASC, created_at ASC
    `;
    const result = await pool.query(query, [projectId, episode]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 该集是否已存在按节拍记录
   */
  static async hasPerBeatRecords(projectId: number, episode: string): Promise<boolean> {
    const query = `
      SELECT COUNT(*) as cnt FROM storyboard_grids
      WHERE project_id = $1 AND episode = $2 AND is_per_beat = true
    `;
    const result = await pool.query(query, [projectId, episode]);
    return parseInt(result.rows[0].cnt, 10) > 0;
  }

  /**
   * 删除该集所有按节拍记录（用于强制重新生成）
   */
  static async deletePerBeatByEpisode(projectId: number, episode: string): Promise<void> {
    await pool.query(
      `DELETE FROM storyboard_grids WHERE project_id = $1 AND episode = $2 AND is_per_beat = true`,
      [projectId, episode]
    );
  }

  /**
   * 整集统一审核：批量更新该集所有按节拍记录的审核状态
   * （v3.11.0 整集统一审核策略：业务+合规各一次，结果同步写到所有节拍记录）
   */
  static async updatePerBeatReviewStatusByEpisode(
    projectId: number,
    episode: string,
    reviewType: 'business' | 'compliance',
    status: ReviewStatus,
    feedback?: string
  ): Promise<number> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    const result = await pool.query(
      `UPDATE storyboard_grids
       SET ${statusField} = $3, ${feedbackField} = $4
       WHERE project_id = $1 AND episode = $2 AND is_per_beat = true`,
      [projectId, episode, status, feedback || '']
    );
    return result.rowCount || 0;
  }

  // =========================================
  // 旧方法（v3.7.x）：保留供旧版数据查看
  // =========================================

  /**
   * 创建故事分镜记录（旧版整集一张，is_per_beat 默认 false）
   */
  static async create(
    projectId: number,
    episode: string,
    data: {
      grid_count: number;
      grid_prompt_text: string;
      total_beats: number;
      beats_mapping: BeatGridItem[];
    }
  ): Promise<StoryboardGrid> {
    const query = `
      INSERT INTO storyboard_grids (
        project_id, episode, grid_count, grid_prompt_text,
        total_beats, beats_mapping, is_per_beat
      ) VALUES ($1, $2, $3, $4, $5, $6, false)
      RETURNING *
    `;
    const values = [
      projectId,
      episode,
      data.grid_count,
      data.grid_prompt_text,
      data.total_beats,
      JSON.stringify(data.beats_mapping)
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 按项目和集数查询（旧版整集一张：仅返回 is_per_beat=false 的最新一条）
   */
  static async findByEpisode(projectId: number, episode: string): Promise<StoryboardGrid | null> {
    const query = `
      SELECT * FROM storyboard_grids
      WHERE project_id = $1 AND episode = $2 AND is_per_beat = false
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const result = await pool.query(query, [projectId, episode]);
    if (result.rows.length === 0) return null;
    return this.mapRow(result.rows[0]);
  }

  /**
   * 列出项目所有故事分镜（不区分新旧）
   */
  static async listByProject(projectId: number): Promise<StoryboardGrid[]> {
    const query = `SELECT * FROM storyboard_grids WHERE project_id = $1 ORDER BY created_at DESC`;
    const result = await pool.query(query, [projectId]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 更新审核状态（兼容 ReviewService 接口，按 id 更新单条）
   */
  static async updateReviewStatus(
    id: number,
    reviewType: 'business' | 'compliance',
    status: ReviewStatus,
    feedback?: string
  ): Promise<void> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    await pool.query(
      `UPDATE storyboard_grids SET ${statusField} = $2, ${feedbackField} = $3 WHERE id = $1`,
      [id, status, feedback || '']
    );
  }

  /**
   * 检查是否通过双审核
   */
  static async isBothReviewsPassed(id: number): Promise<boolean> {
    const query = `SELECT business_review_status, compliance_review_status FROM storyboard_grids WHERE id = $1`;
    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) return false;
    return result.rows[0].business_review_status === 'pass' &&
           result.rows[0].compliance_review_status === 'pass';
  }

  /**
   * 删除指定项目和集数的故事分镜记录（不区分新旧）
   */
  static async deleteByEpisode(projectId: number, episode: string): Promise<void> {
    await pool.query('DELETE FROM storyboard_grids WHERE project_id = $1 AND episode = $2', [projectId, episode]);
  }

  // =========================================
  // 通用：行映射
  // =========================================
  private static mapRow(row: any): StoryboardGrid {
    return {
      id: row.id,
      project_id: row.project_id,
      episode: row.episode,
      grid_count: row.grid_count,
      grid_prompt_text: row.grid_prompt_text,
      total_beats: row.total_beats,
      beats_mapping: Array.isArray(row.beats_mapping) ? row.beats_mapping : [],
      business_review_status: row.business_review_status,
      business_review_feedback: row.business_review_feedback,
      compliance_review_status: row.compliance_review_status,
      compliance_review_feedback: row.compliance_review_feedback,
      beat_id: row.beat_id,
      beat_index: row.beat_index,
      segments_count: row.segments_count,
      is_per_beat: !!row.is_per_beat,
      source_segments_json: Array.isArray(row.source_segments_json) ? row.source_segments_json : [],
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}
