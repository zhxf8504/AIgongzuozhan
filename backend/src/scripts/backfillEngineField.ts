import pool from '../database/pool';

/**
 * 为 api_logs 表中 engine 为 NULL 的现有记录回填引擎字段
 * 根据 endpoint 路径推断引擎名称
 * 
 * 注意：Express 路由匹配会 strip 前缀，所以存储的是最终路径
 * 例如 /api/proxy/kegeai/image → /kegeai/image
 */
async function backfillEngineField() {
  try {
    console.log('🔧 开始回填 api_logs.engine 字段...');

    const result = await pool.query(`
      UPDATE api_logs
      SET engine = CASE
        -- KegeAI 引擎（各种路径模式）
        WHEN endpoint LIKE '/kegeai/%' OR endpoint LIKE '/kege/%' OR endpoint LIKE '/kegeai-image/%'
          THEN 'kegeai'
        -- Volcano 引擎
        WHEN endpoint LIKE '/volcano/%'
          THEN 'volcano'
        -- MiniMax 引擎
        WHEN endpoint LIKE '/minimax/%' OR endpoint LIKE '/video/%'
          THEN 'minimax'
        -- Pollo 引擎
        WHEN endpoint LIKE '/pollo/%'
          THEN 'pollo'
        -- RunningHub 引擎
        WHEN endpoint LIKE '/runninghub/%' OR endpoint LIKE '/rh/%'
          THEN 'runninghub'
        -- 灵感对话（走 KegeAI）
        WHEN endpoint LIKE '/inspiration/%'
          THEN 'kegeai'
        ELSE NULL
      END
      WHERE engine IS NULL OR engine = ''
    `);

    console.log(`✅ 回填完成，影响行数: ${result.rowCount || 0}`);
  } catch (error: any) {
    console.error('❌ 回填失败:', error.message);
  } finally {
    process.exit(0);
  }
}

backfillEngineField();
