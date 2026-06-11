# 炫彩智星AI短剧工作站 - Windows快速恢复脚本
# 版本: v3.2.0
# 日期: 2026-01-17

# 颜色函数
function Write-ColorOutput {
    param(
        [string]$Message,
        [string]$Color = "White"
    )
    Write-Host $Message -ForegroundColor $Color
}

# 服务器配置
$ServerIP = "43.154.80.163"
$ServerUser = "root"
$SSHKey = "$env:USERPROFILE\.ssh\dazzling_star_rsa"

# 远程路径
$BackendDist = "/www/wwwroot/dazzling-star/backend/dist"
$FrontendDist = "/www/wwwroot/juxian12345.cn"

# 本地路径
$LocalBackend = ".\backend\dist"
$LocalFrontend = ".\dist"

# 显示菜单
function Show-Menu {
    Clear-Host
    Write-ColorOutput "════════════════════════════════════════════════════════" "Cyan"
    Write-ColorOutput "  炫彩智星AI短剧工作站 - 系统恢复脚本 v3.2.0" "Cyan"
    Write-ColorOutput "════════════════════════════════════════════════════════" "Cyan"
    Write-Host ""
    Write-Host "请选择要执行的操作："
    Write-Host ""
    Write-Host "  [1] 完整部署（编译+上传+重启）"
    Write-Host "  [2] 仅部署后端"
    Write-Host "  [3] 仅部署前端"
    Write-Host "  [4] 重启所有服务"
    Write-Host "  [5] 重置管理员密码"
    Write-Host "  [6] 检查服务状态"
    Write-Host "  [7] 备份数据库"
    Write-Host "  [8] 查看服务日志"
    Write-Host "  [0] 退出"
    Write-Host ""
}

# 1. 完整部署
function Full-Deploy {
    Write-ColorOutput "开始完整部署..." "Yellow"

    # 编译后端
    Write-ColorOutput "[1/5] 编译后端代码..." "Green"
    Push-Location backend
    npm run build
    Pop-Location

    # 编译前端
    Write-ColorOutput "[2/5] 编译前端代码..." "Green"
    npm run build

    # 上传后端
    Write-ColorOutput "[3/5] 上传后端代码到服务器..." "Green"
    scp -i $SSHKey -r "$LocalBackend\*" "${ServerUser}@${ServerIP}:${BackendDist}/"

    # 上传前端
    Write-ColorOutput "[4/5] 上传前端代码到服务器..." "Green"
    scp -i $SSHKey -r "$LocalFrontend\*" "${ServerUser}@${ServerIP}:${FrontendDist}/"

    # 重启服务
    Write-ColorOutput "[5/5] 重启服务..." "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 restart all"

    Write-ColorOutput "✅ 完整部署成功！" "Green"
}

# 2. 仅部署后端
function Deploy-Backend {
    Write-ColorOutput "部署后端..." "Yellow"

    Write-ColorOutput "[1/3] 编译后端代码..." "Green"
    Push-Location backend
    npm run build
    Pop-Location

    Write-ColorOutput "[2/3] 上传到服务器..." "Green"
    scp -i $SSHKey -r "$LocalBackend\*" "${ServerUser}@${ServerIP}:${BackendDist}/"

    Write-ColorOutput "[3/3] 重启后端服务..." "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 restart dazzling-star-backend"

    Write-ColorOutput "✅ 后端部署成功！" "Green"
}

# 3. 仅部署前端
function Deploy-Frontend {
    Write-ColorOutput "部署前端..." "Yellow"

    Write-ColorOutput "[1/2] 编译前端代码..." "Green"
    npm run build

    Write-ColorOutput "[2/2] 上传到服务器..." "Green"
    scp -i $SSHKey -r "$LocalFrontend\*" "${ServerUser}@${ServerIP}:${FrontendDist}/"

    Write-ColorOutput "✅ 前端部署成功！" "Green"
}

# 4. 重启所有服务
function Restart-Services {
    Write-ColorOutput "重启所有服务..." "Yellow"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 restart all"
    Write-ColorOutput "✅ 服务重启成功！" "Green"
}

