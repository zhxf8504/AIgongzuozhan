-- Migration 004: storyboard_grids 表支持「按节拍存储」模式
-- 配合 v3.11.0 阶段重排：故事分镜从「整集一张N宫格」改为「每节拍一张分镜」
-- 兼容策略：保留旧表结构与旧数据（is_per_beat=false），新版数据 is_per_beat=true

-- =========================================
-- 1. 新增列
-- =========================================
ALTER TABLE storyboard_grids
  ADD COLUMN IF NOT EXISTS beat_id VARCHAR(50),
  ADD COLUMN IF NOT EXISTS beat_index INT,
  ADD COLUMN IF NOT EXISTS segments_count INT,
  ADD COLUMN IF NOT EXISTS is_per_beat BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source_segments_json JSONB DEFAULT '[]'::jsonb;

COMMENT ON COLUMN storyboard_grids.beat_id IS '节拍 ID（v3.11.0新增；旧版整集一张时为 NULL；新版按节拍存储时与 seedance_prompts.prompts_json[].beatIndex 关联）';
COMMENT ON COLUMN storyboard_grids.beat_index IS '节拍序号（v3.11.0新增；用于排序）';
COMMENT ON COLUMN storyboard_grids.segments_count IS '该节拍 segments 数量（即该张分镜格数，1-3）';
COMMENT ON COLUMN storyboard_grids.is_per_beat IS '是否为按节拍数据（true=v3.11.0新版；false=v3.7.x旧版整集合并）';
COMMENT ON COLUMN storyboard_grids.source_segments_json IS '来自分镜编写阶段的 segments 快照，用于追溯';

-- =========================================
-- 2. 放宽 grid_count 约束（原约束 IN (9,16,32) -> 1-32）
-- =========================================
ALTER TABLE storyboard_grids DROP CONSTRAINT IF EXISTS storyboard_grids_grid_count_check;
ALTER TABLE storyboard_grids
  ADD CONSTRAINT storyboard_grids_grid_count_check
  CHECK (grid_count BETWEEN 1 AND 32);

-- =========================================
-- 3. 新版唯一约束：(project_id, episode, beat_id) 仅在 is_per_beat=true 时生效
-- 使用部分唯一索引实现
-- =========================================
CREATE UNIQUE INDEX IF NOT EXISTS idx_storyboard_grids_per_beat_unique
  ON storyboard_grids(project_id, episode, beat_id)
  WHERE is_per_beat = true;

-- =========================================
-- 4. 索引：按 (project_id, episode, is_per_beat, beat_index) 加速查询
-- =========================================
CREATE INDEX IF NOT EXISTS idx_storyboard_grids_per_beat_lookup
  ON storyboard_grids(project_id, episode, is_per_beat, beat_index);
