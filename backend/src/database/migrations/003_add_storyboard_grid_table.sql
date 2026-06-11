-- 故事分镜表（阶段2.5：新增）
-- 用于存储根据导演分析生成的N宫格故事分镜提示词文本

CREATE TABLE IF NOT EXISTS storyboard_grids (
  id SERIAL PRIMARY KEY,
  project_id INT NOT NULL REFERENCES storyboard_projects(id) ON DELETE CASCADE,
  episode VARCHAR(50) NOT NULL,
  grid_count INT NOT NULL CHECK (grid_count IN (9, 16, 32)),  -- 9/16/32宫格
  grid_prompt_text TEXT,                 -- 完整的故事分镜提示词文本
  total_beats INT,                       -- 节拍总数
  beats_mapping JSONB DEFAULT '[]'::jsonb,  -- [{beat_id, scene_name, description}]
  business_review_status VARCHAR(20) DEFAULT 'pending' CHECK (business_review_status IN ('pending', 'pass', 'fail')),
  business_review_feedback TEXT,
  compliance_review_status VARCHAR(20) DEFAULT 'pending' CHECK (compliance_review_status IN ('pending', 'pass', 'fail')),
  compliance_review_feedback TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_storyboard_grids_project_episode ON storyboard_grids(project_id, episode);

-- 自动更新 updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_storyboard_grids_updated_at ON storyboard_grids;
CREATE TRIGGER update_storyboard_grids_updated_at
    BEFORE UPDATE ON storyboard_grids
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
