/**
 * CharacterPromptModel 和 ScenePromptModel
 * 人物/场景提示词数据模型
 */

import pool from '../database/pool';
import { CharacterPrompt, ScenePrompt, ReviewStatus } from './storyboard-types';

// ===========================================
// 人物提示词模型
// ===========================================
export class CharacterPromptModel {
  /**
   * 批量创建人物提示词
   */
  static async createBatch(
    projectId: number,
    characters: Array<{
      character_id: string;
      character_name: string;
      character_role?: string;
      prompt_text: string;
      first_appearance_episode: string;
    }>
  ): Promise<CharacterPrompt[]> {
    if (characters.length === 0) return [];

    const values: any[] = [];
    const placeholders: string[] = [];
    let paramIndex = 1;

    characters.forEach((char, idx) => {
      placeholders.push(
        `($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4}, $${paramIndex + 5})`
      );
      values.push(
        projectId,
        char.character_id,
        char.character_name,
        char.character_role,
        char.prompt_text,
        JSON.stringify([char.first_appearance_episode])
      );
      paramIndex += 6;
    });

    const query = `
      INSERT INTO character_prompts (
        project_id, character_id, character_name, character_role,
        prompt_text, episodes_json
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (project_id, character_id)
      DO UPDATE SET
        prompt_text = EXCLUDED.prompt_text,
        episodes_json = character_prompts.episodes_json || EXCLUDED.episodes_json
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 获取项目的所有人物提示词
   */
  static async listByProject(projectId: number): Promise<CharacterPrompt[]> {
    const query = `
      SELECT * FROM character_prompts
      WHERE project_id = $1
      ORDER BY id ASC
    `;

    const result = await pool.query(query, [projectId]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 更新素材引用ID
   */
  static async updateAssetRef(
    id: number,
    assetRefId: string,
    referenceImageUrl?: string
  ): Promise<CharacterPrompt | null> {
    const query = `
      UPDATE character_prompts
      SET asset_ref_id = $1, reference_image_url = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [assetRefId, referenceImageUrl, id]);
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
  ): Promise<CharacterPrompt | null> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    const query = `
      UPDATE character_prompts
      SET ${statusField} = $1, ${feedbackField} = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [status, feedback, id]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  private static mapRow(row: any): CharacterPrompt {
    return {
      id: row.id,
      project_id: row.project_id,
      character_id: row.character_id,
      character_name: row.character_name,
      character_role: row.character_role,
      prompt_text: row.prompt_text,
      reference_image_url: row.reference_image_url,
      asset_ref_id: row.asset_ref_id,
      first_appearance_episode: row.first_appearance_episode,
      episodes_json: row.episodes_json,
      business_review_status: row.business_review_status,
      business_review_feedback: row.business_review_feedback,
      compliance_review_status: row.compliance_review_status,
      compliance_review_feedback: row.compliance_review_feedback,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}

// ===========================================
// 场景提示词模型
// ===========================================
export class ScenePromptModel {
  /**
   * 批量创建场景提示词
   */
  static async createBatch(
    projectId: number,
    scenes: Array<{
      scene_id: string;
      scene_name: string;
      scene_location?: string;
      scene_time?: string;
      prompt_text: string;
      grid_layout?: string;
      first_appearance_episode: string;
    }>
  ): Promise<ScenePrompt[]> {
    if (scenes.length === 0) return [];

    const values: any[] = [];
    const placeholders: string[] = [];
    let paramIndex = 1;

    scenes.forEach((scene) => {
      placeholders.push(
        `($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4}, $${paramIndex + 5}, $${paramIndex + 6}, $${paramIndex + 7})`
      );
      values.push(
        projectId,
        scene.scene_id,
        scene.scene_name,
        scene.scene_location,
        scene.scene_time,
        scene.prompt_text,
        scene.grid_layout,
        JSON.stringify([scene.first_appearance_episode])
      );
      paramIndex += 8;
    });

    const query = `
      INSERT INTO scene_prompts (
        project_id, scene_id, scene_name, scene_location,
        scene_time, prompt_text, grid_layout, episodes_json
      )
      VALUES ${placeholders.join(', ')}
      ON CONFLICT (project_id, scene_id)
      DO UPDATE SET
        prompt_text = EXCLUDED.prompt_text,
        episodes_json = scene_prompts.episodes_json || EXCLUDED.episodes_json
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 获取项目的所有场景提示词
   */
  static async listByProject(projectId: number): Promise<ScenePrompt[]> {
    const query = `
      SELECT * FROM scene_prompts
      WHERE project_id = $1
      ORDER BY id ASC
    `;

    const result = await pool.query(query, [projectId]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 更新素材引用ID
   */
  static async updateAssetRef(
    id: number,
    assetRefId: string,
    referenceImageUrl?: string
  ): Promise<ScenePrompt | null> {
    const query = `
      UPDATE scene_prompts
      SET asset_ref_id = $1, reference_image_url = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [assetRefId, referenceImageUrl, id]);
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
  ): Promise<ScenePrompt | null> {
    const statusField = reviewType === 'business'
      ? 'business_review_status'
      : 'compliance_review_status';
    const feedbackField = reviewType === 'business'
      ? 'business_review_feedback'
      : 'compliance_review_feedback';

    const query = `
      UPDATE scene_prompts
      SET ${statusField} = $1, ${feedbackField} = $2
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [status, feedback, id]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  private static mapRow(row: any): ScenePrompt {
    return {
      id: row.id,
      project_id: row.project_id,
      scene_id: row.scene_id,
      scene_name: row.scene_name,
      scene_location: row.scene_location,
      scene_time: row.scene_time,
      prompt_text: row.prompt_text,
      reference_image_url: row.reference_image_url,
      asset_ref_id: row.asset_ref_id,
      grid_layout: row.grid_layout,
      first_appearance_episode: row.first_appearance_episode,
      episodes_json: row.episodes_json,
      business_review_status: row.business_review_status,
      business_review_feedback: row.business_review_feedback,
      compliance_review_status: row.compliance_review_status,
      compliance_review_feedback: row.compliance_review_feedback,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}
