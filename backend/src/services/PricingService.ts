/**
 * PricingService - 定价查询服务
 *
 * 带内存缓存（60秒TTL），查询优先级：
 * 1. agent_price_overrides（分销商自定义价）
 * 2. model_prices（全局基础价）
 * 3. LEGACY_PRICES（硬编码兜底，过渡期使用）
 */
import pool from '../database/pool';

// 硬编码兜底价格（与当前线上一致，确保在价格表为空时系统正常）
const LEGACY_PRICES: Record<string, number> = {
  'gpt-image-2': 50,
  'gemini-3-pro-image-preview': 50,
  'gpt-4o-image-vip': 50,
  'doubao-seedream-5-0-260128': 50,
  'veo3.1-pro': 400,
  'veo-3.1-fast': 300,
  'grok-video-3-10s': 400,
  'doubao-seedance-1-5-pro': 400,
  'doubao-seedance-1-0-pro-fast': 300,
  'MiniMax-Hailuo-02': 400,
  'MiniMax-Hailuo-2.3': 400,
  'doubao-seedance-2-0-260128': 200,
  'doubao-seedance-2-0-fast-260128': 160,
  'sd2-720p-fast': 90,
  'sd2-720p': 100,
  'sd2-1080p-fast': 150,
  'sd2-1080p': 200,
  'super_res': 100,
  'detail_refine': 100,
  'multi_angle': 50,
  'blend': 60,
  'director_analysis': 20,
  'art_design': 20,
  'seedance_prompts': 20,
  'storyboard_grid': 100,
  'inspiration_chat': 40,
  'storyboard_generate': 50,
  'storyboard_expand': 1,
};

// 缓存结构
interface PriceCache {
  basePrices: Map<string, number>;  // model_id -> base_points
  agentPrices: Map<string, Map<string, number>>;  // agent_id -> (model_id -> price)
  lastRefresh: number;
}

const CACHE_TTL = 60000; // 60秒
let cache: PriceCache = {
  basePrices: new Map(),
  agentPrices: new Map(),
  lastRefresh: 0,
};

export class PricingService {
  /**
   * 获取某模型对某用户的实际扣费点数
   * @param modelId 模型标识
   * @param agentId 用户所属分销商（可选）
   */
  static async getPrice(modelId: string, agentId?: string | null): Promise<number> {
    await this.refreshCacheIfNeeded();

    // 1. 分销商自定义价
    if (agentId) {
      const agentMap = cache.agentPrices.get(agentId);
      if (agentMap && agentMap.has(modelId)) {
        return agentMap.get(modelId)!;
      }
    }

    // 2. 全局基础价
    if (cache.basePrices.has(modelId)) {
      return cache.basePrices.get(modelId)!;
    }

    // 3. 兜底硬编码
    return LEGACY_PRICES[modelId] ?? 50;
  }

  /**
   * 获取用户所有模型的有效价格列表（前端展示用）
   */
  static async getAllPrices(agentId?: string | null): Promise<Array<{ modelId: string; modelName: string; points: number }>> {
    await this.refreshCacheIfNeeded();

    const result: Array<{ modelId: string; modelName: string; points: number }> = [];

    // 从数据库 model_prices 获取全部启用的模型
    const { rows } = await pool.query(
      'SELECT model_id, model_name, base_points FROM model_prices WHERE enabled = true ORDER BY sort_order'
    );

    for (const row of rows) {
      let price = row.base_points;

      // 如果有分销商自定义价，优先使用
      if (agentId) {
        const agentMap = cache.agentPrices.get(agentId);
        if (agentMap && agentMap.has(row.model_id)) {
          price = agentMap.get(row.model_id)!;
        }
      }

      result.push({
        modelId: row.model_id,
        modelName: row.model_name,
        points: price,
      });
    }

    return result;
  }

  /**
   * 刷新缓存（超过TTL时）
   */
  private static async refreshCacheIfNeeded(): Promise<void> {
    const now = Date.now();
    if (now - cache.lastRefresh < CACHE_TTL) return;

    try {
      // 查询基础价格
      const { rows: baseRows } = await pool.query(
        'SELECT model_id, base_points FROM model_prices WHERE enabled = true'
      );
      const basePrices = new Map<string, number>();
      for (const row of baseRows) {
        basePrices.set(row.model_id, row.base_points);
      }

      // 查询所有分销商自定义价格
      const { rows: agentRows } = await pool.query(
        'SELECT agent_id, model_id, current_points_price FROM agent_price_overrides'
      );
      const agentPrices = new Map<string, Map<string, number>>();
      for (const row of agentRows) {
        if (!agentPrices.has(row.agent_id)) {
          agentPrices.set(row.agent_id, new Map());
        }
        agentPrices.get(row.agent_id)!.set(row.model_id, row.current_points_price);
      }

      cache = { basePrices, agentPrices, lastRefresh: now };
    } catch (error) {
      console.error('⚠️ PricingService 缓存刷新失败，使用旧缓存:', error);
      // 不更新 lastRefresh，下次请求会重试
    }
  }

  /**
   * 强制刷新缓存（同步API调用后使用）
   */
  static invalidateCache(): void {
    cache.lastRefresh = 0;
  }
}
