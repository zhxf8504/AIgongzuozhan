#!/bin/bash

echo "🔨 开始构建..."
npm run build

if [ $? -ne 0 ]; then
  echo "❌ 构建失败，部署终止"
  exit 1
fi

echo "📦 打包文件..."
tar -czf dist.tar.gz dist/

echo "📤 上传到服务器..."
scp dist.tar.gz juxian:/www/wwwroot/juxian12345.cn/

if [ $? -ne 0 ]; then
  echo "❌ 上传失败，部署终止"
  rm dist.tar.gz
  exit 1
fi

echo "🚀 部署到服务器..."
ssh juxian "cd /www/wwwroot/juxian12345.cn && tar -xzf dist.tar.gz && rm dist.tar.gz && echo '✅ 部署完成！'"

rm dist.tar.gz
echo "✨ 本地清理完成"
echo ""
echo "🌐 访问地址: https://juxian12345.cn"
