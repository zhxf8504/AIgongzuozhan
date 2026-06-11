/**
 * 工作流数据存储表DDL
 * 版本：v1.0.0
 * 创建日期：2026-01-22
 * 用途：解决localStorage配额超限问题，实现后端存储
 *
 * PostgreSQL数据库表定义
 */

-- ==================== 1. 创建workflows表 ====================
CREATE TABLE IF NOT EXISTS workflows (
  -- 主键
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- 用户ID（关联users表）
  user_id BIGINT NOT NULL,

  -- 工作流基本信息
  name VARCHAR(255) NOT NULL,                           -- 工作流名称
  description TEXT,                                     -- 工作流描述（可选）

  -- 工作流数据（JSONB格式，支持完整数据存储）
  nodes_data JSONB NOT NULL DEFAULT '[]'::jsonb,       -- 节点数据（包括图片、视频、提示词等所有内容）
  connections_data JSONB NOT NULL DEFAULT '[]'::jsonb, -- 连接关系数据

  -- 元数据
  thumbnail TEXT,                                       -- 缩略图URL（用于列表展示，可选）
  node_count INTEGER DEFAULT 0,                         -- 节点数量（便于快速查询）
  data_size BIGINT DEFAULT 0,                          -- 数据大小（字节，用于统计）

  -- 时间戳
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ==================== 2. 创建索引 ====================

-- 用户ID索引（用于查询用户的工作流列表）
CREATE INDEX IF NOT EXISTS idx_workflows_user_id
ON workflows (user_id);

-- 用户+创建时间复合索引（用于按时间排序查询）
CREATE INDEX IF NOT EXISTS idx_workflows_user_created
ON workflows (user_id, created_at DESC);

-- 名称模糊搜索索引（使用GIN索引支持全文搜索）
CREATE INDEX IF NOT EXISTS idx_workflows_name_gin
ON workflows USING gin (to_tsvector('simple', name));

-- ==================== 3. 创建更新时间触发器 ====================

-- 创建触发器函数：自动更新updated_at字段
CREATE OR REPLACE FUNCTION update_workflows_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 创建触发器
DROP TRIGGER IF EXISTS trigger_update_workflows_updated_at ON workflows;
CREATE TRIGGER trigger_update_workflows_updated_at
BEFORE UPDATE ON workflows
FOR EACH ROW
EXECUTE FUNCTION update_workflows_updated_at();

-- ==================== 4. 创建辅助查询函数 ====================

-- 函数：获取用户的工作流数量
CREATE OR REPLACE FUNCTION count_workflows_by_user(
  p_user_id BIGINT
)
RETURNS INTEGER AS $$
BEGIN
  RETURN (
    SELECT COUNT(*)::INTEGER
    FROM workflows
    WHERE user_id = p_user_id
  );
END;
$$ LANGUAGE plpgsql;

-- 函数：计算用户的总数据大小
CREATE OR REPLACE FUNCTION sum_workflows_size_by_user(
  p_user_id BIGINT
)
RETURNS BIGINT AS $$
BEGIN
  RETURN (
    SELECT COALESCE(SUM(data_size), 0)::BIGINT
    FROM workflows
    WHERE user_id = p_user_id
  );
END;
$$ LANGUAGE plpgsql;

-- ==================== 5. 数据约束说明 ====================

/*
nodes_data 字段结构（JSONB数组）：
[
  {
    "id": "node-uuid",
    "type": "IMAGE_GEN",
    "position": {"x": 100, "y": 200},
    "size": {"width": 300, "height": 400},
    "content": {
      "engine": "kegeai",
      "status": "completed",
      "image": "base64...",          // 完整保存
      "uploadedUrls": ["url1"],      // 完整保存
      "prompt": "...",               // 完整保存
      ... // 所有其他字段
    },
    "inputIds": [],
    "outputIds": [],
    "status": "idle",
    "locked": false
  },
  ...
]

connections_data 字段结构（JSONB数组）：
[
  {
    "id": "conn-uuid",
    "sourceNodeId": "node-1",
    "targetNodeId": "node-2",
    "sourcePosition": "bottom",
    "targetPosition": "top"
  },
  ...
]
*/

-- ==================== 6. 示例查询 ====================

-- 查询用户的所有工作流（按创建时间倒序）
-- SELECT id, name, description, node_count, created_at, updated_at
-- FROM workflows
-- WHERE user_id = ?
-- ORDER BY created_at DESC
-- LIMIT 50;

-- 查询单个工作流（包含完整数据）
-- SELECT * FROM workflows WHERE id = ?;

-- 按名称搜索工作流
-- SELECT id, name, description, node_count, created_at
-- FROM workflows
-- WHERE user_id = ? AND to_tsvector('simple', name) @@ to_tsquery('simple', ?)
-- ORDER BY created_at DESC;

-- 查询用户的工作流统计
-- SELECT
--   COUNT(*) as total_count,
--   SUM(node_count) as total_nodes,
--   SUM(data_size) as total_size
-- FROM workflows
-- WHERE user_id = ?;

-- ==================== 7. 维护建议 ====================

/*
1. 定期清理旧工作流（可选，根据业务需求）：
   DELETE FROM workflows WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '90 days';

2. 监控数据大小：
   SELECT
     user_id,
     COUNT(*) as workflow_count,
     pg_size_pretty(SUM(data_size)::bigint) as total_size
   FROM workflows
   GROUP BY user_id
   ORDER BY SUM(data_size) DESC
   LIMIT 10;

3. 监控表大小和索引效率：
   SELECT pg_size_pretty(pg_total_relation_size('workflows')) AS total_size;

4. 分析查询性能：
   EXPLAIN ANALYZE SELECT * FROM workflows WHERE user_id = 123 ORDER BY created_at DESC LIMIT 10;

5. 清理孤立数据（没有关联用户的工作流，如果有users表）：
   DELETE FROM workflows WHERE user_id NOT IN (SELECT id FROM users);
*/

-- ==================== 8. 数据安全 ====================

/*
注意事项：
1. nodes_data 中包含完整的图片、视频等数据，可能非常大（几MB到几十MB）
2. PostgreSQL 的 JSONB 字段理论上无大小限制，但建议单条记录不超过 100MB
3. 对于超大工作流，考虑：
   - 将图片/视频等大文件存储到 COS/OSS，只保存 URL
   - 或者实现分页加载机制
4. 备份策略：定期备份数据库，特别是 workflows 表
5. 访问控制：确保 API 层面正确验证 user_id，防止越权访问
*/
