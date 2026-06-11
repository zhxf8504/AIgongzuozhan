-- 炫彩智星AI短剧工作站 - Seedance 2.0 分镜系统迁移脚本
-- 版本: 2.0.0
-- 日期: 2026-01-23
-- 说明: 新增 Seedance 2.0 三阶段工作流所需的数据库表

-- ===========================================
-- 1. 分镜项目表
-- ===========================================
CREATE TABLE IF NOT EXISTS storyboard_projects (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,

  -- 项目配置
  visual_style TEXT NOT NULL,                    -- 视觉风格（真人写实/3D CG/皮克斯/迪士尼/国漫/日漫/韩漫/自定义描述）
  target_medium VARCHAR(50) NOT NULL,            -- 目标媒介（电影/短剧/漫剧/MV/广告）

  -- 进度跟踪
  total_episodes INTEGER DEFAULT 1,              -- 总集数
  completed_episodes INTEGER DEFAULT 0,          -- 已完成集数
  current_episode VARCHAR(20),                   -- 当前处理集数（如 ep01）
  current_stage VARCHAR(50),                     -- 当前阶段（director_analysis/art_design/storyboard_writing/completed）

  -- 文件路径（存储在OSS或本地文件系统）
  script_files_json JSONB,                       -- 剧本文件列表 [{episode: "ep01", filename: "xxx.md", url: "...", content: "..."}]

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_storyboard_projects_user_id ON storyboard_projects(user_id);
CREATE INDEX idx_storyboard_projects_current_stage ON storyboard_projects(current_stage);
CREATE INDEX idx_storyboard_projects_current_episode ON storyboard_projects(current_episode);

-- ===========================================
-- 2. 导演分析产出表
-- ===========================================
CREATE TABLE IF NOT EXISTS director_analyses (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,
  episode VARCHAR(20) NOT NULL,                  -- 集数标识（ep01, ep02...）

  -- 导演分析内容
  script_breakdown_json JSONB NOT NULL,          -- 剧情拆解 [{beat_id, plot_point, emotional_arc, duration_seconds, ...}]
  director_notes_json JSONB NOT NULL,            -- 导演讲戏 [{beat_id, vision_description, camera_movement, lighting, color_tone, ...}]
  characters_json JSONB NOT NULL,                -- 人物清单 [{character_id, name, description, role}]
  scenes_json JSONB NOT NULL,                    -- 场景清单 [{scene_id, name, description, location, time_of_day}]

  -- 审核状态
  business_review_status VARCHAR(20) DEFAULT 'pending',  -- pending/pass/fail
  business_review_feedback TEXT,
  compliance_review_status VARCHAR(20) DEFAULT 'pending',
  compliance_review_feedback TEXT,

  -- 文件存储路径
  output_file_url TEXT,                          -- 01-director-analysis.md 文件URL（如果存储到OSS）

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  UNIQUE(project_id, episode)
);

CREATE INDEX idx_director_analyses_project_id ON director_analyses(project_id);
CREATE INDEX idx_director_analyses_episode ON director_analyses(episode);
CREATE INDEX idx_director_analyses_business_review ON director_analyses(business_review_status);
CREATE INDEX idx_director_analyses_compliance_review ON director_analyses(compliance_review_status);

-- ===========================================
-- 3. 人物提示词库表
-- ===========================================
CREATE TABLE IF NOT EXISTS character_prompts (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,

  character_id VARCHAR(100) NOT NULL,            -- 角色唯一标识（如 "主角_小明"）
  character_name VARCHAR(255) NOT NULL,          -- 角色名称
  character_role VARCHAR(50),                    -- 角色类型（主角/配角/群演）
  prompt_text TEXT NOT NULL,                     -- 人物设定提示词（完整描述）

  -- 素材引用
  reference_image_url TEXT,                      -- 生成的参考图URL（左半脸部特写+右半全身三视图）
  asset_ref_id VARCHAR(50),                      -- 素材引用ID（如 @图片1）

  -- 跨集追踪
  first_appearance_episode VARCHAR(20),          -- 首次出现集数
  episodes_json JSONB,                           -- 出现集数列表 ["ep01", "ep02"]

  -- 审核状态
  business_review_status VARCHAR(20) DEFAULT 'pending',
  business_review_feedback TEXT,
  compliance_review_status VARCHAR(20) DEFAULT 'pending',
  compliance_review_feedback TEXT,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  UNIQUE(project_id, character_id)
);

CREATE INDEX idx_character_prompts_project_id ON character_prompts(project_id);
CREATE INDEX idx_character_prompts_character_id ON character_prompts(character_id);
CREATE INDEX idx_character_prompts_asset_ref_id ON character_prompts(asset_ref_id);

-- ===========================================
-- 4. 场景提示词库表
-- ===========================================
CREATE TABLE IF NOT EXISTS scene_prompts (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,

  scene_id VARCHAR(100) NOT NULL,                -- 场景唯一标识（如 "教室_白天"）
  scene_name VARCHAR(255) NOT NULL,              -- 场景名称
  scene_location VARCHAR(100),                   -- 场景位置（室内/室外）
  scene_time VARCHAR(50),                        -- 时间（白天/夜晚/黄昏等）
  prompt_text TEXT NOT NULL,                     -- 场景环境提示词（完整描述）

  -- 素材引用
  reference_image_url TEXT,                      -- 生成的参考图URL（宫格图 3×3, 3×4, 4×4）
  asset_ref_id VARCHAR(50),                      -- 素材引用ID（如 @图片5）
  grid_layout VARCHAR(20),                       -- 宫格布局（3x3/3x4/4x4）

  -- 跨集追踪
  first_appearance_episode VARCHAR(20),
  episodes_json JSONB,

  -- 审核状态
  business_review_status VARCHAR(20) DEFAULT 'pending',
  business_review_feedback TEXT,
  compliance_review_status VARCHAR(20) DEFAULT 'pending',
  compliance_review_feedback TEXT,

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  UNIQUE(project_id, scene_id)
);

CREATE INDEX idx_scene_prompts_project_id ON scene_prompts(project_id);
CREATE INDEX idx_scene_prompts_scene_id ON scene_prompts(scene_id);
CREATE INDEX idx_scene_prompts_asset_ref_id ON scene_prompts(asset_ref_id);

-- ===========================================
-- 5. Seedance 提示词产出表
-- ===========================================
CREATE TABLE IF NOT EXISTS seedance_prompts (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,
  episode VARCHAR(20) NOT NULL,

  -- 提示词内容
  prompts_json JSONB NOT NULL,                   -- Seedance 提示词数组 v3.7.3更新: [{beatIndex, segments: [{segmentIndex, prompt}]}]
  asset_mapping_json JSONB NOT NULL,             -- 素材对应表 {"@图片1": {type: "character", id: "xxx", name: "xxx", url: "..."}}

  -- 统计信息
  total_beats INTEGER DEFAULT 0,                 -- 总节拍数
  total_duration_seconds INTEGER DEFAULT 0,      -- 总时长（秒）
  character_count INTEGER DEFAULT 0,             -- 使用的人物数
  scene_count INTEGER DEFAULT 0,                 -- 使用的场景数

  -- 审核状态
  business_review_status VARCHAR(20) DEFAULT 'pending',
  business_review_feedback TEXT,
  compliance_review_status VARCHAR(20) DEFAULT 'pending',
  compliance_review_feedback TEXT,

  -- 文件存储路径
  output_file_url TEXT,                          -- 02-seedance-prompts.md 文件URL

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

  UNIQUE(project_id, episode)
);

CREATE INDEX idx_seedance_prompts_project_id ON seedance_prompts(project_id);
CREATE INDEX idx_seedance_prompts_episode ON seedance_prompts(episode);

-- ===========================================
-- 6. 审核日志表
-- ===========================================
CREATE TABLE IF NOT EXISTS review_logs (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,
  episode VARCHAR(20),

  -- 审核对象
  target_type VARCHAR(50) NOT NULL,              -- director_analysis/character_prompt/scene_prompt/seedance_prompt
  target_id INTEGER NOT NULL,                    -- 对应表的记录ID

  -- 审核类型和结果
  review_type VARCHAR(20) NOT NULL,              -- business/compliance
  review_result VARCHAR(20) NOT NULL,            -- pass/fail
  feedback TEXT,
  suggestions_json JSONB,                        -- 修改建议数组 ["建议1", "建议2"]

  -- 审核人（可以是AI或人工）
  reviewer_type VARCHAR(20) DEFAULT 'ai',        -- ai/human
  reviewer_id INTEGER REFERENCES users(id),      -- 人工审核时的用户ID

  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_review_logs_project_id ON review_logs(project_id);
CREATE INDEX idx_review_logs_target_type ON review_logs(target_type);
CREATE INDEX idx_review_logs_target_id ON review_logs(target_id);
CREATE INDEX idx_review_logs_episode ON review_logs(episode);
CREATE INDEX idx_review_logs_created_at ON review_logs(created_at);

-- ===========================================
-- 7. 触发器: 自动更新 updated_at
-- ===========================================
CREATE TRIGGER update_storyboard_projects_updated_at BEFORE UPDATE ON storyboard_projects
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_director_analyses_updated_at BEFORE UPDATE ON director_analyses
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_character_prompts_updated_at BEFORE UPDATE ON character_prompts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_scene_prompts_updated_at BEFORE UPDATE ON scene_prompts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_seedance_prompts_updated_at BEFORE UPDATE ON seedance_prompts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===========================================
-- 8. 点数配置更新（添加分镜生成的点数消耗配置）
-- ===========================================
INSERT INTO system_config (key, value, description) VALUES
  ('director_analysis_cost', '500', '导演分析消耗的点数'),
  ('art_design_cost_per_asset', '100', '每个人物/场景设计消耗的点数'),
  ('seedance_prompt_cost_per_beat', '50', '每个节拍的 Seedance 提示词生成消耗的点数')
ON CONFLICT (key) DO NOTHING;

-- ===========================================
-- 完成
-- ===========================================
SELECT 'Seedance 2.0 storyboard tables migration completed successfully!' AS status;
