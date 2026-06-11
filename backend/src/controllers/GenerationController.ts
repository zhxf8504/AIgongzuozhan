import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import pool from '../database/pool';

export class GenerationController {
  /**
   * 记录生成历史
   * POST /api/generations/record
   */
  static async recordGeneration(req: AuthRequest, res: Response) {
    try {
      const userId = req.user!.userId;
      const { type, engine, model, prompt, result_url, points_consumed, status, error_message } = req.body;

      console.log(`📝 [Generation Record] userId=${userId}, type=${type}, engine=${engine}, points=${points_consumed}`);

      // 验证必填字段
      if (!type || !['image', 'video'].includes(type)) {
        console.log(`❌ [Generation Record] Invalid type: ${type}`);
        return res.status(400).json({ error: 'Invalid generation type' });
      }

      if (points_consumed === undefined || points_consumed < 0) {
        console.log(`❌ [Generation Record] Invalid points_consumed: ${points_consumed}`);
        return res.status(400).json({ error: 'Invalid points_consumed' });
      }

      // 插入生成记录
      const result = await pool.query(
        `INSERT INTO generations (user_id, type, engine, model, prompt, result_url, points_consumed, status, error_message)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id, created_at`,
        [
          userId,
          type,
          engine || null,
          model || null,
          prompt || null,
          result_url || null,
          points_consumed,
          status || 'success',
          error_message || null,
        ]
      );

      console.log(`✅ [Generation Record] Successfully recorded: id=${result.rows[0].id}`);

      return res.status(201).json({
        message: 'Generation recorded successfully',
        id: result.rows[0].id,
        created_at: result.rows[0].created_at,
      });
    } catch (error) {
      console.error('Record generation error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 批量记录生成历史
   * POST /api/generations/record-batch
   */
  static async recordBatch(req: AuthRequest, res: Response) {
    try {
      const userId = req.user!.userId;
      const { generations } = req.body;

      if (!Array.isArray(generations) || generations.length === 0) {
        return res.status(400).json({ error: 'Invalid generations array' });
      }

      // 批量插入
      const values: any[] = [];
      const placeholders: string[] = [];

      generations.forEach((gen, index) => {
        const baseIndex = index * 9;
        placeholders.push(
          `($${baseIndex + 1}, $${baseIndex + 2}, $${baseIndex + 3}, $${baseIndex + 4}, $${baseIndex + 5}, $${baseIndex + 6}, $${baseIndex + 7}, $${baseIndex + 8}, $${baseIndex + 9})`
        );
        values.push(
          userId,
          gen.type,
          gen.engine || null,
          gen.model || null,
          gen.prompt || null,
          gen.result_url || null,
          gen.points_consumed || 0,
          gen.status || 'success',
          gen.error_message || null
        );
      });

      const query = `
        INSERT INTO generations (user_id, type, engine, model, prompt, result_url, points_consumed, status, error_message)
        VALUES ${placeholders.join(', ')}
        RETURNING id
      `;

      const result = await pool.query(query, values);

      return res.status(201).json({
        message: 'Generations recorded successfully',
        count: result.rowCount,
        ids: result.rows.map(r => r.id),
      });
    } catch (error) {
      console.error('Record batch error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取用户的生成历史
   * GET /api/generations/history
   */
  static async getHistory(req: AuthRequest, res: Response) {
    try {
      const userId = req.user!.userId;
      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;
      const type = req.query.type as string | undefined;

      let query = `
        SELECT id, type, engine, model, prompt, result_url, points_consumed, status, error_message, created_at
        FROM generations
        WHERE user_id = $1
      `;
      const params: any[] = [userId];

      if (type && ['image', 'video'].includes(type)) {
        query += ` AND type = $${params.length + 1}`;
        params.push(type);
      }

      query += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`;
      params.push(limit, offset);

      const result = await pool.query(query, params);

      return res.status(200).json({
        generations: result.rows,
        pagination: {
          limit,
          offset,
          count: result.rows.length,
        },
      });
    } catch (error) {
      console.error('Get history error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
