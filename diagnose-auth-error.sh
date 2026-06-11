#!/bin/bash

echo "========================================="
echo "🔍 炫彩智星 - 认证错误诊断脚本"
echo "========================================="
echo ""

# 1. 检查 PM2 服务状态
echo "📊 Step 1: 检查 PM2 服务状态"
echo "-----------------------------------------"
pm2 status
echo ""

# 2. 检查后端服务日志（最近50行）
echo "📝 Step 2: 检查后端服务日志"
echo "-----------------------------------------"
pm2 logs dazzling-star-backend --lines 50 --nostream
echo ""

# 3. 检查数据库连接
echo "🗄️  Step 3: 检查数据库连接"
echo "-----------------------------------------"
PGPASSWORD=Zhxf8504 psql -U postgres -d dazzling_star -c "SELECT 1 AS connection_test;" 2>&1
if [ $? -eq 0 ]; then
    echo "✅ 数据库连接正常"
else
    echo "❌ 数据库连接失败"
fi
echo ""

# 4. 检查用户表
echo "👤 Step 4: 检查用户表"
echo "-----------------------------------------"
PGPASSWORD=Zhxf8504 psql -U postgres -d dazzling_star -c "SELECT COUNT(*) AS user_count FROM users;" 2>&1
echo ""

# 5. 检查环境变量配置
echo "⚙️  Step 5: 检查后端环境变量"
echo "-----------------------------------------"
if [ -f "/www/wwwroot/dazzling-star/backend/.env" ]; then
    echo "✅ .env 文件存在"
    echo "配置内容（隐藏敏感信息）："
    cat /www/wwwroot/dazzling-star/backend/.env | grep -E "^(DB_|JWT_|PORT)" | sed 's/=.*/=***/'
else
    echo "❌ .env 文件不存在"
fi
echo ""

# 6. 检查端口占用
echo "🔌 Step 6: 检查端口占用"
echo "-----------------------------------------"
netstat -tlnp | grep -E ":(3001|3002|5432)" || echo "未找到相关端口监听"
echo ""

# 7. 检查 Nginx 配置
echo "🌐 Step 7: 检查 Nginx 状态"
echo "-----------------------------------------"
systemctl status nginx --no-pager | head -10
echo ""

echo "========================================="
echo "✅ 诊断完成"
echo "========================================="
echo ""
echo "💡 如果发现问题，请执行以下操作："
echo "   1. 数据库连接失败 → 检查 PostgreSQL 服务"
echo "   2. 后端服务异常 → pm2 restart dazzling-star-backend"
echo "   3. 环境变量缺失 → 补充 .env 文件"
echo ""
