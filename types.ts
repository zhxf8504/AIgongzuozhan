
export enum NodeType {
  SCRIPT = 'SCRIPT',
  CHARACTER = 'CHARACTER',
  SCENE = 'SCENE',
  BLEND = 'BLEND',
  DIRECTOR = 'DIRECTOR',
  STORYBOARD = 'STORYBOARD',
  IMAGE_EDIT = 'IMAGE_EDIT',
  SUPER_RES = 'SUPER_RES',
  UPLOAD = 'UPLOAD',
  VIDEO = 'VIDEO',
  MATERIAL_PANEL = 'MATERIAL_PANEL',
  DETAIL_REFINE = 'DETAIL_REFINE' // v3.4.0 新增：细节重绘节点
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
}

export interface Connection {
  id: string;
  sourceId: string;
  targetId: string;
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
}

export enum StyleType {
  REALISTIC = '真人写实',
  ANIME = '日漫',
  KOREAN_MANGA = '韩漫',
  CHINESE_MANGA = '国漫',
  PIXAR = '皮克斯',
  COMIC = '美漫',
  HORROR = '恐怖'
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
  FRAME_SEQUENCE = 'FRAME_SEQUENCE'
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
