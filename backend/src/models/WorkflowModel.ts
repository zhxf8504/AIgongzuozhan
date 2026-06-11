/**
 * WorkflowModel - 工作流数据访问层
 * 用于解决localStorage配额超限问题，实现后端存储
 * 创建日期：2026-01-22
 */

import pool from '../database/pool';

// 工作流类型定义
export interface Workflow {
  id: string;                          // UUID
  user_id: number;                     // 用户ID
  name: string;                        // 工作流名称
  description?: string;                // 工作流描述
  nodes_data: any[];                   // 节点数据（JSONB）
  connections_data: any[];             // 连接数据（JSONB）
  thumbnail?: string;                  // 缩略图URL
  node_count: number;                  // 节点数量
  data_size: number;                   // 数据大小（字节）
  created_at: Date;                    // 创建时间
  updated_at: Date;                    // 更新时间
}

// 工作流列表项（不包含完整数据）
export interface WorkflowListItem {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  thumbnail?: string;
  node_count: number;
  data_size: number;
  created_at: Date;
  updated_at: Date;
}

// 创建工作流的参数
export interface CreateWorkflowParams {
  user_id: number;
  name: string;
  description?: string;
  nodes_data: any[];
  connections_data: any[];
  thumbnail?: string;
}

// 更新工作流的参数
export interface UpdateWorkflowParams {
  name?: string;
  description?: string;
  nodes_data?: any[];
  connections_data?: any[];
  thumbnail?: string;
}

export class WorkflowModel {
  /**
   * 创建工作流
   */
  static async create(params: CreateWorkflowParams): Promise<Workflow> {
    const {
      user_id,
      name,
      description,
      nodes_data,
      connections_data,
      thumbnail
    } = params;

    // 计算节点数量
    const node_count = nodes_data.length;

    // 计算数据大小（字节）
    const dataStr = JSON.stringify({ nodes_data, connections_data });
    const data_size = Buffer.byteLength(dataStr, 'utf8');

    const result = await pool.query(
      `INSERT INTO workflows (user_id, name, description, nodes_data, connections_data, thumbnail, node_count, data_size)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [user_id, name, description || null, JSON.stringify(nodes_data), JSON.stringify(connections_data), thumbnail || null, node_count, data_size]
    );

    return WorkflowModel.parseRow(result.rows[0]);
  }

  /**
   * 根据ID查询工作流（包含完整数据）
   */
  static async findById(id: string, user_id?: number): Promise<Workflow | null> {
    let query = 'SELECT * FROM workflows WHERE id = $1';
    const params: any[] = [id];

    // 如果提供了user_id，添加用户验证（防止越权访问）
    if (user_id !== undefined) {
      query += ' AND user_id = $2';
      params.push(user_id);
    }

    const result = await pool.query(query, params);
    return result.rows[0] ? WorkflowModel.parseRow(result.rows[0]) : null;
  }

  /**
   * 查询用户的工作流列表（不包含完整数据，只返回元数据）
   */
  static async listByUser(
    user_id: number,
    limit: number = 50,
    offset: number = 0
  ): Promise<WorkflowListItem[]> {
    const result = await pool.query(
      `SELECT id, user_id, name, description, thumbnail, node_count, data_size, created_at, updated_at
       FROM workflows
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [user_id, limit, offset]
    );

    return result.rows.map(row => WorkflowModel.parseListItem(row));
  }

  /**
   * 搜索用户的工作流（按名称模糊搜索）
   */
  static async search(
    user_id: number,
    keyword: string,
    limit: number = 50,
    offset: number = 0
  ): Promise<WorkflowListItem[]> {
    const result = await pool.query(
      `SELECT id, user_id, name, description, thumbnail, node_count, data_size, created_at, updated_at
       FROM workflows
       WHERE user_id = $1 AND to_tsvector('simple', name) @@ to_tsquery('simple', $2)
       ORDER BY created_at DESC
       LIMIT $3 OFFSET $4`,
      [user_id, keyword, limit, offset]
    );

    return result.rows.map(row => WorkflowModel.parseListItem(row));
  }

