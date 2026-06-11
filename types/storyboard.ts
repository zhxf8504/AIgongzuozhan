/**
 * 分镜生成相关类型定义
 * v3.3.0: AI对话窗口 - 分镜提示词生成
 */

// 节拍（Beat）
export interface Beat {
  id: number; // Beat编号 (1-10)
  summary: string; // 事件摘要
  audienceGain: string; // 观众获得
  intensity: 'low' | 'medium' | 'high'; // 强度
  isAnchor: boolean; // 是否为锚点
}

// 节拍拆解表
export interface BeatBreakdown {
  projectName: string; // 项目名称
  episode: string; // 集数/章节
  visualStyle: string; // 视觉风格
  targetMedium: string; // 目标媒介
  aspectRatio: string; // 画幅比例
  beats: Beat[]; // 10个节拍
  anchors: Beat[]; // 9个锚点（从beats中筛选）
}

// Beat Board 九宫格场景
export interface BeatBoardScene {
  gridIndex: number; // 格子编号 (1-9)
  beatId: number; // 对应的Beat编号
  title: string; // 场景标题
  viewpoint: string; // 视角描述
  keyPoint: string; // 重点说明
  fullPrompt: string; // 完整提示词
}

// Beat Board 九宫格提示词
export interface BeatBoardPrompt {
  projectName: string;
  episode: string;
  visualStyle: string;
  targetMedium: string;
  aspectRatio: string;
  plotSummary: string; // 剧情概述
  characterConsistency: string; // 角色一致性描述
  visualGuidelines: string; // 视觉规范
  scenes: BeatBoardScene[]; // 9个场景
  fullText: string; // 完整的九宫格提示词文本（用于复制）
}

// Sequence Board 四宫格单格
export interface SequenceBoardCell {
  cellIndex: number; // 格子编号 (1-4)
  position: 'left-top' | 'right-top' | 'left-bottom' | 'right-bottom'; // 位置
  title: string; // 格子标题
  viewpoint: string; // 视角描述
  keyPoint: string; // 重点说明
  fullPrompt: string; // 完整提示词
}

// Sequence Board 四宫格组（对应一个Beat Board格子）
export interface SequenceBoardGroup {
  sourceGridIndex: number; // 来源的Beat Board格子编号 (1-9)
  sourceTitle: string; // 来源格子的标题
  referenceImageNote: string; // 垫图来源说明
  narrativeStructure: string; // 叙事结构（起承转合）
  cells: SequenceBoardCell[]; // 4个格子
  continuityCheck: string; // 连贯性检查说明
  fullText: string; // 完整的四宫格提示词文本（用于复制）
}

// Sequence Board 四宫格提示词（9组）
export interface SequenceBoardPrompt {
  projectName: string;
  episode: string;
  visualStyle: string;
  targetMedium: string;
  aspectRatio: string;
  groups: SequenceBoardGroup[]; // 9组四宫格
  fullText: string; // 完整的所有四宫格提示词文本（用于复制）
}

// 动态提示词（Motion Prompt）- 单个格子的动态描述
export interface MotionPrompt {
  sourceType: 'beatBoard' | 'sequenceBoard';
  sourceGridIndex: number; // 来源的Beat Board格子编号 (1-9)
  cellIndex?: number; // Sequence Board格子编号 (1-4)
  globalIndex: number; // 全局编号
  motionDescription: string; // 动态提示词（20-80字符）
}

// 动态提示词结果
export interface MotionPromptResult {
  projectName: string;
  episode: string;
  visualStyle: string;
  targetMedium: string;
  aspectRatio: string;
  prompts: MotionPrompt[]; // 九宫格 + 四宫格动态提示词
  fullText: string; // 完整的所有动态提示词文本（用于复制）
}


// 生成状态
export type GenerationStatus = 'idle' | 'loading' | 'completed' | 'failed';

// 生成步骤
export interface GenerationStep {
  name: 'beatBreakdown' | 'beatBoard' | 'sequenceBoard' | 'motionPrompts';
  label: string;
  status: GenerationStatus;
  progress: number; // 0-100
  error?: string;
}

// AI对话窗口状态
export interface StoryboardChatState {
  // 输入
  scriptText: string;
  visualStyle: string;
  targetMedium: string;
  aspectRatio: string;

  // 生成步骤
  steps: GenerationStep[];

  // 输出数据
  beatBreakdown: BeatBreakdown | null;
  beatBoardPrompt: BeatBoardPrompt | null;
  sequenceBoardPrompt: SequenceBoardPrompt | null;
  motionPromptResult: MotionPromptResult | null;

  // UI状态
  isExpanded: boolean;
  activeTab: 'beatBoard' | 'sequenceBoard' | 'motionPrompts';
}
