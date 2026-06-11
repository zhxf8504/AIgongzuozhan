// 3D站位控制节点类型定义

import { ImageInput } from './imageAsset';

export type StandInCharacter = {
  id: string;
  name: string;
  color: 'red' | 'green' | 'blue' | 'yellow' | 'purple';
  colorHex: string;
  pose: 'standing' | 'sitting' | 'walking' | 'custom';
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  standInLabel: string;  // 如 "红色站立小人"、"绿色坐姿小人"
  order: number;          // 创建顺序
  selected?: boolean;
};

export type PositionNodeData = {
  nodeType: 'position_control';
  characters: StandInCharacter[];
  camera: {
    position: [number, number, number];
    rotation: [number, number, number];
    fov: number;
    preset?: string;
  };
  environment: {
    groundEnabled: boolean;
    gridEnabled: boolean;
    backgroundImage?: ImageInput;
  };
  depthMode: 'near_white' | 'near_black';  // 默认 near_white
  // 导出设置
  exportSettings: {
    width: number;
    height: number;
    aspectRatio: '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | 'custom';
    linkedToBlendAspectRatio: boolean;
    source: 'blend' | 'manual';
  };
  exports?: {
    currentViewImage?: ImageInput;
    depthMapImage?: ImageInput;
    meta?: PositionControlExport;
    exportedAt?: string;
  };
  // dirty 状态管理
  dirty: boolean;
  lastEditedAt: string;
  lastExportedAt?: string;
  // exportSnapshot 用于精确判断导出状态
  exportSnapshot?: {
    camera: { position: [number, number, number]; rotation: [number, number, number]; fov: number };
    charactersHash: string;
    exportedAt: string;
  };
};

export type PositionControlExport = {
  type: 'position_control';
  version: '1.0';
  canvas: {
    width: number;
    height: number;
    aspectRatio: string;
  };
  camera: {
    position: [number, number, number];
    rotation: [number, number, number];
    fov: number;
  };
  characters: Array<{
    id: string;
    name: string;
    color: 'red' | 'green' | 'blue' | 'yellow' | 'purple';
    pose: 'standing' | 'sitting' | 'walking' | 'custom';
    standInLabel: string;
    order: number;
    worldPosition: [number, number, number];
    worldRotation: [number, number, number];
    scale: [number, number, number];
    screenBox: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    depthRank: number;      // 1 = 离镜头最近
    depthValue: number;     // 归一化深度值 0-1
    facing: 'front' | 'back' | 'left' | 'right' | 'three_quarter_left' | 'three_quarter_right';
  }>;
  exports: {
    currentViewImageId?: string;
    depthMapImageId?: string;
  };
};
