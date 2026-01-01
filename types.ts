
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
  MATERIAL_PANEL = 'MATERIAL_PANEL'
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
}

export interface Connection {
  id: string;
  sourceId: string;
  targetId: string;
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
