#!/bin/bash
# Nginx限流配置修复脚本
# 目的：放宽速率限制，减少429错误

echo "开始修复Nginx限流配置..."

# 备份当前配置
cp /www/server/panel/vhost/nginx/juxian12345.cn.conf /www/server/panel/vhost/nginx/juxian12345.cn.conf.backup.$(date +%Y%m%d-%H%M%S)

# 修改限流配置
# 将 limit_conn perip 20 改为 50（允许更多并发连接）
# 将 limit_req zone=api burst=10 改为 burst=50（允许更多突发请求）

sed -i 's/limit_conn perip 20;/limit_conn perip 50;  # 放宽并发限制 - v3.5.1/g' /www/server/panel/vhost/nginx/juxian12345.cn.conf
sed -i 's/limit_req zone=api burst=10/limit_req zone=api burst=50/g' /www/server/panel/vhost/nginx/juxian12345.cn.conf

echo "✅ 配置已更新："
echo "  - 并发连接数：20 → 50"
echo "  - 突发请求数：10 → 50"

# 检查配置语法
nginx -t

if [ $? -eq 0 ]; then
    echo "✅ 配置语法正确"
    echo "重载Nginx..."
    nginx -s reload
    echo "✅ Nginx已重载！"
else
    echo "❌ 配置语法错误，请检查"
    exit 1
fi
