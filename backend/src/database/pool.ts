import { Pool } from 'pg';
import { config } from '../config';

export const pool = new Pool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.database,
  user: config.database.user,
  password: config.database.password,

  // 连接池配置（30人团队优化 - v3.0.2）
  max: 50,                      // 最大连接数（从20提升到50，支持30人并发）
  min: 10,                      // 最小保持连接数（保持10个连接常驻）
  idleTimeoutMillis: 30000,     // 空闲连接30秒后释放
  connectionTimeoutMillis: 5000, // 连接超时5秒（从2秒增加到5秒）

  // 性能优化
  statement_timeout: 60000,     // SQL查询超时60秒
  query_timeout: 60000,         // 查询超时60秒
});

// 测试数据库连接
pool.on('connect', () => {
  console.log('✅ Database connected');
});

pool.on('error', (err) => {
  console.error('❌ Unexpected database error:', err);
  process.exit(-1);
});

export default pool;
