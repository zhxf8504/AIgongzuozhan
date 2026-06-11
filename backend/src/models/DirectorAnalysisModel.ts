/**
 * DirectorAnalysisModel - 导演分析数据模型
 */

import pool from '../database/pool';
import {
  DirectorAnalysis,
  BeatBreakdown,
  DirectorNote,
  CharacterInfo,
  SceneInfo,
  ReviewStatus
} from './storyboard-types';

export class DirectorAnalysisModel {
  /**
   * 创建或更新导演分析记录（Upsert）
   * 如果 project_id + episode 已存在，则更新；否则创建新记录
   */
  static async create(
    projectId: number,
    episode: string,
    scriptBreakdown: BeatBreakdown[],
    directorNotes: DirectorNote[],
    characters: CharacterInfo[],
    scenes: SceneInfo[],
    globalStyle?: string // v3.12.0 新增：全集统一全局风格段
  ): Promise<DirectorAnalysis> {
    const query = `
      INSERT INTO director_analyses (
        project_id, episode,
        script_breakdown_json, director_notes_json,
        characters_json, scenes_json,
        global_style,
        business_review_status, compliance_review_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending', 'pending')
      ON CONFLICT (project_id, episode)
      DO UPDATE SET
        script_breakdown_json = EXCLUDED.script_breakdown_json,
        director_notes_json = EXCLUDED.director_notes_json,
        characters_json = EXCLUDED.characters_json,
        scenes_json = EXCLUDED.scenes_json,
        global_style = EXCLUDED.global_style,
        business_review_status = 'pending',
        compliance_review_status = 'pending',
        updated_at = CURRENT_TIMESTAMP
      RETURNING *
    `;

    const values = [
      projectId,
      episode,
      JSON.stringify(scriptBreakdown),
      JSON.stringify(directorNotes),
      JSON.stringify(characters),
      JSON.stringify(scenes),
      globalStyle ?? null
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 获取指定集数的导演分析
   */
  static async findByEpisode(
    projectId: number,
    episode: string
  ): Promise<DirectorAnalysis | null> {
    const query = `
      SELECT * FROM director_analyses
      WHERE project_id = $1 AND episode = $2
    `;

    const result = await pool.query(query, [projectId, episode]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 更新审核状态
   */
  static async updateReviewStatus(
    id: number,
    reviewType: 'business' | 'compliance',
    status: ReviewStatus,
    feedback?: string
  ): Promise<DirectorAnalysis | null> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    const query = `
      UPDATE director_analyses
      SET ${statusField} = $1, ${feedbackField} = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [status, feedback, id]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 更新导演分析内容
   */
  static async update(
    id: number,
    updates: {
      scriptBreakdown?: BeatBreakdown[];
      directorNotes?: DirectorNote[];
      characters?: CharacterInfo[];
      scenes?: SceneInfo[];
      globalStyle?: string | null; // v3.12.0 新增
    }
  ): Promise<DirectorAnalysis | null> {
    const setClauses: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (updates.scriptBreakdown) {
      setClauses.push(`script_breakdown_json = $${paramIndex}`);
      values.push(JSON.stringify(updates.scriptBreakdown));
      paramIndex++;
    }

    if (updates.directorNotes) {
      setClauses.push(`director_notes_json = $${paramIndex}`);
      values.push(JSON.stringify(updates.directorNotes));
      paramIndex++;
    }

    if (updates.characters) {
      setClauses.push(`characters_json = $${paramIndex}`);
      values.push(JSON.stringify(updates.characters));
      paramIndex++;
    }

    if (updates.scenes) {
      setClauses.push(`scenes_json = $${paramIndex}`);
      values.push(JSON.stringify(updates.scenes));
      paramIndex++;
    }

    // v3.12.0：允许显式置 null（清空全局风格段）
    if (updates.globalStyle !== undefined) {
      setClauses.push(`global_style = $${paramIndex}`);
      values.push(updates.globalStyle);
      paramIndex++;
    }

    if (setClauses.length === 0) {
      return null;
    }

    // 重置审核状态为 pending
    setClauses.push(`business_review_status = $${paramIndex}`);
    values.push('pending');
    paramIndex++;

    setClauses.push(`compliance_review_status = $${paramIndex}`);
    values.push('pending');
    paramIndex++;

    values.push(id);

    const query = `
      UPDATE director_analyses
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 检查是否两步审核都通过
   */
  static async isBothReviewsPassed(id: number): Promise<boolean> {
    const query = `
      SELECT business_review_status, compliance_review_status
      FROM director_analyses
      WHERE id = $1
    `;

    const result = await pool.query(query, [id]);
    if (!result.rows[0]) return false;

    return (
      result.rows[0].business_review_status === 'pass' &&
      result.rows[0].compliance_review_status === 'pass'
    );
  }

  /**
   * 映射数据库行
   */
  private static mapRow(row: any): DirectorAnalysis {
    return {
      id: row.id,
      project_id: row.project_id,
      episode: row.episode,
      script_breakdown_json: row.script_breakdown_json,
      director_notes_json: row.director_notes_json,
      characters_json: row.characters_json,
      scenes_json: row.scenes_json,
      business_review_status: row.business_review_status,
      business_review_feedback: row.business_review_feedback,
      compliance_review_status: row.compliance_review_status,
      compliance_review_feedback: row.compliance_review_feedback,
      output_file_url: row.output_file_url,
      global_style: row.global_style ?? undefined, // v3.12.0
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}
