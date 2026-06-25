/**
 * 节点价目表 - 后端单一事实源
 * 前端通过 pricingService 获取动态价格，后端在此反算校验
 */

export const PRICE_TABLE: Record<string, number> = {
  CHARACTER: 50,
  SCENE: 80,
  ITEM: 30,
  BLEND: 60,
  STORYBOARD: 100,
  SUPER_RES: 150,
  VIDEO_SD2: 300,
  DETAIL_REFINE: 200,
  MULTI_ANGLE: 200,
  SEEDANCE_MULTIMODAL: 500,
  ZIYOU_VIDEO: 400,
};

export function getPrice(nodeType: string, params?: Record<string, any>): number {
  const base = PRICE_TABLE[nodeType];
  if (!base) throw new Error(`unknown nodeType: ${nodeType}`);

  // 动态加价（如 SUPER_RES 倍率）
  if (nodeType === 'SUPER_RES' && params?.scale) {
    return base * params.scale;
  }
  return base;
}

export function validateNodeNodeType(nodeType: string): boolean {
  return nodeType in PRICE_TABLE;
}
