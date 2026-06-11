/**
 * Workflows表迁移脚本
 * 用于创建workflows表及相关索引、触发器、函数
 * 创建日期：2026-01-22
 */

import { Pool } from 'pg';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

// 加载环境变量
dotenv.config();

// 创建数据库连接池
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'dazzling_star',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '',
});

async function migrate() {
  const client = await pool.connect();

  try {
    console.log('🚀 开始执行workflows表迁移...\n');

    // 读取SQL文件
    const sqlFilePath = path.join(__dirname, '../../database/workflows.sql');
    const sql = fs.readFileSync(sqlFilePath, 'utf8');

    console.log('📄 读取SQL文件:', sqlFilePath);
    console.log('📊 SQL文件大小:', (sql.length / 1024).toFixed(2), 'KB\n');

    // 执行SQL
    console.log('⚙️  执行SQL语句...');
    await client.query(sql);

    console.log('\n✅ 迁移成功！\n');
    console.log('📋 已创建:');
    console.log('  - workflows 表');
    console.log('  - 5个索引');
    console.log('  - 更新时间触发器');
    console.log('  - 3个辅助函数\n');

    // 验证表是否创建成功
    const result = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_name = 'workflows'
    `);

    if (result.rows.length > 0) {
      console.log('✅ workflows 表已成功创建并验证\n');

      // 显示表结构
      const columns = await client.query(`
        SELECT column_name, data_type, character_maximum_length, is_nullable
        FROM information_schema.columns
        WHERE table_name = 'workflows'
        ORDER BY ordinal_position
      `);

      console.log('📋 表结构:');
      columns.rows.forEach(col => {
        const nullable = col.is_nullable === 'YES' ? 'NULL' : 'NOT NULL';
        const length = col.character_maximum_length ? `(${col.character_maximum_length})` : '';
        console.log(`  - ${col.column_name}: ${col.data_type}${length} ${nullable}`);
      });
      console.log();
    } else {
      console.error('❌ 表创建失败，未找到workflows表');
      process.exit(1);
    }

  } catch (error) {
    console.error('\n❌ 迁移失败:', error);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
    console.log('👋 数据库连接已关闭\n');
  }
}

// 执行迁移
migrate().catch(error => {
  console.error('❌ 未捕获的错误:', error);
  process.exit(1);
});
