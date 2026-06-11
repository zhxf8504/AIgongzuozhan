/**
 * 内部同步 API - 供分销后台调用，同步模型价格和分销商数据到工作站
 *
 * 安全机制：校验 X-Internal-Key header + 仅接受内网请求
 */
import { Router, Request, Response } from 'express';
import pool from '../database/pool';

const router = Router();

// 安全中间件：校验内部密钥
function validateInternalKey(req: Request, res: Response, next: Function) {
  const secret = process.env.INTERNAL_SYNC_SECRET;
  if (!secret) {
    console.error('❌ INTERNAL_SYNC_SECRET 未配置');
    return res.status(500).json({ success: false, error: '同步密钥未配置' });
  }

  const provided = req.headers['x-internal-key'];
  if (provided !== secret) {
    console.warn(`⚠️ 内部同步请求被拒绝: IP=${req.ip}, key=${provided ? '无效' : '缺失'}`);
    return res.status(403).json({ success: false, error: '未授权' });
  }

  next();
}

router.use(validateInternalKey);

/**
 * POST /api/internal/sync/model-prices
 * 批量 upsert 全局模型价格
 * Body: { prices: [{ model_id, model_name, base_points, float_up, float_down, enabled, sort_order }] }
 */
router.post('/model-prices', async (req: Request, res: Response) => {
  try {
    const { prices } = req.body;
    if (!Array.isArray(prices) || prices.length === 0) {
      return res.status(400).json({ success: false, error: '缺少 prices 数组' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const p of prices) {
        await client.query(`
          INSERT INTO model_prices (model_id, model_name, base_points, float_up, float_down, enabled, sort_order, synced_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
          ON CONFLICT (model_id) DO UPDATE SET
            model_name = EXCLUDED.model_name,
            base_points = EXCLUDED.base_points,
            float_up = EXCLUDED.float_up,
            float_down = EXCLUDED.float_down,
            enabled = EXCLUDED.enabled,
            sort_order = EXCLUDED.sort_order,
            synced_at = NOW(),
            updated_at = NOW()
        `, [
          p.model_id,
          p.model_name,
          p.base_points,
          p.float_up ?? 30,
          p.float_down ?? 10,
          p.enabled ?? true,
          p.sort_order ?? 0,
        ]);
      }

      await client.query('COMMIT');
      console.log(`✅ 同步模型价格成功: ${prices.length} 条`);
      res.json({ success: true, synced: prices.length });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('❌ 同步模型价格失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/agent-prices
 * Upsert 某分销商的自定义价格
 * Body: { agent_id, rules: [{ model_id, current_points_price }] }
 */
router.post('/agent-prices', async (req: Request, res: Response) => {
  try {
    const { agent_id, rules } = req.body;
    if (!agent_id || !Array.isArray(rules)) {
      return res.status(400).json({ success: false, error: '缺少 agent_id 或 rules' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const rule of rules) {
        await client.query(`
          INSERT INTO agent_price_overrides (agent_id, model_id, current_points_price, synced_at)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (agent_id, model_id) DO UPDATE SET
            current_points_price = EXCLUDED.current_points_price,
            synced_at = NOW()
        `, [agent_id, rule.model_id, rule.current_points_price]);
      }

      await client.query('COMMIT');
      console.log(`✅ 同步分销商价格成功: agent=${agent_id}, ${rules.length} 条规则`);
      res.json({ success: true, agent_id, synced: rules.length });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('❌ 同步分销商价格失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/agents
 * Upsert 分销商信息
 * Body: { agents: [{ agent_id, agent_name, status }] }
 */
router.post('/agents', async (req: Request, res: Response) => {
  try {
    const { agents } = req.body;
    if (!Array.isArray(agents) || agents.length === 0) {
      return res.status(400).json({ success: false, error: '缺少 agents 数组' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const a of agents) {
        await client.query(`
          INSERT INTO agents (agent_id, agent_name, status, synced_at)
          VALUES ($1, $2, $3, NOW())
          ON CONFLICT (agent_id) DO UPDATE SET
            agent_name = EXCLUDED.agent_name,
            status = EXCLUDED.status,
            synced_at = NOW()
        `, [a.agent_id, a.agent_name || '', a.status || 'approved']);
      }

      await client.query('COMMIT');
      console.log(`✅ 同步分销商信息成功: ${agents.length} 条`);
      res.json({ success: true, synced: agents.length });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('❌ 同步分销商信息失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/users/query
 * 分销后台「用户管理」实时直查工作站真实用户（方案A：单一数据源）
 *
 * Body:
 *   - agentIds?: string[]  分销商子域名前缀数组（分销商视角，限定下属用户）；
 *                          传 null/undefined = 超管视角，查全部已绑定用户
 *   - page, pageSize       分页
 *   - keyword?: string     按 email/phone 模糊搜索
 *   - startDate, endDate?  注册时间范围
 *
 * 返回：{ success, total, page, pageSize, records: [...] }
 * records 字段：id, username(email前缀兜底), email, phone, agentId(前缀),
 *               pointsBalance, totalRecharge, totalConsumption, rechargeCount, createdAt
 */
router.post('/users/query', async (req: Request, res: Response) => {
  try {
    const {
      agentIds,
      page = 1,
      pageSize = 20,
      keyword,
      startDate,
      endDate,
    } = req.body || {};

    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    // 数据隔离：分销商只看自己+下级（传前缀数组）；超管看全部已绑定
    if (Array.isArray(agentIds)) {
      if (agentIds.length === 0) {
        // 空数组 = 无可见分销商，直接返回空
        return res.json({ success: true, total: 0, page, pageSize, records: [] });
      }
      conditions.push(`u.agent_id = ANY($${idx}::varchar[])`);
      params.push(agentIds);
      idx++;
    } else {
      // 超管：仅看已绑定到任意分销商的用户
      conditions.push(`u.agent_id IS NOT NULL`);
    }

    if (keyword) {
      conditions.push(`(u.email ILIKE $${idx} OR u.phone ILIKE $${idx})`);
      params.push(`%${keyword}%`);
      idx++;
    }

    if (startDate) {
      conditions.push(`u.created_at >= $${idx}`);
      params.push(startDate);
      idx++;
    }
    if (endDate) {
      conditions.push(`u.created_at <= $${idx}`);
      params.push(endDate);
      idx++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // 总数
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM users u ${whereClause}`,
      params
    );
    const total = countResult.rows[0]?.total || 0;

    // 分页数据：JOIN user_points 取余额/累计消费；子查询统计充值金额和充值笔数（只统计真实充值）
    const offset = (Number(page) - 1) * Number(pageSize);
    const dataParams = [...params, Number(pageSize), offset];
    const dataResult = await pool.query(
      `SELECT
         u.id,
         u.email,
         u.phone,
         u.agent_id,
         u.created_at,
         u.updated_at,
         COALESCE(up.balance, 0)              AS points_balance,
         COALESCE(up.total_consumed, 0)       AS total_consumption,
         COALESCE(ro.total_recharge_amount, 0) AS total_recharge,
         COALESCE(ro.recharge_count, 0)       AS recharge_count
       FROM users u
       LEFT JOIN user_points up ON up.user_id = u.id
       LEFT JOIN (
         SELECT 
           user_id, 
           COUNT(*)::int AS recharge_count,
           COALESCE(SUM(amount), 0)::numeric AS total_recharge_amount
         FROM recharge_orders
         WHERE status = 'paid'
         GROUP BY user_id
       ) ro ON ro.user_id = u.id
       ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      dataParams
    );

    const records = dataResult.rows.map((r: any) => ({
      id: r.id,
      // 工作站 users 无 username，用 email 前缀兜底，再退到 phone
      username: r.email ? String(r.email).split('@')[0] : (r.phone || `用户${r.id}`),
      email: r.email,
      phone: r.phone,
      agentId: r.agent_id, // 子域名前缀，分销后台据此反查分销商名称
      pointsBalance: r.points_balance,
      totalRecharge: Number(r.total_recharge),
      totalConsumption: Number(r.total_consumption),
      rechargeCount: r.recharge_count,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({ success: true, total, page: Number(page), pageSize: Number(pageSize), records });
  } catch (error: any) {
    console.error('❌ 查询工作站用户失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * DELETE /api/internal/sync/model-prices/:modelId
 * 删除模型价格（超管在分销后台删除模型时调用）
 */
router.delete('/model-prices/:modelId', async (req: Request, res: Response) => {
  try {
    const { modelId } = req.params;
    await pool.query('DELETE FROM model_prices WHERE model_id = $1', [modelId]);
    await pool.query('DELETE FROM agent_price_overrides WHERE model_id = $1', [modelId]);
    console.log(`✅ 删除模型价格: ${modelId}`);
    res.json({ success: true, deleted: modelId });
  } catch (error: any) {
    console.error('❌ 删除模型价格失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * DELETE /api/internal/sync/agents/:agentId
 * 删除分销商（超管在分销后台删除分销商时调用）
 * - 删 agents 表记录
 * - 删该分销商的 agent_price_overrides 自定义价
 * - 解绑 users.agent_id（置 NULL，用户回归主站直营）
 */
router.delete('/agents/:agentId', async (req: Request, res: Response) => {
  try {
    const { agentId } = req.params;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE users SET agent_id = NULL WHERE agent_id = $1', [agentId]);
      await client.query('DELETE FROM agent_price_overrides WHERE agent_id = $1', [agentId]);
      await client.query('DELETE FROM agents WHERE agent_id = $1', [agentId]);
      await client.query('COMMIT');
      console.log(`✅ 删除分销商: ${agentId}（已解绑用户、清除自定义价）`);
      res.json({ success: true, deleted: agentId });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (error: any) {
    console.error('❌ 删除分销商失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/stats/consumption
 * 获取消耗统计（超管/全局）
 * Body: { type: 'total' | 'recent' }
 *   - total: 返回所有用户的 total_consumed 总和
 *   - recent: 返回最近7天的消费点数（从 points_records 中 consume 类型统计）
 */
router.post('/stats/consumption', async (req: Request, res: Response) => {
  try {
    const { type } = req.body || {};

    if (type === 'recent') {
      // 最近7天消耗点数（consume 类型的绝对值总和）
      const result = await pool.query(
        `SELECT COALESCE(SUM(ABS(amount)), 0)::bigint AS recent_points
         FROM points_records
         WHERE type = 'consume'
           AND created_at >= NOW() - INTERVAL '7 days'`
      );
      return res.json({ success: true, recentPoints: Number(result.rows[0]?.recent_points || 0) });
    }

    // 默认：总消耗
    const result = await pool.query(
      `SELECT COALESCE(SUM(total_consumed), 0)::bigint AS total_points
       FROM user_points`
    );
    res.json({ success: true, totalPoints: Number(result.rows[0]?.total_points || 0) });
  } catch (error: any) {
    console.error('❌ 获取消耗统计失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/stats/consumption/by-agents
 * 按分销商子域名前缀获取消耗统计
 * Body: { agentIds: string[], type: 'total' | 'recent' }
 */
router.post('/stats/consumption/by-agents', async (req: Request, res: Response) => {
  try {
    const { agentIds, type } = req.body || {};

    if (!Array.isArray(agentIds) || agentIds.length === 0) {
      return res.json({ success: true, totalPoints: 0, recentPoints: 0 });
    }

    if (type === 'recent') {
      // 最近7天这些分销商下用户的消耗
      const result = await pool.query(
        `SELECT COALESCE(SUM(ABS(pr.amount)), 0)::bigint AS recent_points
         FROM points_records pr
         JOIN users u ON pr.user_id = u.id
         WHERE pr.type = 'consume'
           AND u.agent_id = ANY($1::varchar[])
           AND pr.created_at >= NOW() - INTERVAL '7 days'`,
        [agentIds]
      );
      return res.json({ success: true, recentPoints: Number(result.rows[0]?.recent_points || 0) });
    }

    // 这些分销商下用户的总消耗
    const result = await pool.query(
      `SELECT COALESCE(SUM(up.total_consumed), 0)::bigint AS total_points
       FROM user_points up
       JOIN users u ON up.user_id = u.id
       WHERE u.agent_id = ANY($1::varchar[])`,
      [agentIds]
    );
    res.json({ success: true, totalPoints: Number(result.rows[0]?.total_points || 0) });
  } catch (error: any) {
    console.error('❌ 按分销商获取消耗统计失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/stats/recharge
 * 获取充值统计（超管/全局）
 * Body: { type: 'total' }
 *   - total: 返回总充值金额（元）和充值笔数
 */
router.post('/stats/recharge', async (req: Request, res: Response) => {
  try {
    // 总充值金额（元）
    const amountResult = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) AS total_amount
       FROM recharge_orders
       WHERE status = 'paid'`
    );
    
    // 充值笔数
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS recharge_count
       FROM recharge_orders
       WHERE status = 'paid'`
    );

    // 注意：totalAmount 单位是元，backend-admin 会将其乘以100转为分
    res.json({
      success: true,
      totalAmountYuan: parseFloat(amountResult.rows[0]?.total_amount || 0),
      rechargeCount: Number(countResult.rows[0]?.recharge_count || 0),
    });
  } catch (error: any) {
    console.error('❌ 获取充值统计失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

/**
 * POST /api/internal/sync/stats/recharge/by-agents
 * 按分销商子域名前缀获取充值统计
 * Body: { agentIds: string[] }
 */
router.post('/stats/recharge/by-agents', async (req: Request, res: Response) => {
  try {
    const { agentIds } = req.body || {};

    if (!Array.isArray(agentIds) || agentIds.length === 0) {
      return res.json({ success: true, totalAmountYuan: 0, rechargeCount: 0 });
    }

    // 这些分销商下用户的总充值金额（元）和笔数
    const result = await pool.query(
      `SELECT 
         COALESCE(SUM(ro.amount), 0) AS total_amount,
         COUNT(*)::int AS recharge_count
       FROM recharge_orders ro
       JOIN users u ON ro.user_id = u.id
       WHERE u.agent_id = ANY($1::varchar[])
         AND ro.status = 'paid'`,
      [agentIds]
    );

    res.json({
      success: true,
      totalAmountYuan: parseFloat(result.rows[0]?.total_amount || 0),
      rechargeCount: Number(result.rows[0]?.recharge_count || 0),
    });
  } catch (error: any) {
    console.error('❌ 按分销商获取充值统计失败:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
