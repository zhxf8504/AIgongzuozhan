import { Pool } from 'pg';

/**
 * 消息系统数据库迁移
 * 创建消息表用于管理员向用户发送站内消息
 */
export async function migrateMessages(pool: Pool): Promise<void> {
  console.log('🔧 Running messages migration...');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS messages (
      id SERIAL PRIMARY KEY,
      sender_id INTEGER, -- NULL 表示系统消息
      target_user_id INTEGER, -- NULL 表示发送给所有用户
      title VARCHAR(255) NOT NULL,
      content TEXT NOT NULL,
      type VARCHAR(50) DEFAULT 'announcement', -- announcement, notification, system
      is_read BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      read_at TIMESTAMP,
      expires_at TIMESTAMP,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_messages_target_user ON messages(target_user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_is_read ON messages(is_read);
    CREATE INDEX IF NOT EXISTS idx_messages_type ON messages(type);
  `);

  console.log('✅ Messages migration completed');
}
