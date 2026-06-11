// 在 server.ts 中添加这些导入和路由

// 添加到导入区域:
import { Pool } from 'pg';
import { RenderTaskService } from './services/cloudRender/RenderTaskService';
import { RenderTaskPoller } from './services/cloudRender/RenderTaskPoller';
import { createRenderTaskRoutes, createAuthMiddleware } from './routes/renderTasks';

// 在创建 Express app 后添加:
// 初始化数据库连接池
const pool = new Pool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.database,
  user: config.database.user,
  password: config.database.password,
  max: 20,
});

// 初始化渲染任务服务
const taskService = new RenderTaskService(pool);
const poller = new RenderTaskPoller(pool);
poller.start(3000);

// 添加到路由区域 (在其他路由之后):
app.use('/api/render-tasks', createAuthMiddleware(), createRenderTaskRoutes(taskService));
