/**
 * Seedance 2.0 分镜系统 - TypeScript 类型定义
 * 对应数据库表结构
 */

// ===========================================
// 1. 分镜项目相关类型
// ===========================================

export interface StoryboardProject {
  id: number;
  user_id: number;
  name: string;
  description?: string;
  visual_style: string;
  target_medium: 'movie' | 'short_drama' | 'comic_drama' | 'mv' | 'advertisement';
  total_episodes: number;
  completed_episodes: number;
  current_episode?: string;
  current_stage?: 'director_analysis' | 'art_design' | 'storyboard_writing' | 'storyboard_grid' | 'completed';
  script_files_json?: ScriptFile[];
  created_at: Date;
  updated_at: Date;
}

export interface ScriptFile {
  episode: string;
  filename: string;
  url?: string;
  content?: string;
}

export interface CreateStoryboardProjectParams {
  user_id: number;
  name: string;
  description?: string;
  visual_style: string;
  target_medium: string;
  script_files: ScriptFile[];
}

// ===========================================
// 2. 导演分析相关类型
// ===========================================

export interface DirectorAnalysis {
  id: number;
  project_id: number;
  episode: string;
  script_breakdown_json: BeatBreakdown[];
  director_notes_json: DirectorNote[];
  characters_json: CharacterInfo[];
  scenes_json: SceneInfo[];
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  output_file_url?: string;
  /**
   * v3.12.0 新增：全集统一全局风格段
   * 包含：风格定位 + 全集统一光照基调 + 全集统一约束 + 全局音效氛围
   * 供阶段三分镜编写第一层（全局风格层）直接复制使用
   */
  global_style?: string;
  created_at: Date;
  updated_at: Date;
}

export interface BeatBreakdown {
  beat_id: string;
  plot_point: string;
  emotional_arc: string;
  duration_seconds: number;
  narrative_function?: string;
  time_space_transition?: string;
  script_segment?: string; // v3.7.2新增：该节拍对应的完整剧本片段（包含场景、动作、对白）
}

export interface DirectorNote {
  beat_id: string;
  vision_description: string;
  camera_movement?: string;
  character_action?: string;
  lighting?: string;
  color_tone?: string;
  atmosphere?: string;
  duration_constraint: string;
}

export interface CharacterInfo {
  character_id: string;
  name: string;
  description: string;
  role?: 'protagonist' | 'supporting' | 'extra';
}

export interface SceneInfo {
  scene_id: string;
  name: string;
  description: string;
  location?: 'indoor' | 'outdoor';
  time_of_day?: string;
}

// ===========================================
// 3. 人物提示词相关类型
// ===========================================

export interface CharacterPrompt {
  id: number;
  project_id: number;
  character_id: string;
  character_name: string;
  character_role?: string;
  prompt_text: string;
  reference_image_url?: string;
  asset_ref_id?: string;
  first_appearance_episode?: string;
  episodes_json?: string[];
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  created_at: Date;
  updated_at: Date;
}

// ===========================================
// 4. 场景提示词相关类型
// ===========================================

export interface ScenePrompt {
  id: number;
  project_id: number;
  scene_id: string;
  scene_name: string;
  scene_location?: string;
  scene_time?: string;
  prompt_text: string;
  reference_image_url?: string;
  asset_ref_id?: string;
  grid_layout?: '3x3' | '3x4' | '4x4';
  first_appearance_episode?: string;
  episodes_json?: string[];
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  created_at: Date;
  updated_at: Date;
}

// ===========================================
// 4.5. 故事分镜（N宫格叙事提示词）相关类型
// v3.11.0：扩展按节拍存储支持
// ===========================================

export interface StoryboardGrid {
  id: number;
  project_id: number;
  episode: string;
  grid_count: number;                   // 旧版：N×N宫格总数（9/16/32）；新版：该节拍 segments 数量（1-3）
  grid_prompt_text: string;
  total_beats: number;
  beats_mapping: BeatGridItem[];
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  // v3.11.0 新增字段
  beat_id?: string | null;              // 旧版为 NULL；新版与 SeedancePrompt.beatIndex 关联
  beat_index?: number | null;           // 节拍序号
  segments_count?: number | null;       // 该节拍 segments 数（=grid_count）
  is_per_beat: boolean;                 // 默认 false；新版数据为 true
  source_segments_json?: SeedancePromptSegmentSnapshot[];  // 分镜编写片段快照
  created_at: Date;
  updated_at: Date;
}

export interface BeatGridItem {
  beat_id: string;
  scene_name: string;
  description: string;
}

/**
 * v3.11.0 新增：分镜编写阶段产出的片段快照
 * 用于故事分镜按节拍生成时追溯输入来源
 */
export interface SeedancePromptSegmentSnapshot {
  segmentIndex: number;
  prompt: string;
}

// ===========================================
// 5. Seedance 提示词相关类型
// ===========================================

