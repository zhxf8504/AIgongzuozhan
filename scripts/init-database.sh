#!/bin/bash

# 炫彩智星AI短剧工作站 - 数据库初始化脚本
# 用途：在服务器上创建PostgreSQL数据库并导入表结构

echo "🗄️  开始初始化 dazzling_star 数据库..."

# 数据库配置
DB_NAME="dazzling_star"
DB_USER="juxian12345"
DB_PASSWORD="zhxf8504"
SCHEMA_FILE="./backend/src/database/schema.sql"

# 检查schema.sql文件是否存在
if [ ! -f "$SCHEMA_FILE" ]; then
    echo "❌ 错误：找不到 schema.sql 文件"
    echo "   请确保在项目根目录运行此脚本"
    exit 1
fi

echo "📝 步骤 1/3：创建数据库 $DB_NAME"
# 以postgres用户身份创建数据库
sudo -u postgres psql << EOF
-- 检查数据库是否已存在
SELECT 'CREATE DATABASE $DB_NAME'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$DB_NAME')\gexec

-- 授权用户
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
EOF

if [ $? -eq 0 ]; then
    echo "✅ 数据库创建成功（或已存在）"
else
    echo "❌ 数据库创建失败"
    exit 1
fi

echo ""
echo "📝 步骤 2/3：导入数据库表结构"
# 导入schema
PGPASSWORD=$DB_PASSWORD psql -U $DB_USER -d $DB_NAME -f "$SCHEMA_FILE"

if [ $? -eq 0 ]; then
    echo "✅ 表结构导入成功"
else
    echo "❌ 表结构导入失败"
    exit 1
fi

echo ""
echo "📝 步骤 3/3：验证数据库表"
# 列出所有表
PGPASSWORD=$DB_PASSWORD psql -U $DB_USER -d $DB_NAME -c "\dt"

echo ""
echo "✅ 数据库初始化完成！"
echo ""
echo "📊 数据库信息："
echo "   名称：$DB_NAME"
echo "   用户：$DB_USER"
echo "   主机：localhost:5432"
echo ""
echo "💡 提示：如果需要删除数据库重新初始化，请运行："
echo "   sudo -u postgres psql -c \"DROP DATABASE IF EXISTS $DB_NAME;\""
