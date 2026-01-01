# ====================================
# 图片上传服务器部署脚�?- PowerShell�?
# ====================================

# 服务器配�?
$SERVER_HOST = "43.154.80.163"
$SERVER_USER = "root"
$SERVER_PORT = 22
$SERVER_PASSWORD = "Zhxf8504"

# 路径配置
$LOCAL_DIR = Join-Path $PSScriptRoot ".."
$REMOTE_DIR = "/www/wwwroot/upload-service"
$REMOTE_UPLOAD_DIR = "/www/wwwroot/uploads/images"

Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "�?    图片上传服务器部�?(PowerShell)    �? -ForegroundColor Green
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""

# 检查scp命令是否可用
Write-Host "[检查] 检测SCP工具..." -ForegroundColor Yellow
$scpExists = Get-Command scp -ErrorAction SilentlyContinue
if (-not $scpExists) {
    Write-Host "�?未检测到SCP工具" -ForegroundColor Red
    Write-Host ""
    Write-Host "请使用以下方式之一:" -ForegroundColor Yellow
    Write-Host "1. 安装OpenSSH客户�?(Windows 10/11自带)" -ForegroundColor Yellow
    Write-Host "2. 使用Git Bash运行 deploy.bat" -ForegroundColor Yellow
    Write-Host "3. 手动部署 (查看 server/DEPLOY.md)" -ForegroundColor Yellow
    Write-Host ""
    Read-Host "按任意键退�?
    exit 1
}

Write-Host "�?SCP工具检测成�? -ForegroundColor Green
Write-Host ""

# 提示用户确认
Write-Host "即将部署到服务器:" -ForegroundColor Cyan
Write-Host "  地址: $SERVER_HOST" -ForegroundColor White
Write-Host "  用户: $SERVER_USER" -ForegroundColor White
Write-Host ""
$confirm = Read-Host "确认继续部署? (Y/N)"
if ($confirm -ne "Y" -and $confirm -ne "y") {
    Write-Host "部署已取�? -ForegroundColor Yellow
    exit 0
}
Write-Host ""

# 步骤1: 上传服务器代�?
Write-Host "[1/6] 上传服务器代�?.." -ForegroundColor Yellow
Write-Host "提示: 需要输入SSH密码 (Zhxf8504)" -ForegroundColor Cyan

# 创建临时批处理文件来执行SSH命令
$tempBatch = Join-Path $env:TEMP "deploy-temp.txt"

# 上传文件
try {
    # 上传server目录
    scp -P $SERVER_PORT -r "$LOCAL_DIR\server\*" "${SERVER_USER}@${SERVER_HOST}:${REMOTE_DIR}/"

    # 上传ecosystem.config.js
    scp -P $SERVER_PORT "$LOCAL_DIR\ecosystem.config.js" "${SERVER_USER}@${SERVER_HOST}:${REMOTE_DIR}/"

    Write-Host "�?文件上传完成" -ForegroundColor Green
} catch {
    Write-Host "�?文件上传失败: $_" -ForegroundColor Red
    exit 1
}
Write-Host ""

# 步骤2-6: 通过SSH执行远程命令
Write-Host "[2/6] 创建目录..." -ForegroundColor Yellow
Write-Host "[3/6] 安装依赖..." -ForegroundColor Yellow
Write-Host "[4/6] 配置Nginx..." -ForegroundColor Yellow
Write-Host "[5/6] 启动PM2服务..." -ForegroundColor Yellow
Write-Host "[6/6] 验证服务..." -ForegroundColor Yellow
Write-Host ""
Write-Host "提示: 接下来需要在SSH会话中执行命�? -ForegroundColor Cyan
Write-Host "请复制以下命令并在SSH连接后执�?" -ForegroundColor Cyan
Write-Host ""
Write-Host "---------- 复制以下内容 ----------" -ForegroundColor Yellow
Write-Host @"
# 创建目录
mkdir -p $REMOTE_DIR
mkdir -p $REMOTE_UPLOAD_DIR
mkdir -p $REMOTE_DIR/logs

# 安装依赖
cd $REMOTE_DIR
npm install express multer cors --save

# 配置Nginx
cp $REMOTE_DIR/nginx-config/juxian12345.conf /etc/nginx/conf.d/
nginx -t && nginx -s reload

# 启动PM2
pm2 delete upload-server 2>/dev/null || true
pm2 delete cleanup-images 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

# 查看状�?
pm2 status
"@ -ForegroundColor White
Write-Host "---------- 复制结束 ----------" -ForegroundColor Yellow
Write-Host ""

# 提示用户连接SSH
Write-Host "现在请打开新的终端窗口，执行以下命令连接SSH:" -ForegroundColor Cyan
Write-Host "  ssh root@$SERVER_HOST" -ForegroundColor White
Write-Host "  密码: $SERVER_PASSWORD" -ForegroundColor White
Write-Host ""
Write-Host "连接后粘贴上面的命令执行即可完成部署" -ForegroundColor Cyan
Write-Host ""

Read-Host "按任意键打开验证页面"

# 打开验证页面
Start-Process "https://juxian12345.cn/api/upload/health"

Write-Host ""
Write-Host "╔════════════════════════════════════════╗" -ForegroundColor Green
Write-Host "�?    文件上传完成�?                    �? -ForegroundColor Green
Write-Host "╚════════════════════════════════════════╝" -ForegroundColor Green
Write-Host ""
Write-Host "接下�?" -ForegroundColor Cyan
Write-Host "1. 在SSH会话中执行上面的命令" -ForegroundColor White
Write-Host "2. 验证服务: https://juxian12345.cn/api/upload/health" -ForegroundColor White
Write-Host "3. 测试上传: 在应用中使用上传节点" -ForegroundColor White
Write-Host ""
