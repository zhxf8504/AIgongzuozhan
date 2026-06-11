/**
 * 模型定价系统迁移脚本
 *
 * 创建表：model_prices, agent_price_overrides, agents
 * 修改表：users 新增 agent_id 字段
 *
 * 运行方式: npx tsx src/database/migrate-pricing.ts
 */
import { pool } from './pool';

async function migrate() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. 模型基础价格表（从分销后台同步）
    await client.query(`
      CREATE TABLE IF NOT EXISTS model_prices (
        id SERIAL PRIMARY KEY,
        model_id VARCHAR(100) UNIQUE NOT NULL,
        model_name VARCHAR(100) NOT NULL,
        base_points INTEGER NOT NULL,
        float_up DECIMAL(5,2) DEFAULT 30.00,
        float_down DECIMAL(5,2) DEFAULT 10.00,
        enabled BOOLEAN DEFAULT true,
        sort_order INTEGER DEFAULT 0,
        synced_at TIMESTAMP DEFAULT NOW(),
        updated_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log('✅ model_prices 表已创建');

    // 2. 分销商自定义价格表（从分销后台同步）
    await client.query(`
      CREATE TABLE IF NOT EXISTS agent_price_overrides (
        id SERIAL PRIMARY KEY,
        agent_id VARCHAR(100) NOT NULL,
        model_id VARCHAR(100) NOT NULL,
        current_points_price INTEGER NOT NULL,
        synced_at TIMESTAMP DEFAULT NOW(),
        UNIQUE(agent_id, model_id)
      );
    `);
    console.log('✅ agent_price_overrides 表已创建');

    // 3. 分销商注册表（从分销后台同步）
    await client.query(`
      CREATE TABLE IF NOT EXISTS agents (
        id SERIAL PRIMARY KEY,
        agent_id VARCHAR(100) UNIQUE NOT NULL,
        agent_name VARCHAR(100),
        status VARCHAR(20) DEFAULT 'approved',
        synced_at TIMESTAMP DEFAULT NOW()
      );
    `);
    console.log('✅ agents 表已创建');

    // 4. 用户表新增 agent_id 字段
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS agent_id VARCHAR(100) DEFAULT NULL;
    `);
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_users_agent_id ON users(agent_id);
    `);
    console.log('✅ users 表已添加 agent_id 字段');

    // 5. 插入种子数据（当前工作站所有模型的默认价格）
    await client.query(`
      INSERT INTO model_prices (model_id, model_name, base_points, sort_order) VALUES
        ('gpt-image-2', 'GPT Image 2', 50, 1),
        ('gemini-3-pro-image-preview', 'Gemini 3 Pro', 50, 2),
        ('gpt-4o-image-vip', 'GPT-4o Image VIP', 50, 3),
        ('doubao-seedream-5-0-260128', 'Seedream 5.0 Lite', 50, 4),
        ('veo3.1-pro', 'Veo 3.1 Pro', 400, 10),
        ('veo-3.1-fast', 'Veo 3.1 Fast', 300, 11),
        ('grok-video-3-10s', 'Grok Video 3', 400, 12),
        ('doubao-seedance-1-5-pro', 'Seedance 1.5 Pro', 400, 13),
        ('doubao-seedance-1-0-pro-fast', 'Seedance 1.0 Fast', 300, 14),
        ('MiniMax-Hailuo-02', 'Hailuo 02', 400, 15),
        ('MiniMax-Hailuo-2.3', 'Hailuo 2.3', 400, 16),
        ('doubao-seedance-2-0-260128', 'Seedance 2.0 旗舰', 200, 20),
        ('doubao-seedance-2-0-fast-260128', 'Seedance 2.0 Fast', 160, 21),
        ('sd2-720p-fast', 'SD2 720p Fast', 90, 30),
        ('sd2-720p', 'SD2 720p', 100, 31),
        ('sd2-1080p-fast', 'SD2 1080p Fast', 150, 32),
        ('sd2-1080p', 'SD2 1080p', 200, 33),
        ('super_res', '超分辨率', 100, 40),
        ('detail_refine', '细节重绘', 100, 41),
        ('multi_angle', '多角度调整', 50, 42),
        ('blend', '溶图融合', 60, 43),
        ('director_analysis', '导演分析', 20, 50),
        ('art_design', '服化道设计', 20, 51),
        ('seedance_prompts', '分镜编写', 20, 52),
        ('storyboard_grid', '故事分镜', 100, 53),
        ('inspiration_chat', '灵感对话', 40, 54),
        ('storyboard_generate', '9宫格分镜生成', 50, 55),
        ('storyboard_expand', '分镜格子展开', 1, 56)
      ON CONFLICT (model_id) DO NOTHING;
    `);
    console.log('✅ 种子数据已插入');

    await client.query('COMMIT');
    console.log('\n🎉 迁移完成！');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ 迁移失败:', error);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

migrate();
