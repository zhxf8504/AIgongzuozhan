/**
 * 后端服务主入口
 * 版本：v3.4.0
 * 更新日期：2026-01-18
 *
 * 集成云端渲染系统的完整后端服务
 */

import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { Pool } from 'pg';
import dotenv from 'dotenv';

// 云端渲染服务导入
import { cosService } from './services/cosService';
import { CloudRenderEngine } from './services/cloudRender/CloudRenderEngine';
import { RunningHubEngine } from './services/cloudRender/engines/RunningHubEngine';
import { RenderTaskService } from './services/cloudRender/RenderTaskService';
import { RenderTaskPoller } from './services/cloudRender/RenderTaskPoller';
import { createRenderTaskRoutes, createAuthMiddleware } from './routes/renderTasks';

// Seedance 2.0 分镜系统导入
import storyboardRoutes from './routes/storyboard';

// 加载环境变量
dotenv.config();

/**
 * 验证必需的环境变量
 */
function validateEnv(): void {
  const required = [
    'DB_HOST',
    'DB_NAME',
    'DB_USER',
    'DB_PASSWORD',
  ];

  const missing = required.filter(key => !process.env[key]);

  if (missing.length > 0) {
    console.warn('⚠️ Missing optional environment variables:', missing.join(', '));
    console.warn('Cloud render services may not work without proper configuration.');
  } else {
    console.log('✅ Environment variables validated');
  }
}

/**
 * 初始化数据库连接池
 */
function createDatabasePool(): Pool {
  const pool = new Pool({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME || 'dazzling_star',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  });

  // 测试连接
  pool.query('SELECT NOW()', (err, res) => {
    if (err) {
      console.error('❌ Database connection failed:', err);
      process.exit(1);
    } else {
      console.log('✅ Database connected:', res.rows[0].now);
    }
  });

  // 错误处理
  pool.on('error', (err) => {
    console.error('❌ Unexpected database error:', err);
  });

  return pool;
}

/**
 * 初始化云端渲染服务
 */
function initializeCloudRenderServices(pool: Pool) {
  console.log('\n🚀 Initializing cloud render services...\n');

  // 创建任务服务
  const taskService = new RenderTaskService(pool);
  console.log('✅ Task service created');

  // 创建并启动轮询器
  const poller = new RenderTaskPoller(pool);
  poller.start(120000); // 120秒轮询间隔（优化后降低77%请求频率）
  console.log('✅ Task poller started');

  return { taskService, poller };
}

/**
 * 创建并配置 Express 应用
 */
function createApp(taskService: any): Express {
  const app = express();

  // 中间件配置
  app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
  }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // 请求日志中间件
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      console.log(`${req.method} ${req.path} ${res.statusCode} ${duration}ms`);
    });
    next();
  });

  // 健康检查端点
  app.get('/health', (req: Request, res: Response) => {
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  // API 路由
  const authMiddleware = createAuthMiddleware();
  app.use('/api/render-tasks', authMiddleware, createRenderTaskRoutes(taskService));

  // Seedance 2.0 分镜系统路由
  app.use('/api/storyboard', storyboardRoutes);

  // 404 处理
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: 'Not Found',
      message: `Cannot ${req.method} ${req.path}`,
    });
  });

  // 全局错误处理
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error('❌ Server error:', err);
    res.status(err.status || 500).json({
      error: 'Internal Server Error',
      message: err.message || 'An unexpected error occurred',
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    });
  });

  return app;
}

/**
 * 启动服务器
 */
async function startServer() {
  try {
    console.log('\n🎬 Starting Dazzling Star Cloud Render Server v3.4.0\n');

    // 1. 验证环境变量
    validateEnv();

    // 2. 初始化数据库
    const pool = createDatabasePool();

    // 3. 初始化云端渲染服务
    const { taskService, poller } = initializeCloudRenderServices(pool);

    // 4. 创建 Express 应用
    const app = createApp(taskService);

    // 5. 启动服务器
    const PORT = parseInt(process.env.PORT || '3001');
    const server = app.listen(PORT, () => {
      console.log(`\n✅ Server is running on http://localhost:${PORT}`);
      console.log(`📊 Health check: http://localhost:${PORT}/health`);
      console.log(`🔧 API endpoint: http://localhost:${PORT}/api/render-tasks\n`);
    });

    // 6. 优雅关闭处理
    const shutdown = async (signal: string) => {
      console.log(`\n⚠️  Received ${signal}, shutting down gracefully...`);

      // 停止接受新请求
      server.close(() => {
        console.log('✅ HTTP server closed');
      });

      // 停止轮询器
      poller.stop();
      console.log('✅ Task poller stopped');

      // 关闭数据库连接
      await pool.end();
      console.log('✅ Database connections closed');

      console.log('👋 Shutdown complete\n');
      process.exit(0);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));

    // 未捕获异常处理
    process.on('uncaughtException', (err) => {
      console.error('❌ Uncaught Exception:', err);
      shutdown('uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
      shutdown('unhandledRejection');
    });

  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
}

// 启动服务器
if (require.main === module) {
  startServer();
}

export { startServer };
