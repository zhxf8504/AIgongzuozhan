import pool from '../database/pool';

export interface GenerationTask {
  id: number;
  task_id: string;
  user_id: number;
  type: 'image' | 'video';
  engine: string;
  status: 'processing' | 'completed' | 'failed';
  prompt?: string;
  request_params?: any;
  result_url?: string;
  error_message?: string;
  created_at: Date;
  updated_at: Date;
  completed_at?: Date;
}

export class TaskModel {
  /**
   * 创建新任务
   */
  static async create(
    taskId: string,
    userId: number,
    type: 'image' | 'video',
    engine: string,
    prompt: string,
    requestParams: any
  ): Promise<GenerationTask> {
    const result = await pool.query(
      `INSERT INTO generation_tasks (task_id, user_id, type, engine, status, prompt, request_params)
       VALUES ($1, $2, $3, $4, 'processing', $5, $6)
       RETURNING *`,
      [taskId, userId, type, engine, prompt, JSON.stringify(requestParams)]
    );
    return result.rows[0];
  }

  /**
   * 根据 taskId 查询任务
   */
  static async findByTaskId(taskId: string): Promise<GenerationTask | null> {
    const result = await pool.query(
      'SELECT * FROM generation_tasks WHERE task_id = $1',
      [taskId]
    );
    return result.rows[0] || null;
  }

  /**
   * 更新任务为完成状态
   */
  static async markCompleted(taskId: string, resultUrl: string): Promise<void> {
    await pool.query(
      `UPDATE generation_tasks
       SET status = 'completed', result_url = $1, completed_at = CURRENT_TIMESTAMP
       WHERE task_id = $2`,
      [resultUrl, taskId]
    );
  }

  /**
   * 更新任务为失败状态
   */
  static async markFailed(taskId: string, errorMessage: string): Promise<void> {
    await pool.query(
      `UPDATE generation_tasks
       SET status = 'failed', error_message = $1, completed_at = CURRENT_TIMESTAMP
       WHERE task_id = $2`,
      [errorMessage, taskId]
    );
  }

  /**
   * 获取用户的任务列表
   */
  static async listByUser(
    userId: number,
    limit: number = 20,
    offset: number = 0
  ): Promise<GenerationTask[]> {
    const result = await pool.query(
      `SELECT * FROM generation_tasks
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, offset]
    );
    return result.rows;
  }

  /**
   * 清理旧的已完成任务（可选）
   */
  static async cleanupOldTasks(daysOld: number = 7): Promise<number> {
    const result = await pool.query(
      `DELETE FROM generation_tasks
       WHERE status IN ('completed', 'failed')
       AND completed_at < NOW() - INTERVAL '${daysOld} days'
       RETURNING id`
    );
    return result.rowCount || 0;
  }
}
