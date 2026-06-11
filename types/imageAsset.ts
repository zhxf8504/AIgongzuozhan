// 图片资产类型定义

import { PositionControlExport } from './positionControl';

export type ImageInput =
  | {
      kind: 'base64';
      mimeType: string;
      data: string;
      previewUrl?: string;
      width?: number;
      height?: number;
      hash?: string;
    }
  | {
      kind: 'url';
      url: string;
      previewUrl?: string;
      width?: number;
      height?: number;
      hash?: string;
    }
  | {
      kind: 'file';
      fileId: string;
      previewUrl?: string;
      width?: number;
      height?: number;
      hash?: string;
    };

export type ImageAsset = {
  id: string;              // imageAssetId，唯一标识
  label: string;           // 如 "图1"、"图2"
  name?: string;
  kind: 'character' | 'scene' | 'position_view' | 'depth_map' | 'prop' | 'reference' | 'style';
  sourceNodeId: string;
  image: ImageInput;
  thumbnailUrl?: string;
  createdAt?: string;
  updatedAt?: string;
  meta?: {
    characterId?: string;
    positionNodeId?: string;
    standInColor?: 'red' | 'green' | 'blue' | 'yellow' | 'purple';
    standInPose?: 'standing' | 'sitting' | 'walking' | 'custom';
  };
};

export type PromptImageMention = {
  id: string;
  type: 'image_mention';
  displayText: string;    // "@图4"
  imageAssetId: string;   // 底层绑定，不以 displayText 为准
  sourceNodeId: string;
  start?: number;
  end?: number;
  role?: 'character' | 'scene' | 'position_view' | 'depth_map' | 'prop' | 'reference' | 'style';
  status?: 'valid' | 'missing' | 'stale';
  snapshotHash?: string;
  snapshotLabel?: string;
  snapshotKind?: ImageAsset['kind'];
  binding?: {
    characterRole?: string;
    standInColor?: 'red' | 'green' | 'blue' | 'yellow' | 'purple';
    standInPose?: 'standing' | 'sitting' | 'walking' | 'custom';
  };
};

export type BlendPromptData = {
  rawText: string;
  mentions: PromptImageMention[];
  resolvedBindings?: BlendResolvedBindings;
};

export type BlendNodeData = {
  nodeType: 'blend';
  prompt: BlendPromptData;
  assetLabelMap: Record<string, string>;
  assetLabelCounter: number;
  positionControl?: {
    currentViewImageAssetId?: string;
    depthMapImageAssetId?: string;
    meta?: PositionControlExport;
  };
  manualBindings?: BlendResolvedBindings;
};

export type BlendResolvedBindings = {
  characters: Array<{
    roleName: string;
    imageAssetId: string;
    mentionText: string;
    bindToStandIn?: {
      color?: 'red' | 'green' | 'blue' | 'yellow' | 'purple';
      pose?: 'standing' | 'sitting' | 'walking' | 'custom';
    };
    resolvedStandIn?: {
      standInId: string;
      standInLabel: string;
      screenBox: { x: number; y: number; width: number; height: number };
      depthRank: number;
      depthValue: number;
      facing: string;
    };
  }>;
  scene?: { imageAssetId: string };
  positionView?: { imageAssetId: string };
  depthMap?: { imageAssetId: string; strict: boolean };
  props?: Array<{ imageAssetId: string }>;
  references?: Array<{ imageAssetId: string }>;
  styles?: Array<{ imageAssetId: string }>;
};

// 增强版溶图请求/响应类型
export type GenerateBlendRequest = {
  prompt: {
    rawText: string;
    mentions: PromptImageMention[];
    resolvedBindings: BlendResolvedBindings;
  };
  images: ImageAsset[];
  positionControl?: {
    currentViewImageAssetId: string;
    depthMapImageAssetId: string;
    meta: any; // PositionControlExport
  };
  userPrompt: string;
  debug?: boolean;
};

export type GenerateBlendResponse = {
  success: boolean;
  image?: string;
  meta?: {
    uploadPlan: Array<{
      inputIndex: number;
      imageAssetId: string;
      userLabel: string;
      kind: ImageAsset['kind'];
      role?: string;
    }>;
    enhancedPrompt?: string;
    warnings?: string[];
  };
  error?: string;
};

// ============================================================
// 溶图 v3 类型（从 types.ts 导出，在此处补充引用以保持兼容）
// ============================================================
// 以下类型定义与 types.ts 中的 BlendPromptConfig 等保持一致，
// 主要用于 types/imageAsset.ts 模块内的类型推导和函数签名。
// 实际使用建议优先从 '../../types' 导入，此处仅做局部类型补全。

/** 颜色绑定枚举 */
export type BlendColorBinding =
  | 'red'
  | 'green'
  | 'blue'
  | 'yellow'
  | 'purple'
  | 'orange'
  | 'white'
  | 'black'
  | 'cyan'
  | 'pink'
  | 'none';

/** 深度规则枚举 */
export type BlendDepthRule =
  | 'darkNear_lightFar'
  | 'lightNear_darkFar'
  | 'spatialOnly';

/** 光影规则枚举 */
export type BlendLightingRule =
  | 'nearDark_farBright'
  | 'nearBright_farDark'
  | 'natural';

/** 角色配置 */
export interface BlendCharacterConfig {
  id: string;
  roleIndex: number;
  roleName: string;
  imageId: string;
  bindTo: BlendColorBinding;
  action: string;
}

/** 溶图提示词配置（v3 结构化配置） */
export interface BlendPromptConfig {
  baseImageId: string;
  maskImageId: string | null;
  primaryImageId: string;
  sceneImageId: string;
  depthMapId: string;
  characters: BlendCharacterConfig[];
  aspectRatio: string;
  style: string;
  depthRule: BlendDepthRule;
  lightingRule: BlendLightingRule;
  advancedPromptEnabled: boolean;
  advancedPromptText?: string;
  version: 3;
}

/** 实际发送给模型的图片结构 */
export interface BlendResolvedImage {
  imageId: string;
  url?: string;
  base64?: string;
  role: 'character' | 'scene' | 'baseImage' | 'depthMap' | 'reference' | 'mask';
  characterId?: string;
  priority: number;
}
