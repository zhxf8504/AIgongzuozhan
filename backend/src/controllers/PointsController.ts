import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { PointsModel } from '../models/PointsModel';
import { getPrice, validateNodeNodeType } from '../config/priceTable';
import { PricingService } from '../services/PricingService';
import pool from '../database/pool';

export class PointsController {
  /**
   * 获取用户点数余额和统计
   * GET /api/points/balance
   */
  static async getBalance(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const stats = await PointsModel.getStats(req.user.userId);

      if (!stats) {
        return res.status(404).json({ error: 'Points account not found' });
      }

      return res.status(200).json({
        balance: stats.balance,
        totalRecharged: stats.total_recharged,
        totalConsumed: stats.total_consumed,
        updatedAt: stats.updated_at,
      });
    } catch (error) {
      console.error('Get balance error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取点数流水记录
   * GET /api/points/records
   */
  static async getRecords(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;

      const records = await PointsModel.getRecords(req.user.userId, limit, offset);

      return res.status(200).json({
        records: records.map((r) => ({
          id: r.id,
          type: r.type,
          amount: r.amount,
          balanceAfter: r.balance_after,
          description: r.description,
          relatedId: r.related_id,
          createdAt: r.created_at,
        })),
        pagination: {
          limit,
          offset,
          count: records.length,
        },
      });
    } catch (error) {
      console.error('Get records error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 消耗点数（生成图片/视频时调用）
   * POST /api/points/consume
   */
  static async consume(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      console.log('🔍 Consume points - userId:', req.user.userId, 'type:', typeof req.user.userId);

      if (!req.user.userId || req.user.userId <= 0) {
        console.log('❌ Invalid userId detected:', req.user.userId);
        return res.status(401).json({
          error: 'Invalid user session. Please log out and log in again.',
          code: 'INVALID_USER_ID'
        });
      }

      const { amount, description, relatedId, nodeType, params, expectedAmount, modelId, quantity } = req.body;

      // 金额计算优先级：
      // 1) modelId 存在 → 用真实计费系统 PricingService 按 modelId×quantity 重算（安全路径）
      // 2) nodeType 存在 → 旧 priceTable 反算（兼容保留）
      // 3) 都没有 → 信任前端 amount（当前线上行为，过渡兼容）
      let serverAmount: number;
      if (modelId && typeof modelId === 'string') {
        const qty = quantity === undefined ? 1 : Number(quantity);
        if (!Number.isInteger(qty) || qty <= 0) {
          return res.status(400).json({ error: 'Invalid quantity' });
        }

        let unitPrice: number;
        try {
          unitPrice = await PricingService.getPrice(modelId, req.user.agentId);
        } catch (e) {
          return res.status(400).json({ error: 'Invalid modelId' });
        }
        serverAmount = unitPrice * qty;

        // 前端传了 expectedAmount 时强制校验，防止篒改
        if (expectedAmount !== undefined && Number(expectedAmount) !== serverAmount) {
          return res.status(400).json({
            error: 'Price mismatch',
            expected: serverAmount,
            actual: expectedAmount,
            modelId,
            quantity: qty,
          });
        }
      } else if (nodeType && validateNodeNodeType(nodeType)) {
        serverAmount = getPrice(nodeType, params);

        // 如果前端传了 expectedAmount，校验是否一致（可选）
        if (expectedAmount !== undefined && expectedAmount !== serverAmount) {
          return res.status(400).json({
            error: 'Price mismatch',
            expected: serverAmount,
            actual: expectedAmount,
            nodeType,
          });
        }
      } else {
        // 没有 modelId/nodeType 时信任前端传值
        if (!amount || amount <= 0) {
          return res.status(400).json({ error: 'Invalid amount' });
        }
        serverAmount = amount;
      }

      // 检查余额并消耗点数
      const record = await PointsModel.consumePoints(
        req.user.userId,
        serverAmount,
        description,
        relatedId
      );

      return res.status(200).json({
        message: 'Points consumed successfully',
        consumed: serverAmount,
        balanceAfter: record.balance_after,
        recordId: record.id,
      });
    } catch (error: any) {
      if (error.code === 'INSUFFICIENT_BALANCE' || error.message === 'Insufficient points balance') {
        return res.status(402).json({ error: 'Insufficient points balance' });
      }
      console.error('Consume points error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 退回点数（生成失败时补偿）—— v4.5 已停用
   * POST /api/points/refund
   *
   * v4.5 统一退点：所有退点路径唯一收口于服务端（锁/事务/幂等/
   *   source_consume_record_id 绑定）。本「客户端自助按金额退点」接口无 taskId /
   *   sourceType / 消费流水绑定，无法满足统一服务的幂等与金额校验，已停用以杜绝
   *   重复退 / 任意退风险。
   *
   * 各场景失败退点现由服务端异步收口：
   *   - 任务表场景（storyboard / inspiration / 云端渲染）：generation_tasks /
   *     render_tasks + SyncRefundChecker / UnifiedRefundService。
   *   - 图片生成（前端直扣点、不建任务表）：生成成功 -> POST /api/points/settle 结算；
   *     失败 -> 前端只弹窗，由 OrphanConsumeRefundChecker 兜底（超时未结算且未退点即退）。
   */
  static async refund(_req: AuthRequest, res: Response) {
    return res.status(410).json({
      error: 'Endpoint removed',
      code: 'REFUND_ENDPOINT_DEPRECATED',
      message: '客户端自助退点已停用，失败退点由服务端统一异步处理',
    });
  }

  /**
   * 标记消费流水「已成功结算」（生成成功后调用）
   * POST /api/points/settle
   *
   * 配合 OrphanConsumeRefundChecker 兜底退点：
   *   - 图片生成成功后，前端调用本接口把对应 consume 流水 settled_at 置 NOW()。
   *   - 兜底扫描器只退「settled_at IS NULL（未成功结算）且超时未退点」的孤儿扣点，
   *     因此成功结算的扣点不会被误退。
   *
   * 安全：仅允许标记当前用户本人的 consume 流水；幂等（已结算再调用无副作用）。
   * 该接口失败不应影响用户主流程，前端应静默处理。
   */
  static async settle(req: AuthRequest, res: Response) {
    try {
      if (!req.user || !req.user.userId || req.user.userId <= 0) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { consumeRecordId } = req.body;
      const id = Number(consumeRecordId);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid consumeRecordId' });
      }

      const result = await pool.query(
        `UPDATE points_records
         SET settled_at = NOW()
         WHERE id = $1 AND user_id = $2 AND type = 'consume' AND settled_at IS NULL
         RETURNING id`,
        [id, req.user.userId]
      );

      // 已结算 / 不存在 / 非本人 / 非 consume 都按幂等成功返回（不暴露细节、不报错）
      return res.status(200).json({
        message: 'settled',
        settled: result.rows.length > 0,
        consumeRecordId: id,
      });
    } catch (error) {
      console.error('Settle points error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
