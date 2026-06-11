# 🚀 一键部署脚本 (PowerShell版本)

Write-Host "🔨 开始构建..." -ForegroundColor Cyan
npm run build

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ 构建失败，部署终止" -ForegroundColor Red
    exit 1
}

Write-Host "📦 打包文件..." -ForegroundColor Cyan
tar -czf dist.tar.gz -C dist .

Write-Host "📤 上传到服务器..." -ForegroundColor Cyan
scp dist.tar.gz juxian:/www/wwwroot/juxian12345.cn/

if ($LASTEXITCODE -ne 0) {
    Write-Host "❌ 上传失败，部署终止" -ForegroundColor Red
    Remove-Item dist.tar.gz
    exit 1
}

Write-Host "🚀 部署到服务器..." -ForegroundColor Cyan
ssh juxian "cd /www/wwwroot/juxian12345.cn && tar -xzf dist.tar.gz && rm dist.tar.gz && echo '✅ 部署完成！'"

Remove-Item dist.tar.gz
Write-Host "✨ 本地清理完成" -ForegroundColor Green
Write-Host ""
Write-Host "🌐 访问地址: https://juxian12345.cn" -ForegroundColor Yellow
