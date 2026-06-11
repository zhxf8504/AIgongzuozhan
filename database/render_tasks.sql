/**
 * 云端渲染任务数据库表DDL
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * PostgreSQL数据库表定义
 */

-- ==================== 1. 启用UUID扩展 ====================
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ==================== 2. 创建render_tasks表 ====================
CREATE TABLE IF NOT EXISTS render_tasks (
  -- 主键
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 用户和状态
  user_id BIGINT NOT NULL,                              -- 用户ID
  status VARCHAR(20) NOT NULL,                          -- 任务状态（小写枚举）

  -- 云端引擎信息
  engine VARCHAR(50) NOT NULL,                          -- 云端平台标识（runninghub）
  engine_job_id VARCHAR(255),                           -- 云端平台返回的任务ID

  -- 输入信息
  input_provider VARCHAR(20) NOT NULL,                  -- 输入存储提供商（cos/oss）
  input_key TEXT NOT NULL,                              -- 输入图片存储路径

  -- 输出信息
  output_provider VARCHAR(20),                          -- 输出存储提供商（cos/oss）
  output_key TEXT,                                      -- 输出图片存储路径
  output_url TEXT,                                      -- 输出图片签名URL

  -- 任务参数和进度
  params_json JSONB,                                    -- 任务参数（JSON格式）
  progress INTEGER DEFAULT 0,                           -- 进度（0-100）

  -- 重试和错误处理
  attempt INTEGER NOT NULL DEFAULT 1,                   -- 重试次数
  error_code VARCHAR(100),                              -- 错误代码
  error_message TEXT,                                   -- 错误信息

  -- 幂等性和超时
  idempotency_key VARCHAR(255),                         -- 幂等性Key（防止重复提交）
  deadline TIMESTAMP,                                   -- 任务超时时间

  -- 时间戳
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ==================== 3. 创建索引 ====================

-- 用户+状态复合索引（用于查询用户的任务列表）
CREATE INDEX IF NOT EXISTS idx_render_tasks_user_status
ON render_tasks (user_id, status);

-- 状态索引（用于轮询器批量查询）
CREATE INDEX IF NOT EXISTS idx_render_tasks_status
ON render_tasks (status);

-- 幂等性Key唯一索引（防止重复提交）
CREATE UNIQUE INDEX IF NOT EXISTS idx_render_tasks_idempotency
ON render_tasks (idempotency_key);

-- 超时时间索引（用于超时回收）
CREATE INDEX IF NOT EXISTS idx_render_tasks_deadline
ON render_tasks (deadline);

-- 创建时间索引（用于按时间排序查询）
CREATE INDEX IF NOT EXISTS idx_render_tasks_created_at
ON render_tasks (created_at DESC);

-- ==================== 4. 创建更新时间触发器 ====================

-- 创建触发器函数：自动更新updated_at字段
CREATE OR REPLACE FUNCTION update_render_tasks_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 创建触发器
DROP TRIGGER IF EXISTS trigger_update_render_tasks_updated_at ON render_tasks;
CREATE TRIGGER trigger_update_render_tasks_updated_at
BEFORE UPDATE ON render_tasks
FOR EACH ROW
EXECUTE FUNCTION update_render_tasks_updated_at();

-- ==================== 5. 创建辅助查询函数 ====================

-- 函数：统计指定状态的任务数量
CREATE OR REPLACE FUNCTION count_render_tasks_by_status(
  p_status VARCHAR(20)
)
RETURNS INTEGER AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)::INTEGER
    FROM render_tasks
    WHERE status = p_status
  );
END;
$$ LANGUAGE plpgsql;

-- 函数：统计指定用户和状态的任务数量
CREATE OR REPLACE FUNCTION count_render_tasks_by_user_and_status(
  p_user_id BIGINT,
  p_status VARCHAR(20)
)
RETURNS INTEGER AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)::INTEGER
    FROM render_tasks
    WHERE user_id = p_user_id AND status = p_status
  );
END;
$$ LANGUAGE plpgsql;

-- 函数：标记超时任务为失败
CREATE OR REPLACE FUNCTION mark_timeout_render_tasks()
RETURNS INTEGER AS $$
DECLARE
  affected_count INTEGER;
BEGIN
  UPDATE render_tasks
  SET
    status = 'failed',
    error_code = 'TIMEOUT',
    error_message = 'Task exceeded deadline'
  WHERE
    status IN ('queued', 'submitted', 'running', 'uploading')
    AND deadline IS NOT NULL
    AND deadline < CURRENT_TIMESTAMP;

  GET DIAGNOSTICS affected_count = ROW_COUNT;
  RETURN affected_count;
END;
$$ LANGUAGE plpgsql;

-- ==================== 6. 数据约束说明 ====================

/*
状态枚举约束（应用层保证）：
- queued: 排队中，尚未提交到云端
- submitted: 已提交到云端，等待开始执行
- running: 云端处理中
- uploading: 下载输出并上传到COS
- succeeded: 完成
- failed: 失败
- cancelled: 已取消

存储提供商约束（应用层保证）：
- cos: 腾讯云COS
- oss: 阿里云OSS（备用）
- url: 外部图片URL
- base64: Base64编码图片

引擎约束（应用层保证）：
- runninghub: RunningHub + ComfyUI
- replicate: Replicate（未来扩展）
- modal: Modal（未来扩展）
*/

-- ==================== 7. 示例查询 ====================

-- 查询用户的所有任务
-- SELECT * FROM render_tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 50;

-- 查询指定状态的任务（用于轮询器）
-- SELECT * FROM render_tasks WHERE status IN ('queued', 'submitted', 'running', 'uploading') ORDER BY created_at ASC LIMIT 20;

-- 查询全局并发数（submitted + running）
-- SELECT COUNT(*) FROM render_tasks WHERE status IN ('submitted', 'running');

-- 查询单用户并发数
-- SELECT COUNT(*) FROM render_tasks WHERE user_id = ? AND status IN ('submitted', 'running');

-- 查询IO并发数
-- SELECT COUNT(*) FROM render_tasks WHERE status = 'uploading';

-- 标记超时任务
-- SELECT mark_timeout_render_tasks();

-- ==================== 8. 维护建议 ====================

/*
1. 定期清理旧任务（保留30天）：
   DELETE FROM render_tasks WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '30 days';

2. 定期运行超时回收（建议每分钟执行一次）：
   SELECT mark_timeout_render_tasks();

3. 监控表大小和索引效率：
   SELECT pg_size_pretty(pg_total_relation_size('render_tasks')) AS total_size;

4. 分析查询性能：
   EXPLAIN ANALYZE SELECT * FROM render_tasks WHERE status = 'running';
*/