export interface SeedancePromptRecord {
  id: number;
  project_id: number;
  episode: string;
  prompts_json: SeedancePrompt[];
  asset_mapping_json: Record<string, AssetReference>;
  total_beats: number;
  total_duration_seconds: number;
  character_count: number;
  scene_count: number;
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  output_file_url?: string;
  created_at: Date;
  updated_at: Date;
}

/**
 * Seedance 提示词数据结构
 * v3.7.3更新：每个节拍改为包含多个提示词片段
 */
export interface SeedancePrompt {
  beatIndex: number;  // 节拍序号（1-10）
  segments: SeedancePromptSegment[];  // 提示词片段数组（3-N 段）
}

/**
 * Seedance 提示词片段
 * v3.7.3新增：每个片段是一个独立的视频生成单元
 */
export interface SeedancePromptSegment {
  segmentIndex: number;  // 片段序号（1-N）
  prompt: string;  // 完整的分镜提示词（包含 @引用语法、对白、镜头描述）
}

export interface GridPositionItem {
  position: number;       // 九宫格位置编号（1-9，从左到右从上到下）
  sceneName: string;      // 该位置的场景名称
  angleDescription: string; // 该位置的视角说明（如"主视角"、"左侧视角"）
}

export interface AssetReference {
  type: 'character' | 'scene' | 'video' | 'audio';
  id: string;
  name: string;
  url?: string;
  gridPositions?: GridPositionItem[]; // 九宫格场景专用：每个位置对应的场景信息
}

// ===========================================
// 6. 审核相关类型
// ===========================================

export type ReviewStatus = 'pending' | 'pass' | 'fail';

export interface ReviewLog {
  id: number;
  project_id: number;
  episode?: string;
  target_type: 'director_analysis' | 'character_prompt' | 'scene_prompt' | 'storyboard_grid' | 'seedance_prompt';
  target_id: number;
  review_type: 'business' | 'compliance';
  review_result: 'pass' | 'fail';
  feedback?: string;
  suggestions_json?: string[];
  reviewer_type: 'ai' | 'human';
  reviewer_id?: number;
  created_at: Date;
}

export interface ReviewRequest {
  target_type: string;
  target_id: number;
  review_type: 'business' | 'compliance';
  auto_review?: boolean;
}

export interface ReviewResult {
  result: 'pass' | 'fail';
  feedback: string;
  suggestions: string[];
}

export interface TwoStepReviewResult {
  business_review: ReviewResult;
  compliance_review: ReviewResult;
  all_passed: boolean;
  combined_feedback: string;
}

// ===========================================
// 7. API 请求/响应类型
// ===========================================

export interface GenerateDirectorAnalysisRequest {
  episode: string;
}

export interface GenerateDirectorAnalysisResponse {
  analysis: DirectorAnalysis;
  message: string;
}

export interface GenerateArtDesignRequest {
  episode: string;
}

export interface GenerateArtDesignResponse {
  characters: CharacterPrompt[];
  scenes: ScenePrompt[];
  message: string;
}

export interface GenerateSeedancePromptsRequest {
  episode: string;
}

export interface GenerateSeedancePromptsResponse {
  prompts: SeedancePrompt[];
  asset_mapping: Record<string, AssetReference>;
  message: string;
}

export interface GenerateStoryboardGridResponse {
  grid: StoryboardGrid;
  message: string;
}

// ===========================================
// 8. 前端 UI 状态类型
// ===========================================

export interface StoryboardUIState {
  projectId: number | null;
  projectInfo: {
    name: string;
    visualStyle: string;
    targetMedium: string;
    totalEpisodes: number;
    currentEpisode: string;
  };
  currentStage: 'director_analysis' | 'art_design' | 'storyboard_writing' | 'storyboard_grid' | 'completed';

  directorAnalysis: {
    status: 'idle' | 'generating' | 'reviewing' | 'completed';
    data: DirectorAnalysis | null;
    businessReview: ReviewStatus;
    complianceReview: ReviewStatus;
  };

  artDesign: {
    status: 'idle' | 'generating' | 'reviewing' | 'completed';
    characters: CharacterPrompt[];
    scenes: ScenePrompt[];
    reviewStatus: ReviewStatus;
  };

  storyboardGrid: {
    status: 'idle' | 'generating' | 'reviewing' | 'completed';
    data: StoryboardGrid | null;
    reviewStatus: ReviewStatus;
  };

  storyboard: {
    status: 'idle' | 'generating' | 'reviewing' | 'completed';
    prompts: SeedancePrompt[];
    assetMapping: Record<string, AssetReference>;
    reviewStatus: ReviewStatus;
  };
}

// ===========================================
// 9. Seedance 2.0 约束常量
// ===========================================

export const SEEDANCE_CONSTRAINTS = {
  MAX_IMAGES_PER_PROMPT: 9,
  MAX_VIDEOS_PER_PROMPT: 3,
  MAX_AUDIOS_PER_PROMPT: 3,
  MAX_TOTAL_ASSETS_PER_PROMPT: 12,
  BEAT_DURATION_SECONDS: 2.5,
  SAFETY_ZONE_DURATION_SECONDS: 0.5,
} as const;
