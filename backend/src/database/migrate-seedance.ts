/**
 * Seedance 2.0 分镜系统数据库迁移脚本
 * 执行方式: npm run migrate:seedance
 */

import fs from 'fs';
import path from 'path';
import pool from './pool';

async function migrateSeedance() {
  try {
    console.log('🎬 Starting Seedance 2.0 database migration...\n');

    // 读取迁移 SQL 文件
    const migrationPath = path.join(__dirname, 'migrations', '002_add_storyboard_tables.sql');
    console.log(`📄 Reading migration file: ${migrationPath}`);

    const migrationSQL = fs.readFileSync(migrationPath, 'utf-8');

    // 执行迁移
    console.log('⚙️  Executing migration SQL...');
    const result = await pool.query(migrationSQL);

    console.log('\n✅ Seedance 2.0 migration completed successfully!');
    console.log('\n📊 Tables created:');
    console.log('   1. storyboard_projects - 分镜项目表');
    console.log('   2. director_analyses - 导演分析产出表');
    console.log('   3. character_prompts - 人物提示词库表');
    console.log('   4. scene_prompts - 场景提示词库表');
    console.log('   5. seedance_prompts - Seedance 提示词产出表');
    console.log('   6. review_logs - 审核日志表\n');

    process.exit(0);
  } catch (error: any) {
    console.error('\n❌ Seedance 2.0 migration failed:');
    console.error('Error name:', error.name);
    console.error('Error message:', error.message);

    // 如果是 AggregateError, 显示所有错误
    if (error.errors && Array.isArray(error.errors)) {
      console.error('\nDetailed errors:');
      error.errors.forEach((err: any, index: number) => {
        console.error(`\n  Error ${index + 1}:`);
        console.error('    Name:', err.name);
        console.error('    Message:', err.message);
        console.error('    Code:', err.code);
        if (err.detail) console.error('    Detail:', err.detail);
        if (err.hint) console.error('    Hint:', err.hint);
        if (err.position) console.error('    Position:', err.position);
      });
    }

    console.error('\nStack trace:', error.stack);
    process.exit(1);
  }
}

migrateSeedance();
