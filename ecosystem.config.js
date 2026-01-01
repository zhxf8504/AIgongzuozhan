/**
 * PM2 配置文件
 * 用于管理上传服务器和定时清理任务
 *
 * 使用方法:
 * - 启动所有服务: pm2 start ecosystem.config.js
 * - 查看状态: pm2 status
 * - 查看日志: pm2 logs upload-server
 * - 重启服务: pm2 restart upload-server
 * - 停止服务: pm2 stop upload-server
 * - 删除服务: pm2 delete upload-server
 */

module.exports = {
  apps: [
    {
      // 上传服务器
      name: 'upload-server',
      script: './server/upload-server.js',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      max_memory_restart: '500M',
      env: {
        NODE_ENV: 'production',
        PORT: 3002
      },
      error_file: '/www/wwwroot/upload-service/logs/upload-server-error.log',
      out_file: '/www/wwwroot/upload-service/logs/upload-server-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s'
    },
    {
      // 定时清理任务（每小时执行一次）
      name: 'cleanup-images',
      script: './server/cleanup-old-images.js',
      instances: 1,
      exec_mode: 'fork',
      cron_restart: '0 * * * *', // 每小时执行一次
      autorestart: false, // cron模式下不自动重启
      watch: false,
      env: {
        NODE_ENV: 'production'
      },
      error_file: '/www/wwwroot/upload-service/logs/cleanup-images-error.log',
      out_file: '/www/wwwroot/upload-service/logs/cleanup-images-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss'
    }
  ]
};
