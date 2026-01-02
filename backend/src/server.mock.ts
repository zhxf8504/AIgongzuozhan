import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { config } from './config';

// Import routes (使用mock版本)
import authRoutes from './routes/auth.mock';
import pointsRoutes from './routes/points.mock';
import adminRoutes from './routes/admin.mock';
import uploadRoutes from './routes/upload.mock';
import rechargeRoutes from './routes/recharge.mock';
import userRoutes from './routes/user.mock';

// Initialize Express app
const app = express();

// ===========================================
// Middleware
// ===========================================

// Trust proxy - 必须在所有其他中间件之前设置
app.set('trust proxy', 1);

// CORS
app.use(
  cors({
    origin: 'http://localhost:5174',
    credentials: true,
  })
);

// Body parser
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  max: config.rateLimit.max,
  message: 'Too many requests from this IP, please try again later',
});
app.use('/api/', limiter);

// Request logging
app.use((req: Request, res: Response, next: NextFunction) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ===========================================
// Routes
// ===========================================

// Health check
app.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    mode: 'MOCK',
    timestamp: new Date().toISOString(),
    version: '1.0.0',
  });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/points', pointsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/recharge', rechargeRoutes);
app.use('/api/user', userRoutes);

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

app.listen(PORT, () => {
  console.log('');
  console.log('╔════════════════════════════════════════════════════════╗');
  console.log('║                                                        ║');
  console.log('║   ✨ 炫彩智星AI短剧工作站 - Backend Server           ║');
  console.log('║      [MOCK MODE - No Database Required]               ║');
  console.log('║                                                        ║');
  console.log('╚════════════════════════════════════════════════════════╝');
  console.log('');
  console.log(`🚀 Server is running on http://localhost:${PORT}`);
  console.log(`📝 Environment: ${config.nodeEnv}`);
  console.log(`💾 Database: Mock (In-Memory)`);
  console.log('');
  console.log('📊 Pre-loaded Test Accounts:');
  console.log('  Admin:  admin@example.com / admin123 (100,000 points)');
  console.log('  User:   user@example.com  / admin123 (10,000 points)');
  console.log('');
  console.log('Available endpoints:');
  console.log('  GET  /health              - Health check');
  console.log('  POST /api/auth/register   - User registration');
  console.log('  POST /api/auth/login      - User login');
  console.log('  GET  /api/auth/me         - Get current user');
  console.log('  GET  /api/points/balance  - Get points balance');
  console.log('  GET  /api/points/history  - Get consumption history');
  console.log('  POST /api/points/consume  - Consume points');
  console.log('  POST /api/recharge/create - Create recharge order');
  console.log('  GET  /api/recharge/query  - Query order status');
  console.log('  GET  /api/recharge/history - Get recharge history');
  console.log('  GET  /api/user/profile    - Get user profile');
  console.log('  POST /api/user/change-password - Change password');
  console.log('  POST /api/upload/base64   - Upload base64 image (mock)');
  console.log('  GET  /api/admin/users     - Get users (admin)');
  console.log('  GET  /api/admin/stats     - Get statistics (admin)');
  console.log('');
  console.log('💡 Tip: Use test accounts above to test API');
  console.log('');
});

export default app;
