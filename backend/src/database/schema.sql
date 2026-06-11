-- 炫彩智星AI短剧工作站 数据库迁移脚本
-- 版本: 1.0.0
-- 日期: 2025-12-28

-- ===========================================
-- 1. 用户表
-- ===========================================
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  phone VARCHAR(20) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  status VARCHAR(20) DEFAULT 'reviewing' CHECK (status IN ('reviewing', 'active', 'disabled')),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_phone ON users(phone);
CREATE INDEX idx_users_status ON users(status);

-- ===========================================
-- 2. 点数记录表
-- ===========================================
CREATE TABLE IF NOT EXISTS points_records (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('recharge', 'consume', 'bonus', 'adjust', 'refund')),
  amount INTEGER NOT NULL, -- 正数为增加，负数为减少
  balance_after INTEGER NOT NULL, -- 操作后的余额
  description TEXT,
  related_id VARCHAR(100), -- 关联ID（订单ID、生成记录ID等）
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_points_records_user_id ON points_records(user_id);
CREATE INDEX idx_points_records_type ON points_records(type);
CREATE INDEX idx_points_records_created_at ON points_records(created_at);

-- ===========================================
-- 3. 用户点数余额表（冗余设计，提高查询性能）
-- ===========================================
CREATE TABLE IF NOT EXISTS user_points (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER DEFAULT 0 NOT NULL CHECK (balance >= 0),
  total_recharged INTEGER DEFAULT 0 NOT NULL,
  total_consumed INTEGER DEFAULT 0 NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ===========================================
-- 4. 充值订单表
-- ===========================================
CREATE TABLE IF NOT EXISTS recharge_orders (
  id SERIAL PRIMARY KEY,
  order_no VARCHAR(50) UNIQUE NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount DECIMAL(10, 2) NOT NULL, -- 人民币金额
  points INTEGER NOT NULL, -- 获得点数
  payment_method VARCHAR(20) CHECK (payment_method IN ('alipay', 'wechat')),
  status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'cancelled')),
  trade_no VARCHAR(100), -- 支付平台交易号
  paid_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_recharge_orders_user_id ON recharge_orders(user_id);
CREATE INDEX idx_recharge_orders_order_no ON recharge_orders(order_no);
CREATE INDEX idx_recharge_orders_status ON recharge_orders(status);

-- ===========================================
-- 5. 工作流保存表
-- ===========================================
CREATE TABLE IF NOT EXISTS workflows (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  data_json JSONB NOT NULL, -- 存储节点和连接数据
  thumbnail_url TEXT, -- 缩略图URL
  is_shared BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_workflows_user_id ON workflows(user_id);
CREATE INDEX idx_workflows_is_shared ON workflows(is_shared);

-- ===========================================
-- 6. 提示词模板表
-- ===========================================
CREATE TABLE IF NOT EXISTS prompt_templates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  prompt_text TEXT NOT NULL,
  type VARCHAR(50), -- 'character', 'scene', 'blend', 'director', 'storyboard', 'video'
  is_shared BOOLEAN DEFAULT FALSE,
  usage_count INTEGER DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_prompt_templates_user_id ON prompt_templates(user_id);
CREATE INDEX idx_prompt_templates_type ON prompt_templates(type);
CREATE INDEX idx_prompt_templates_is_shared ON prompt_templates(is_shared);

-- ===========================================
-- 7. 生成记录表
-- ===========================================
CREATE TABLE IF NOT EXISTS generations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('image', 'video')),
  engine VARCHAR(50), -- 'kegeai', 'volcano', 'minimax', 'pollo'
  model VARCHAR(100),
  prompt TEXT,
  result_url TEXT,
  points_consumed INTEGER NOT NULL,
  status VARCHAR(20) DEFAULT 'success' CHECK (status IN ('success', 'failed')),
  error_message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_generations_user_id ON generations(user_id);
CREATE INDEX idx_generations_type ON generations(type);
CREATE INDEX idx_generations_created_at ON generations(created_at);

-- ===========================================
-- 8. API调用日志表
-- ===========================================
CREATE TABLE IF NOT EXISTS api_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  endpoint VARCHAR(255) NOT NULL,
  method VARCHAR(10) NOT NULL,
  engine VARCHAR(50),
  model VARCHAR(100),
  status_code INTEGER,
  response_time_ms INTEGER,
  error_msg TEXT,
  ip_address VARCHAR(45),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_api_logs_user_id ON api_logs(user_id);
CREATE INDEX idx_api_logs_endpoint ON api_logs(endpoint);
CREATE INDEX idx_api_logs_created_at ON api_logs(created_at);

-- ===========================================
-- 9. 系统配置表
-- ===========================================
CREATE TABLE IF NOT EXISTS system_config (
  key VARCHAR(100) PRIMARY KEY,
  value TEXT NOT NULL,
  description TEXT,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 插入默认配置
INSERT INTO system_config (key, value, description) VALUES
  ('points_per_yuan', '50', '每1元人民币兑换的点数'),
  ('image_generation_cost', '10', '生成1张图片消耗的点数'),
  ('video_generation_cost', '200', '生成1个视频消耗的点数'),
  ('new_user_bonus', '10000', '新用户注册赠送的点数')
ON CONFLICT (key) DO NOTHING;

-- ===========================================
-- 触发器: 自动更新 updated_at
-- ===========================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_points_updated_at BEFORE UPDATE ON user_points
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_recharge_orders_updated_at BEFORE UPDATE ON recharge_orders
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_workflows_updated_at BEFORE UPDATE ON workflows
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_prompt_templates_updated_at BEFORE UPDATE ON prompt_templates
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ===========================================
-- 10. 站内消息表
-- ===========================================
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  sender_id INTEGER REFERENCES users(id) ON DELETE SET NULL, -- NULL 表示系统消息
  target_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, -- NULL 表示发送给所有用户
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  type VARCHAR(50) DEFAULT 'announcement', -- announcement, notification, system
  is_read BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  read_at TIMESTAMP,
  expires_at TIMESTAMP
);

CREATE INDEX idx_messages_target_user ON messages(target_user_id);
CREATE INDEX idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX idx_messages_is_read ON messages(is_read);
CREATE INDEX idx_messages_type ON messages(type);

-- ===========================================
-- 完成
-- ===========================================
SELECT 'Database migration completed successfully!' AS status;
