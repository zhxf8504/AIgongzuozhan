# ====================================
# 宝塔面板部署文件打包脚本
# ====================================

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║     宝塔面板部署 - 文件打包工具        ║" -ForegroundColor Green
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""

# 切换到项目根目录
$PROJECT_ROOT = Split-Path -Parent $PSScriptRoot
Set-Location $PROJECT_ROOT

# 创建打包目录
$PACKAGE_DIR = Join-Path $PROJECT_ROOT "upload-package"
if (Test-Path $PACKAGE_DIR) {
    Remove-Item $PACKAGE_DIR -Recurse -Force
    Write-Host "[清理] 删除旧的打包目录" -ForegroundColor Yellow
}

New-Item -ItemType Directory -Path $PACKAGE_DIR | Out-Null
Write-Host "[1/4] ✅ 创建打包目录: upload-package" -ForegroundColor Green
Write-Host ""

# 创建server子目录
$SERVER_DIR = Join-Path $PACKAGE_DIR "server"
New-Item -ItemType Directory -Path $SERVER_DIR | Out-Null

# 复制文件
Write-Host "[2/4] 📦 复制文件..." -ForegroundColor Yellow
Copy-Item "server\upload-server.js" -Destination $SERVER_DIR
Write-Host "  ✅ server/upload-server.js" -ForegroundColor Green

Copy-Item "server\cleanup-old-images.js" -Destination $SERVER_DIR
Write-Host "  ✅ server/cleanup-old-images.js" -ForegroundColor Green

Copy-Item "ecosystem.config.js" -Destination $PACKAGE_DIR
Write-Host "  ✅ ecosystem.config.js" -ForegroundColor Green
Write-Host ""

# 压缩为ZIP
$ZIP_FILE = Join-Path $PROJECT_ROOT "upload-package.zip"
if (Test-Path $ZIP_FILE) {
    Remove-Item $ZIP_FILE -Force
}

Write-Host "[3/4] 🗜️ 压缩文件..." -ForegroundColor Yellow
Compress-Archive -Path "$PACKAGE_DIR\*" -DestinationPath $ZIP_FILE
Write-Host "  ✅ 压缩完成: upload-package.zip" -ForegroundColor Green
Write-Host ""

# 清理临时目录
Remove-Item $PACKAGE_DIR -Recurse -Force
Write-Host "[4/4] 🧹 清理临时文件" -ForegroundColor Green
Write-Host ""

# 输出成功信息
Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "║     打包完成！                         ║" -ForegroundColor Green
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""

Write-Host "📦 文件位置：" -ForegroundColor Cyan
Write-Host "  $ZIP_FILE" -ForegroundColor White
Write-Host ""

Write-Host "📋 接下来的步骤：" -ForegroundColor Cyan
Write-Host ""
Write-Host "第1步：打开宝塔面板文件管理器" -ForegroundColor Yellow
Write-Host "  访问：http://43.154.80.163:8888" -ForegroundColor White
Write-Host ""
Write-Host "第2步：创建目录" -ForegroundColor Yellow
Write-Host "  进入 /www/wwwroot/ 目录" -ForegroundColor White
Write-Host "  新建目录：upload-service" -ForegroundColor White
Write-Host "  新建目录：uploads/images（需要先创建uploads，再在里面创建images）" -ForegroundColor White
Write-Host ""
Write-Host "第3步：上传并解压" -ForegroundColor Yellow
Write-Host "  进入 /www/wwwroot/upload-service/ 目录" -ForegroundColor White
Write-Host "  上传 upload-package.zip" -ForegroundColor White
Write-Host "  右键解压，解压后删除zip文件" -ForegroundColor White
Write-Host ""
Write-Host "第4步：查看详细部署步骤" -ForegroundColor Yellow
Write-Host "  打开文件：server/BAOTA-DEPLOY.md" -ForegroundColor White
Write-Host "  按照文档执行「步骤2-5」" -ForegroundColor White
Write-Host ""

# 询问是否打开部署文档
$openDoc = Read-Host "是否现在打开部署文档？(Y/N)"
if ($openDoc -eq "Y" -or $openDoc -eq "y") {
    $DEPLOY_DOC = Join-Path $PROJECT_ROOT "server\BAOTA-DEPLOY.md"
    Start-Process notepad $DEPLOY_DOC
}

Write-Host ""
Write-Host "💡 提示：部署过程中遇到问题，随时问我！" -ForegroundColor Cyan
Write-Host ""

Read-Host "按任意键退出"
