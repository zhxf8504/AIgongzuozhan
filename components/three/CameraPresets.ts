// Three.js 3D站位控制编辑器 — 相机预设参数

export interface CameraPreset {
  label: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export const CAMERA_PRESETS: Record<string, CameraPreset> = {
  front: {
    label: '正面中景',
    position: [0, 2.2, 8],
    target: [0, 1.2, 0],
    fov: 45,
  },
  threeQuarter: {
    label: '三分之二侧前方',
    position: [4, 2.2, 7],
    target: [0, 1.2, 0],
    fov: 45,
  },
  side: {
    label: '侧面中景',
    position: [8, 2.2, 0],
    target: [0, 1.2, 0],
    fov: 45,
  },
  lowAngle: {
    label: '低角度',
    position: [0, 0.8, 7],
    target: [0, 1.4, 0],
    fov: 38,
  },
  top: {
    label: '俯视',
    position: [0, 10, 0.1],
    target: [0, 0, 0],
    fov: 50,
  },
};

// 颜色映射
export const STANDIN_COLORS: Record<string, { hex: string; label: string }> = {
  red: { hex: '#ef4444', label: '红色' },
  green: { hex: '#22c55e', label: '绿色' },
  blue: { hex: '#3b82f6', label: '蓝色' },
  yellow: { hex: '#f59e0b', label: '黄色' },
  purple: { hex: '#a855f7', label: '紫色' },
};

// 姿态映射
export const POSE_LABELS: Record<string, string> = {
  standing: '站立',
  sitting: '坐姿',
  walking: '行走',
  custom: '自定义',
};

// 朝向映射
export const FACING_LABELS: Record<string, string> = {
  front: '正面',
  back: '背面',
  left: '左侧',
  right: '右侧',
  three_quarter_left: '左前侧',
  three_quarter_right: '右前侧',
};
