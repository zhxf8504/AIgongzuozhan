/**
 * Seedance 2.0 分镜系统前端 API 服务
 * 与后端 /api/storyboard 端点对接
 */

import axios from 'axios';

// 使用相对路径，生产环境和开发环境都可用
const API_BASE_URL = '/api/storyboard';

// ==================== 类型定义 ====================

export interface StoryboardProject {
  id: number;
  name: string;
  description?: string;
  visual_style: string;
  target_medium: string;
  total_episodes: number;
  completed_episodes: number;
  current_episode?: string;
  current_stage?: string;
  script_files_json?: ScriptFile[];
  created_at: string;
  updated_at: string;
}

export interface ScriptFile {
  episode: string;
  filename: string;
  content: string;
  url?: string;
}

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
  created_at: string;
  updated_at: string;
}

export interface BeatBreakdown {
  beat_id: string;
  plot_point: string;
  emotional_arc: string;
  duration_seconds: number;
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
  role?: string;
}

export interface SceneInfo {
  scene_id: string;
  name: string;
  description: string;
  location?: string;
  time_of_day?: string;
}

export interface CharacterPrompt {
  id: number;
  character_id: string;
  character_name: string;
  character_role?: string;
  prompt_text: string;
  reference_image_url?: string;
  asset_ref_id?: string;
  business_review_status: ReviewStatus;
  compliance_review_status: ReviewStatus;
  created_at: string;
}

export interface ScenePrompt {
  id: number;
  scene_id: string;
  scene_name: string;
  scene_location?: string;
  scene_time?: string;
  prompt_text: string;
  reference_image_url?: string;
  asset_ref_id?: string;
  grid_layout?: string;
  business_review_status: ReviewStatus;
  compliance_review_status: ReviewStatus;
  created_at: string;
}

/**
 * Seedance 提示词片段
 * v3.7.3新增：每个片段是一个独立的视频生成单元
 */
export interface SeedancePromptSegment {
  segmentIndex: number;  // 片段序号（1-N）
  prompt: string;  // 完整的分镜提示词（包含 @引用语法、对白、镜头描述）
}

/**
 * Seedance 提示词数据结构
 * v3.7.3更新：每个节拍改为包含多个提示词片段
 */
export interface SeedancePrompt {
  beatIndex: number;  // 节拍序号（1-10）
  segments: SeedancePromptSegment[];  // 提示词片段数组（3-N 段）
}

export interface SeedancePromptData {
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
  compliance_review_status: ReviewStatus;
  created_at: string;
}

export interface AssetReference {
  type: 'character' | 'scene';
  id: string;
  name: string;
  url?: string;
}

/**
 * Seedance 提示词片段快照（v3.11.0：故事分镜按节拍存储时引用）
 */
export interface SeedancePromptSegmentSnapshot {
  segmentIndex: number;
  prompt: string;
}

export interface StoryboardGrid {
  id: number;
  project_id: number;
  episode: string;
  /**
   * v3.11.0：放宽为 1-32
   *   - 旧版 N×N 宫格：9/16/32
   *   - 新版按节拍：每张分镜的格数 = 该节拍 segments 数（1-3）
   */
  grid_count: number;
  grid_prompt_text: string;
  total_beats: number;
  beats_mapping: BeatGridItem[];
  business_review_status: ReviewStatus;
  business_review_feedback?: string;
  compliance_review_status: ReviewStatus;
  compliance_review_feedback?: string;
  // v3.11.0 新增字段（旧数据为 null/false）
  beat_id?: string | null;
  beat_index?: number | null;
  segments_count?: number | null;
  is_per_beat?: boolean;
  source_segments_json?: SeedancePromptSegmentSnapshot[];
  created_at: string;
  updated_at: string;
}

export interface BeatGridItem {
  beat_id: string;
  scene_name: string;
  description: string;
}

export type ReviewStatus = 'pending' | 'pass' | 'fail';

export interface TwoStepReviewResult {
  business_review: ReviewResult;
  compliance_review: ReviewResult;
  all_passed: boolean;
  combined_feedback: string;
}

export interface ReviewResult {
  result: 'pass' | 'fail';
  feedback: string;
  suggestions: string[];
}

export interface ReviewLog {
  id: number;
  project_id: number;
  episode?: string;
  target_type: string;
  target_id: number;
  review_type: 'business' | 'compliance';
  review_result: string;
  feedback?: string;
  suggestions_json?: string[];
  created_at: string;
}

