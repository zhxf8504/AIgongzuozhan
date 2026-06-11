#!/bin/bash
# 重启后端服务器脚本

echo "🔄 重启 upload-server 服务..."

# 查找并停止现有进程
PID=$(lsof -ti:3003)

if [ ! -z "$PID" ]; then
  echo "⏹️  停止现有进程 (PID: $PID)"
  kill -9 $PID
  sleep 2
fi

# 启动服务器
echo "🚀 启动服务器..."
cd /www/wwwroot/dazzling-star/server
nohup node upload-server.cjs > upload-server.log 2>&1 &

sleep 2

# 检查启动状态
NEW_PID=$(lsof -ti:3003)

if [ ! -z "$NEW_PID" ]; then
  echo "✅ 服务器已启动 (PID: $NEW_PID)"
  echo "📝 日志文件: /www/wwwroot/dazzling-star/server/upload-server.log"
else
  echo "❌ 服务器启动失败，查看日志："
  tail -n 20 upload-server.log
fi
