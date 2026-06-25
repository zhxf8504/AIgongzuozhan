import express, { Request, Response, NextFunction } from 'express';
import http from 'http';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { Pool } from 'pg';
import { config } from './config';
import { apiLogger } from './middlewares/apiLogger';


// Import routes
import authRoutes from './routes/auth';
import pointsRoutes from './routes/points';
import adminRoutes from './routes/admin';
import uploadRoutes from './routes/upload';
import proxyRoutes from './routes/proxy';
import generationRoutes from './routes/generation';
import workflowRoutes from './routes/workflows';
import storyboardRoutes from './routes/storyboard';
import diagnosticsRoutes from './routes/diagnostics';
import rechargeRoutes from './routes/recharge';
import messageRoutes from './routes/messages';
import blendEnhancedRoutes from './routes/blendEnhanced';
import pricingRoutes from './routes/pricing';
import sd2Routes from './routes/sd2';
import runninghubRoutes from './routes/runninghub';

// Import cloud render services
import { RenderTaskService } from './services/cloudRender/RenderTaskService';
import { RenderTaskPoller } from './services/cloudRender/RenderTaskPoller';
import { RenderTaskTimeoutScanner } from './services/cloudRender/RenderTaskTimeoutScanner';
import { createRenderTaskRoutes, createAuthMiddleware } from './routes/renderTasks';

// v4.5 统一退点：退点通知路由 + 同步退点巡检器
import refundNotificationsRoutes from './routes/refundNotifications';
import { SyncRefundChecker } from './services/unifiedRefund/SyncRefundChecker';
// 图片生成（前端直扣点路径）孤儿扣点兜底退点扫描器
import { OrphanConsumeRefundChecker } from './services/unifiedRefund/OrphanConsumeRefundChecker';

// Initialize Express app
const app = express();

// Initialize database pool for cloud render
const pool = new Pool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.database,
  user: config.database.user,
  password: config.database.password,
  max: 20,
});

// Initialize cloud render services
const taskService = new RenderTaskService(pool);
const poller = new RenderTaskPoller(pool);
poller.start(120000); // 120秒轮询间隔（优化后降低77%请求频率）
// v4.5：超时阈值改为配置项（环境变量 RENDER_TASK_TIMEOUT_MINUTES，默认 30 分钟），无参构造
const timeoutScanner = new RenderTaskTimeoutScanner();
timeoutScanner.start(60000); // 每 60s 扫描一次卡死任务，标 failed:timeout 并交统一退点服务退点

// v4.5：同步退点巡检器（扫描 generation_tasks 超时/失败任务，交 UnifiedRefundService 退点）
// 超时阈值 SYNC_TASK_TIMEOUT_MINUTES（默认 30 分钟），可由环境变量覆盖
const syncRefundChecker = new SyncRefundChecker(pool);
syncRefundChecker.start(60000); // 每 60s 巡检一次

// 图片生成（前端直扣点、不建任务表路径）孤儿扣点兜底退点扫描器：
// 失败时前端只弹窗、不退点；扣点后超过 15 分钟（ORPHAN_REFUND_TIMEOUT_MINUTES 可覆盖）
// 仍未成功结算(settled_at IS NULL)且未退点者，由本扫描器幂等退点。
const orphanRefundChecker = new OrphanConsumeRefundChecker(pool);
orphanRefundChecker.start(60000); // 每 60s 巡检一次

console.log('✅ Cloud render services initialized');

// ===========================================
// 定时清理超过 3 天的生成记录
// ===========================================
async function cleanupOldGenerations() {
  try {
    const result = await pool.query(
      `DELETE FROM generations
       WHERE created_at < NOW() - INTERVAL '3 days'`
    );
    const deletedCount = result.rowCount || 0;
    if (deletedCount > 0) {
      console.log(`[定时清理] 已删除 ${deletedCount} 条超过 3 天的生成记录`);
    }
  } catch (error) {
    console.error('[定时清理] 清理生成记录失败:', error);
  }
}

// 每 1 小时执行一次清理任务
setInterval(cleanupOldGenerations, 60 * 60 * 1000);

// 启动时执行一次清理
cleanupOldGenerations();

// ===========================================
// Middleware
// ===========================================

// Trust proxy - 必须在所有其他中间件之前设置
// 因为我们使用 Nginx 反向代理
app.set('trust proxy', 1);

// CORS
app.use(
  cors({
    origin: config.cors.origin,
    credentials: true,
  })
);