// ==================== API 请求函数 ====================

// 获取认证 token
const getAuthToken = (): string | null => {
  return localStorage.getItem('dazzling_star_token');
};

// 创建 axios 实例
const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 请求拦截器：添加认证 token
apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ==================== 项目管理 ====================

/**
 * 创建分镜项目
 */
export const createProject = async (data: {
  name: string;
  description?: string;
  visual_style: string;
  target_medium: string;
  script_files: ScriptFile[];
}): Promise<StoryboardProject> => {
  const response = await apiClient.post('/projects', data);
  return response.data.project; // 后端返回 { message: '...', project: {...} }
};

/**
 * 获取项目列表
 */
export const getProjects = async (page: number = 1, pageSize: number = 10): Promise<{
  projects: StoryboardProject[];
  total: number;
  page: number;
  pageSize: number;
}> => {
  const response = await apiClient.get('/projects', {
    params: { page, pageSize }
  });
  // 后端返回 { projects, pagination: { total, limit, offset, has_more } }
  // 转换为前端期望的格式
  return {
    projects: response.data.projects,
    total: response.data.pagination.total,
    page: page,
    pageSize: response.data.pagination.limit
  };
};

/**
 * 获取项目详情
 */
export const getProject = async (projectId: number): Promise<StoryboardProject> => {
  const response = await apiClient.get(`/projects/${projectId}`);
  return response.data.project; // 后端返回 { project: {...} }，需要解包
};

/**
 * 更新项目
 */
export const updateProject = async (
  projectId: number,
  data: Partial<StoryboardProject>
): Promise<StoryboardProject> => {
  const response = await apiClient.put(`/projects/${projectId}`, data);
  return response.data;
};

/**
 * 删除项目
 */
export const deleteProject = async (projectId: number): Promise<void> => {
  await apiClient.delete(`/projects/${projectId}`);
};

/**
 * 清空项目生成数据
 */
export const clearProjectGeneratedData = async (projectId: number): Promise<{
  message: string;
  deleted: {
    director_analyses: number;
    character_prompts: number;
    scene_prompts: number;
    storyboard_grids: number;
    seedance_prompts: number;
    review_logs: number;
    total: number;
  };
}> => {
  const response = await apiClient.delete(`/projects/${projectId}/generated-data`);
  return response.data;
};

// ==================== 导演分析（阶段一）====================

/**
 * 生成导演分析
 */
export const generateDirectorAnalysis = async (
  projectId: number,
  episode: string,
  options?: { force?: boolean }
): Promise<{
  analysis: DirectorAnalysis;
  review: TwoStepReviewResult;
  markdown: string;
  from_history?: boolean;
}> => {
  const response = await apiClient.post(`/projects/${projectId}/director-analysis`, {
    episode,
    force: options?.force || false
  });
  return response.data;
};

/**
 * 获取导演分析
 */
export const getDirectorAnalysis = async (
  projectId: number,
  episode: string
): Promise<DirectorAnalysis> => {
  const response = await apiClient.get(`/projects/${projectId}/director-analysis/${episode}`);
  return response.data.analysis; // 后端返回 { analysis: {...} }
};

/**
 * 更新导演分析
 */
export const updateDirectorAnalysis = async (
  projectId: number,
  analysisId: number,
  data: Partial<DirectorAnalysis>
): Promise<DirectorAnalysis> => {
  const response = await apiClient.put(
    `/projects/${projectId}/director-analysis/${analysisId}`,
    data
  );
  return response.data;
};

// ==================== 服化道设计（阶段二）====================

/**
 * 生成服化道设计
 */
export const generateArtDesign = async (
  projectId: number,
  episode: string,
  options?: { force?: boolean }
): Promise<{
  characters: CharacterPrompt[];
  scenes: ScenePrompt[];
  review: TwoStepReviewResult;
  from_history?: boolean;
}> => {
  const response = await apiClient.post(`/projects/${projectId}/art-design`, {
    episode,
    force: options?.force || false
  });
  return response.data;
};

/**
 * 获取人物列表
 */
export const getCharacters = async (projectId: number): Promise<CharacterPrompt[]> => {
  const response = await apiClient.get(`/projects/${projectId}/characters`);
  return response.data.characters || response.data; // 兼容两种返回格式
};

