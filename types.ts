
export enum NodeType {
  SCRIPT = 'SCRIPT',
  CHARACTER = 'CHARACTER',
  SCENE = 'SCENE',
  ITEM = 'ITEM', // 物品生成：使用 Seedream 5.0 Lite 生成产品三视图
  BLEND = 'BLEND',
  STORYBOARD = 'STORYBOARD',
  IMAGE_EDIT = 'IMAGE_EDIT',
  SUPER_RES = 'SUPER_RES',
  UPLOAD = 'UPLOAD',
  VIDEO = 'VIDEO',
  MATERIAL_PANEL = 'MATERIAL_PANEL',
  DETAIL_REFINE = 'DETAIL_REFINE', // v3.4.0 新增：细节重绘节点
  MULTI_ANGLE = 'MULTI_ANGLE', // 多角度调整：基于 Qwen Multiangle Camera 工作流改变图片角度和镜头
  SEEDANCE_MULTIMODAL = 'SEEDANCE_MULTIMODAL', // 地表最强：Seedance 2.0 多模态参考生视频节点
  ZIYOU_VIDEO = 'ZIYOU_VIDEO', // 自有视频模型：万相2.7 参考生视频节点
  POSITION_CONTROL = 'POSITION_CONTROL' // 3D站位控制节点
}

export interface NodeData {
  id: string;
  type: NodeType;
  position: { x: number; y: number };
  size?: { width: number; height: number };
  content: any;
  inputIds: string[];
  outputIds: string[];
  status: 'idle' | 'processing' | 'completed' | 'error';
  locked?: boolean;
  version?: number; // 版本号，用于强制触发重渲染
  // 进度反馈系统（方案B-P1优先级2）
  progressInfo?: {
    stage: 'submitting' | 'queued' | 'processing' | 'finalizing'; // 当前阶段
    progress: number; // 进度百分比 0-100
    elapsedTime: number; // 已等待秒数
    estimatedTime?: number; // 预估剩余秒数
    startTime?: number; // 开始时间戳
    stageDescription?: string; // 阶段描述
  };
  // 节点元数据（用于退点失败徽标等状态）
  meta?: {
    refundStatus?: string;
    refundError?: string;
    [key: string]: any;
  };
}

export interface Connection {
  id: string;
  sourceId: string;
  targetId: string;
  sourcePort?: string;  // 输出端口名称（如 'position_control'、'image'）
  targetPort?: string;  // 输入端口名称
  imageIndex?: number; // (v3.6.0) 多输出选择时指定图片索引（从0开始计数）
                       // 仅上传下载节点使用此字段
                       // 例如: imageIndex=2 表示传递第3张图片（索引从0开始）
}

export interface User {
  id: string;
  email: string;
  phone: string;
  points: number;
  role: 'user' | 'admin';
  premiumFeatures?: {
    seedance?: boolean;
    [key: string]: boolean | undefined;
  };
}

export enum StyleType {
  REALISTIC = '真人写实',
  CG_3D = '3D CG',
  PIXAR = '皮克斯',
  DISNEY = '迪士尼',
  CHINESE_MANGA = '国漫',
  ANIME = '日漫',
  KOREAN_MANGA = '韩漫',
  SHAW_BROTHERS = '邵氏武侠片',
  CUSTOM = '自定义',
  INK_WASH = '中国水墨画',
  DARK_MYTHOLOGY = '暗黑神话'
}

export enum EngineType {
  KEGE_AI = 'KegeAI',
  VOLCANO = 'Volcano',
  MINIMAX = 'MiniMax',
  POLLO = 'Pollo'
}

export enum VideoGenerationMode {
  FIRST_FRAME = 'FIRST_FRAME',
  FIRST_LAST_FRAME = 'FIRST_LAST_FRAME',
  TEXT_TO_VIDEO = 'TEXT_TO_VIDEO',
}

export interface MaterialItem {
  id: string;
  url: string;
  selected: boolean;
  order: number;
}

// v3.0.5 分镜展开面板数据结构
export interface StoryboardExpandPanel {
  id: string;
  sourceNodeId: string; // 来源节点ID
  sourceGridIndex: number; // 被点击的格子索引（1-9）
  gridCount: 4 | 9; // 新生成的宫格数量
  imageUrl: string; // 新生成的宫格图URL
  prompt: string; // 使用的提示词
  parentPanelId?: string; // 父级面板ID（用于多级展开）
  position: { x: number; y: number };
  size: { width: number; height: number };
  createdAt: number; // 创建时间戳
}

// 溶图节点图片数据结构（Stable Fusion 2.0）
export interface BlendImage {
  url: string;
  role: 'character' | 'scene' | 'reference' | 'upload' | 'position_view' | 'depth_map';
  label: string;           // 如 "张三(角色)"、"客厅(场景)"
  priority: number;        // 排序优先级
  sourceNodeId?: string;   // 来源节点ID（可选，上传图/标注图不一定有来源节点）
  annotated?: boolean;     // 是否经过标注编辑器处理（可选）
}

// ============================================================
// 溶图节点 v3 结构化配置类型（改造方案 v3）
// ============================================================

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

/** 位置锁定强度枚举（v4 新增） */
export type BlendPositionLockStrength = 'normal' | 'strong' | 'veryStrong';

/** 图片用途类型 */
export type BlendImageType =
  | 'character'
  | 'scene'
  | 'baseImage'
  | 'depthMap'
  | 'reference'
  | 'mask'
  | 'unused';

/** 角色配置 */
export interface BlendCharacterConfig {
  id: string;                    // 内部唯一 ID，例如 char_001
  roleIndex: number;             // 1~6
  roleName: string;              // 角色1、角色2、男主、老板等
  imageId: string;               // @图2、@图3 等（不能是 @图1）
  bindTo: BlendColorBinding;     // red / green / blue / none
  action: string;                // 用户填写动作
}

/** 溶图提示词配置（v3 结构化配置） */
export interface BlendPromptConfig {
  baseImageId: string;                   // 站位主图 / 编辑底图，固定为 @图1
  maskImageId: string | null;            // 遮罩图（自动生成或用户上传）
  primaryImageId: string;                // 主参考图
  sceneImageId: string;                  // 场景图
  depthMapId: string;                    // 深度图
  characters: BlendCharacterConfig[];
  aspectRatio: string;                   // 默认 16:9
  style: string;                         // 默认 写实电影感
  depthRule: BlendDepthRule;             // 默认 darkNear_lightFar
  lightingRule: BlendLightingRule;       // 默认 nearDark_farBright
  positionLockStrength?: BlendPositionLockStrength; // v4 位置锁定强度，默认 strong
  advancedPromptEnabled: boolean;
  advancedPromptText?: string;
  version: 3;
}

/** 实际发送给模型的图片结构 */
export interface BlendResolvedImage {
  imageId: string;               // @图1
  url?: string;
  base64?: string;
  role: 'character' | 'scene' | 'baseImage' | 'depthMap' | 'reference' | 'mask';
  characterId?: string;
  priority: number;
}

/** 溶图节点 v3 保存数据 */
export interface BlendNodeDataV3 {
  blendPromptConfig: BlendPromptConfig;
  resolvedPrompt: string;
  referencedImages: BlendResolvedImage[];
}
