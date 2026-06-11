/**
 * 前端动态价格服务
 * 从后端 /api/pricing/my-prices 获取当前用户的模型价格表
 * 带 30 秒内存缓存，失败时使用 LEGACY 兜底价格
 */

// 前端兜底价格（与后端 PricingService.LEGACY_PRICES 一致）
const LEGACY_PRICES: Record<string, number> = {
  'gpt-image-2': 50,
  'gemini-3-pro-image-preview': 50,
  'gpt-4o-image-vip': 50,
  'doubao-seedream-5-0-260128': 50,
  'blend': 60,
  'super_res': 100,
  'detail_refine': 100,
  'multi_angle': 50,
  'storyboard_expand': 1,
  'inspiration_chat': 40,
  'director_analysis': 20,
  'art_design': 20,
  'seedance_prompts': 20,
  'storyboard_grid': 100,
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
  'sd2-720p': 90,
};

// 价格缓存
let cachedPrices: Map<string, number> | null = null;
let cacheTime = 0;
const CACHE_TTL = 30000; // 前端缓存 30 秒

/**
 * 获取当前用户的完整价格表（带缓存）
 */
export async function fetchUserPrices(): Promise<Map<string, number>> {
  const now = Date.now();
  if (cachedPrices && (now - cacheTime) < CACHE_TTL) {
    return cachedPrices;
  }

  try {
    const token = localStorage.getItem('dazzling_star_token');
    if (!token) {
      console.warn('[定价] 未登录，使用兜底价格');
      return new Map();
    }

    const res = await fetch('/api/pricing/my-prices', {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success && Array.isArray(data.data)) {
      cachedPrices = new Map();
      for (const item of data.data) {
        cachedPrices.set(item.model_id || item.modelId, item.points || item.current_points_price || item.base_points);
      }
      cacheTime = now;
      console.log('[定价] 价格表已加载:', cachedPrices.size, '个模型');
      return cachedPrices;
    }
  } catch (err) {
    console.error('[定价] 获取价格失败:', err);
  }

  // 失败时返回空 Map（使用 LEGACY 兜底）
  return new Map();
}

/**
 * 获取指定模型的动态价格
 * @param modelId 模型标识
 * @returns 点数价格
 */
export async function getDynamicPrice(modelId: string): Promise<number> {
  const prices = await fetchUserPrices();
  return prices.get(modelId) ?? LEGACY_PRICES[modelId] ?? 50;
}

/**
 * 同步获取价格（从缓存中取，不发请求）
 * 适用于渲染时不想 await 的场景
 */
export function getDynamicPriceSync(modelId: string): number {
  if (cachedPrices) {
    return cachedPrices.get(modelId) ?? LEGACY_PRICES[modelId] ?? 50;
  }
  return LEGACY_PRICES[modelId] ?? 50;
}

/**
 * 手动刷新价格缓存
 */
export function invalidatePriceCache(): void {
  cachedPrices = null;
  cacheTime = 0;
}