// Body parser
app.use(express.json({ limit: '50mb' })); // 支持大型Base64图片
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting - 分层限制策略
// 1. 全局限制（宽松）
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 500, // 每15分钟最多500个请求
  message: '请求过于频繁，请稍后再试',
  standardHeaders: true,
  legacyHeaders: false,
});

// 2. 认证接口限制（严格）
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 10, // 每15分钟最多10次登录/注册尝试
  message: '登录/注册尝试次数过多，请15分钟后再试',
  skipSuccessfulRequests: true, // 成功的请求不计数
});

// 3. 查询接口限制（中等）
const readLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5分钟
  max: 100, // 每5分钟最多100次查询
  message: '查询频率过高，请稍后再试',
});

// 4. 写入接口限制（中等偏严）
const writeLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5分钟
  max: 50, // 每5分钟最多50次写入
  message: '操作频率过高，请稍后再试',
});

// 应用全局限制
app.use('/api/', globalLimiter);

// Request logging (console)
app.use((req: Request, res: Response, next: NextFunction) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// API logging (database)
app.use('/api/', apiLogger);

// ===========================================
// Routes
// ===========================================

// Health check
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

// API routes
app.use('/api/auth', authLimiter, authRoutes); // 登录/注册 - 严格限制
app.use('/api/points', pointsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', writeLimiter, uploadRoutes); // 上传 - 写入限制
app.use('/api/proxy', proxyRoutes);
app.use('/api/generations', writeLimiter, generationRoutes); // 生成任务 - 写入限制
app.use('/api/workflows', workflowRoutes);
app.use('/api/storyboard', storyboardRoutes);
app.use('/api/recharge', rechargeRoutes);
app.use('/api/messages', messageRoutes);

// Blend enhanced route
app.use('/api/blend-enhanced', writeLimiter, blendEnhancedRoutes);

// Pricing routes
app.use('/api/pricing', pricingRoutes);
app.use('/api/sd2', sd2Routes);

// Cloud render routes (with auth middleware)
app.use('/api/render-tasks', createAuthMiddleware(), createRenderTaskRoutes(taskService));

// RunningHub request-refund route (for DETAIL_REFINE / MULTI_ANGLE / ZIYOU_VIDEO)
app.use('/api/runninghub', writeLimiter, runninghubRoutes);

// v4.5 统一退点：退点通知列表/已读
app.use('/api/refund-notifications', refundNotificationsRoutes);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Error:', err);

  if (err.name === 'ValidationError') {
    return res.status(400).json({ error: err.message });
  }

  if (err.name === 'UnauthorizedError') {
    return res.status(401).json({ error: 'Invalid token' });
  }

  res.status(500).json({ error: 'Internal server error' });
});

// ===========================================
// Start server
// ===========================================

const PORT = config.port;

// 创建 HTTP 服务器（替代 app.listen）
const server = http.createServer(app);

// 禁用 keep-alive（修复 HTTP/2 协议错误的关键）
server.keepAliveTimeout = 0;
server.headersTimeout = 65000;

// 连接超时保护
server.setTimeout(600000); // 10 分钟超时

// 客户端错误处理
server.on('clientError', (err, socket) => {
  console.error('[Server] Client error:', err.message);
  if (socket.writable) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║                                                        ║');
  console.log('║   ✨ 微影物语AI短剧工作站 - Backend Server           ║');
  console.log('║                                                        ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
  console.log(`📝 Environment: ${config.nodeEnv}`);
  console.log(`🗄️  Database: ${config.database.host}:${config.database.port}`);
  console.log(`🔧 Keep-Alive: 已禁用 (修复 HTTP/2 协议错误)`);
  console.log('');
  console.log('Available endpoints:');
  console.log('  GET  /health              - Health check');
  console.log('  POST /api/auth/register   - User registration');
  console.log('  POST /api/auth/login      - User login');
  console.log('  GET  /api/auth/me         - Get current user');
  console.log('  GET  /api/points/balance  - Get points balance');
  console.log('  POST /api/points/consume  - Consume points');
  console.log('  POST /api/upload          - Upload image (multipart)');
  console.log('  POST /api/upload/base64   - Upload base64 image');
  console.log('  POST /api/upload/batch    - Batch upload images');
  console.log('  GET  /api/admin/users     - Get users (admin)');
  console.log('  GET  /api/admin/stats     - Get statistics (admin)');
  console.log('  POST /api/render-tasks    - Create render task');
  console.log('  GET  /api/render-tasks/:id - Get render task status');
  console.log('');
  console.log('💡 Tip: Run `npm run migrate` to initialize database');
  console.log('');
});

export default app;