# 5. 重置管理员密码
function Reset-AdminPassword {
    Write-ColorOutput "重置管理员密码..." "Yellow"

    $newPassword = Read-Host "请输入新密码（留空使用默认: Admin123456）"
    if ([string]::IsNullOrEmpty($newPassword)) {
        $newPassword = "Admin123456"
    }

    $script = @"
cd /www/wwwroot/dazzling-star/backend
cat > /tmp/reset-pwd.js << 'SCRIPT_EOF'
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

async function reset() {
  const pool = new Pool({
    host: 'localhost',
    port: 5432,
    user: 'juxian12345',
    password: 'zhxf8504',
    database: 'dazzling_star'
  });

  try {
    const hash = await bcrypt.hash('$newPassword', 10);
    const result = await pool.query(
      'UPDATE users SET password_hash = \`$1 WHERE email = \`$2 RETURNING id, email',
      [hash, 'admin@test.com']
    );
    console.log('✅ 密码重置成功:', result.rows[0]);
  } catch (error) {
    console.error('❌ 错误:', error);
  } finally {
    await pool.end();
  }
}

reset();
SCRIPT_EOF

node /tmp/reset-pwd.js
rm /tmp/reset-pwd.js
"@

    ssh -i $SSHKey "${ServerUser}@${ServerIP}" $script

    Write-ColorOutput "✅ 管理员密码已重置为: $newPassword" "Green"
}

# 6. 检查服务状态
function Check-Status {
    Write-ColorOutput "检查服务状态..." "Yellow"
    Write-Host ""

    Write-ColorOutput "[PM2 服务状态]" "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 list"
    Write-Host ""

    Write-ColorOutput "[Nginx 状态]" "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "systemctl status nginx | head -5"
    Write-Host ""

    Write-ColorOutput "[PostgreSQL 状态]" "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "systemctl status postgresql | head -5"
    Write-Host ""

    Write-ColorOutput "[数据库统计]" "Green"
    $sqlQuery = "SELECT (SELECT COUNT(*) FROM users) as users, (SELECT COUNT(*) FROM generations) as generations, (SELECT COUNT(*) FROM api_logs) as api_logs;"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -h localhost -c `"$sqlQuery`""
}

# 7. 备份数据库
function Backup-Database {
    Write-ColorOutput "备份数据库..." "Yellow"

    $timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $backupFile = "backup-$timestamp.sql"

    Write-ColorOutput "[1/2] 创建备份..." "Green"
    ssh -i $SSHKey "${ServerUser}@${ServerIP}" "PGPASSWORD=zhxf8504 pg_dump -U juxian12345 -h localhost dazzling_star > /root/$backupFile"

    Write-ColorOutput "[2/2] 下载备份到本地..." "Green"
    scp -i $SSHKey "${ServerUser}@${ServerIP}:/root/$backupFile" .

    Write-ColorOutput "✅ 数据库备份成功！" "Green"
    Write-Host "备份文件: $backupFile"
}

# 8. 查看服务日志
function View-Logs {
    Write-Host "选择要查看的日志："
    Write-Host "  [1] 后端日志"
    Write-Host "  [2] 上传服务器日志"
    Write-Host "  [3] Nginx错误日志"
    Write-Host ""
    $logChoice = Read-Host "请选择 [1-3]"

    switch ($logChoice) {
        "1" {
            Write-ColorOutput "查看后端日志..." "Yellow"
            ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 logs dazzling-star-backend --lines 50 --nostream"
        }
        "2" {
            Write-ColorOutput "查看上传服务器日志..." "Yellow"
            ssh -i $SSHKey "${ServerUser}@${ServerIP}" "pm2 logs upload-server --lines 50 --nostream"
        }
        "3" {
            Write-ColorOutput "查看Nginx错误日志..." "Yellow"
            ssh -i $SSHKey "${ServerUser}@${ServerIP}" "tail -50 /var/log/nginx/error.log"
        }
        default {
            Write-ColorOutput "无效选项" "Red"
        }
    }
}

# 主程序
function Main {
    while ($true) {
        Show-Menu

        $choice = Read-Host "请输入选项 [0-8]"

        switch ($choice) {
            "1" { Full-Deploy }
            "2" { Deploy-Backend }
            "3" { Deploy-Frontend }
            "4" { Restart-Services }
            "5" { Reset-AdminPassword }
            "6" { Check-Status }
            "7" { Backup-Database }
            "8" { View-Logs }
            "0" {
                Write-Host "退出程序"
                exit
            }
            default {
                Write-ColorOutput "无效选项，请重新选择" "Red"
            }
        }

        Write-Host ""
        Read-Host "按回车键继续..."
    }
}

# 运行主程序
Main
