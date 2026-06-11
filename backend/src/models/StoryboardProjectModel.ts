/**
 * StoryboardProjectModel - 分镜项目数据模型
 * 负责分镜项目的数据库操作
 */

import pool from '../database/pool';
import {
  StoryboardProject,
  CreateStoryboardProjectParams,
  ScriptFile
} from './storyboard-types';

export class StoryboardProjectModel {
  /**
   * 创建分镜项目
   */
  static async create(params: CreateStoryboardProjectParams): Promise<StoryboardProject> {
    const {
      user_id,
      name,
      description,
      visual_style,
      target_medium,
      script_files
    } = params;
    // 计算总集数：先获取当前集数，从集数标识中提取数字
    const current_episode = script_files[0]?.episode || 'ep01';
    const total_episodes = parseInt(current_episode.replace(/[^0-9]/g, ''), 10) || 1;

    const query = `
      INSERT INTO storyboard_projects (
        user_id, name, description, visual_style, target_medium,
        total_episodes, current_episode, current_stage, script_files_json
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;

    const values = [
      user_id,
      name,
      description,
      visual_style,
      target_medium,
      total_episodes,
      current_episode,
      'director_analysis',
      JSON.stringify(script_files)
    ];

    const result = await pool.query(query, values);
    return this.mapRow(result.rows[0]);
  }

  /**
   * 获取用户的项目列表
   */
  static async listByUser(
    userId: number,
    limit: number = 50,
    offset: number = 0
  ): Promise<StoryboardProject[]> {
    const query = `
      SELECT * FROM storyboard_projects
      WHERE user_id = $1
      ORDER BY updated_at DESC
      LIMIT $2 OFFSET $3
    `;

    const result = await pool.query(query, [userId, limit, offset]);
    return result.rows.map(row => this.mapRow(row));
  }

  /**
   * 根据ID获取项目
   */
  static async findById(projectId: number, userId: number): Promise<StoryboardProject | null> {
    const query = `
      SELECT * FROM storyboard_projects
      WHERE id = $1 AND user_id = $2
    `;

    const result = await pool.query(query, [projectId, userId]);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 更新项目
   */
  static async update(
    projectId: number,
    userId: number,
    updates: Partial<StoryboardProject>
  ): Promise<StoryboardProject | null> {
    const allowedFields = [
      'name',
      'description',
      'visual_style',
      'target_medium',
      'current_episode',
      'current_stage',
      'completed_episodes',
      'script_files_json'
    ];

    const setClauses: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    Object.entries(updates).forEach(([key, value]) => {
      if (allowedFields.includes(key) && value !== undefined) {
        setClauses.push(`${key} = $${paramIndex}`);
        values.push(
          key === 'script_files_json' ? JSON.stringify(value) : value
        );
        paramIndex++;
      }
    });

    if (setClauses.length === 0) {
      return this.findById(projectId, userId);
    }

    values.push(projectId, userId);

    const query = `
      UPDATE storyboard_projects
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0] ? this.mapRow(result.rows[0]) : null;
  }

  /**
   * 删除项目
   */
  static async delete(projectId: number, userId: number): Promise<boolean> {
    const query = `
      DELETE FROM storyboard_projects
      WHERE id = $1 AND user_id = $2
    `;

    const result = await pool.query(query, [projectId, userId]);
    return (result.rowCount || 0) > 0;
  }

  /**
   * 统计用户的项目数量
   */
  static async countByUser(userId: number): Promise<number> {
    const query = `
      SELECT COUNT(*) as count
      FROM storyboard_projects
      WHERE user_id = $1
    `;

    const result = await pool.query(query, [userId]);
    return parseInt(result.rows[0].count);
  }

  /**
   * 更新项目进度
   */
  static async updateProgress(
    projectId: number,
    userId: number,
    stage: string,
    episode?: string,
    incrementCompleted?: boolean
  ): Promise<StoryboardProject | null> {
    const updates: Partial<StoryboardProject> = {
      current_stage: stage as any
    };

    if (episode) {
      updates.current_episode = episode;
    }

    if (incrementCompleted) {
      const project = await this.findById(projectId, userId);
      if (project) {
        updates.completed_episodes = project.completed_episodes + 1;
      }
    }

    return this.update(projectId, userId, updates);
  }

  /**
   * 映射数据库行到类型对象
   */
  private static mapRow(row: any): StoryboardProject {
    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      description: row.description,
      visual_style: row.visual_style,
      target_medium: row.target_medium,
      total_episodes: row.total_episodes,
      completed_episodes: row.completed_episodes,
      current_episode: row.current_episode,
      current_stage: row.current_stage,
      script_files_json: row.script_files_json,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}