  /**
   * 更新工作流
   */
  static async update(
    id: string,
    user_id: number,
    params: UpdateWorkflowParams
  ): Promise<Workflow | null> {
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    if (params.name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(params.name);
    }

    if (params.description !== undefined) {
      updates.push(`description = $${paramIndex++}`);
      values.push(params.description);
    }

    if (params.nodes_data !== undefined) {
      updates.push(`nodes_data = $${paramIndex++}`);
      values.push(JSON.stringify(params.nodes_data));

      // 更新节点数量
      updates.push(`node_count = $${paramIndex++}`);
      values.push(params.nodes_data.length);
    }

    if (params.connections_data !== undefined) {
      updates.push(`connections_data = $${paramIndex++}`);
      values.push(JSON.stringify(params.connections_data));
    }

    // 如果更新了nodes_data或connections_data，重新计算数据大小
    if (params.nodes_data !== undefined || params.connections_data !== undefined) {
      // 获取当前数据
      const current = await WorkflowModel.findById(id, user_id);
      if (!current) return null;

      const nodes = params.nodes_data !== undefined ? params.nodes_data : current.nodes_data;
      const connections = params.connections_data !== undefined ? params.connections_data : current.connections_data;

      const dataStr = JSON.stringify({ nodes_data: nodes, connections_data: connections });
      const data_size = Buffer.byteLength(dataStr, 'utf8');

      updates.push(`data_size = $${paramIndex++}`);
      values.push(data_size);
    }

    if (params.thumbnail !== undefined) {
      updates.push(`thumbnail = $${paramIndex++}`);
      values.push(params.thumbnail);
    }

    if (updates.length === 0) {
      // 没有需要更新的字段，直接返回当前数据
      return WorkflowModel.findById(id, user_id);
    }

    // 添加WHERE条件参数
    values.push(id, user_id);

    const query = `
      UPDATE workflows
      SET ${updates.join(', ')}
      WHERE id = $${paramIndex++} AND user_id = $${paramIndex++}
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0] ? WorkflowModel.parseRow(result.rows[0]) : null;
  }

  /**
   * 删除工作流
   */
  static async delete(id: string, user_id: number): Promise<boolean> {
    const result = await pool.query(
      'DELETE FROM workflows WHERE id = $1 AND user_id = $2 RETURNING id',
      [id, user_id]
    );
    return result.rowCount !== null && result.rowCount > 0;
  }

  /**
   * 统计用户的工作流数量
   */
  static async countByUser(user_id: number): Promise<number> {
    const result = await pool.query(
      'SELECT COUNT(*) FROM workflows WHERE user_id = $1',
      [user_id]
    );
    return parseInt(result.rows[0].count);
  }

  /**
   * 统计用户的总数据大小
   */
  static async sumSizeByUser(user_id: number): Promise<number> {
    const result = await pool.query(
      'SELECT COALESCE(SUM(data_size), 0) as total_size FROM workflows WHERE user_id = $1',
      [user_id]
    );
    return parseInt(result.rows[0].total_size);
  }

  /**
   * 解析数据库行为Workflow对象
   */
  private static parseRow(row: any): Workflow {
    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      description: row.description,
      nodes_data: typeof row.nodes_data === 'string' ? JSON.parse(row.nodes_data) : row.nodes_data,
      connections_data: typeof row.connections_data === 'string' ? JSON.parse(row.connections_data) : row.connections_data,
      thumbnail: row.thumbnail,
      node_count: row.node_count,
      data_size: row.data_size,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }

  /**
   * 解析数据库行为WorkflowListItem对象
   */
  private static parseListItem(row: any): WorkflowListItem {
    return {
      id: row.id,
      user_id: row.user_id,
      name: row.name,
      description: row.description,
      thumbnail: row.thumbnail,
      node_count: row.node_count,
      data_size: row.data_size,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  }
}