/**
 * 获取场景列表
 */
export const getScenes = async (projectId: number): Promise<ScenePrompt[]> => {
  const response = await apiClient.get(`/projects/${projectId}/scenes`);
  return response.data.scenes || response.data; // 兼容两种返回格式
};

/**
 * 同时获取人物和场景列表（用于加载历史记录）
 */
export const listCharacters = async (projectId: number): Promise<{
  characters: CharacterPrompt[];
  scenes: ScenePrompt[];
}> => {
  const [charactersResp, scenesResp] = await Promise.all([
    apiClient.get(`/projects/${projectId}/characters`),
    apiClient.get(`/projects/${projectId}/scenes`)
  ]);

  return {
    characters: charactersResp.data.characters || charactersResp.data || [],
    scenes: scenesResp.data.scenes || scenesResp.data || []
  };
};

// ==================== 分镜编写（阶段三）====================

/**
 * 生成 Seedance 提示词
 */
export const generateSeedancePrompts = async (
  projectId: number,
  episode: string,
  options?: { force?: boolean }
): Promise<{
  prompts: SeedancePromptData;
  review: TwoStepReviewResult;
  from_history?: boolean;
}> => {
  const response = await apiClient.post(`/projects/${projectId}/seedance-prompts`, {
    episode,
    force: options?.force || false
  });
  return response.data;
};

/**
 * 获取 Seedance 提示词
 */
export const getSeedancePrompts = async (
  projectId: number,
  episode: string
): Promise<SeedancePromptData> => {
  const response = await apiClient.get(`/projects/${projectId}/seedance-prompts/${episode}`);
  return response.data;
};

/**
 * 更新 Seedance 提示词
 */
export const updateSeedancePrompts = async (
  projectId: number,
  promptId: number,
  data: Partial<SeedancePromptData>
): Promise<SeedancePromptData> => {
  const response = await apiClient.put(
    `/projects/${projectId}/seedance-prompts/${promptId}`,
    data
  );
  return response.data;
};

// ==================== 故事分镜（阶段四，v3.11.0：按节拍每节拍一张）====================

/**
 * 生成故事分镜（v3.11.0：按节拍生成，每节拍一张）
 * - grids 数组长度 = 节拍数
 * - 整集统一审核：review 为整集级状态
 * - 旧数据兼容：is_legacy_readonly=true 时表示返回的是旧版整集一张记录（只读）
 */
export const generateStoryboardGrid = async (
  projectId: number,
  episode: string,
  options?: { force?: boolean }
): Promise<{
  grids: StoryboardGrid[];
  review: TwoStepReviewResult;
  from_history?: boolean;
  is_legacy_readonly?: boolean;
}> => {
  const response = await apiClient.post(`/projects/${projectId}/storyboard-grid`, {
    episode,
    force: options?.force || false
  });
  return response.data;
};

/**
 * 获取故事分镜（v3.11.0：返回数组）
 * - 优先按节拍记录；找不到则回退旧版整集一张并返回 is_legacy_readonly=true
 */
export const getStoryboardGrid = async (
  projectId: number,
  episode: string
): Promise<{
  grids: StoryboardGrid[];
  is_legacy_readonly?: boolean;
} | null> => {
  try {
    const response = await apiClient.get(`/projects/${projectId}/storyboard-grid/${episode}`);
    return {
      grids: response.data.grids || [],
      is_legacy_readonly: response.data.is_legacy_readonly || false
    };
  } catch (err: any) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
};

// ==================== 审核与导出 ====================

/**
 * 执行审核
 */
export const runReview = async (
  projectId: number,
  targetType: string,
  targetId: number,
  episode?: string
): Promise<TwoStepReviewResult> => {
  const response = await apiClient.post(`/projects/${projectId}/review`, {
    target_type: targetType,
    target_id: targetId,
    episode
  });
  return response.data;
};

/**
 * 获取审核日志
 */
export const getReviewLogs = async (projectId: number): Promise<ReviewLog[]> => {
  const response = await apiClient.get(`/projects/${projectId}/review-logs`);
  return response.data;
};

/**
 * 导出集数
 */
export const exportEpisode = async (
  projectId: number,
  episode: string
): Promise<Blob> => {
  const response = await apiClient.get(`/projects/${projectId}/export/${episode}`, {
    responseType: 'blob'
  });
  return response.data;
};
