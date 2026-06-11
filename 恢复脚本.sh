#!/bin/bash
# 炫彩智星AI短剧工作站 - 快速恢复脚本
# 版本: v3.2.0
# 日期: 2026-01-17

set -e  # 遇到错误立即退出

echo "════════════════════════════════════════════════════════"
echo "  炫彩智星AI短剧工作站 - 系统恢复脚本 v3.2.0"
echo "════════════════════════════════════════════════════════"
echo ""

# 颜色定义
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# 服务器配置
SERVER_IP="43.154.80.163"
SERVER_USER="root"
SSH_KEY="~/.ssh/dazzling_star_rsa"

# 远程路径
BACKEND_DIST="/www/wwwroot/dazzling-star/backend/dist"
FRONTEND_DIST="/www/wwwroot/juxian12345.cn"

# 本地路径
LOCAL_BACKEND="./backend/dist"
LOCAL_FRONTEND="./dist"

# 功能菜单
show_menu() {
    echo "请选择要执行的操作："
    echo ""
    echo "  [1] 完整部署（编译+上传+重启）"
    echo "  [2] 仅部署后端"
    echo "  [3] 仅部署前端"
    echo "  [4] 重启所有服务"
    echo "  [5] 重置管理员密码"
    echo "  [6] 检查服务状态"
    echo "  [7] 备份数据库"
    echo "  [8] 查看服务日志"
    echo "  [0] 退出"
    echo ""
    read -p "请输入选项 [0-8]: " choice
}

# 1. 完整部署
full_deploy() {
    echo -e "${YELLOW}开始完整部署...${NC}"

    # 编译后端
    echo -e "${GREEN}[1/5] 编译后端代码...${NC}"
    cd backend
    npm run build
    cd ..

    # 编译前端
    echo -e "${GREEN}[2/5] 编译前端代码...${NC}"
    npm run build

    # 上传后端
    echo -e "${GREEN}[3/5] 上传后端代码到服务器...${NC}"
    scp -i $SSH_KEY -r $LOCAL_BACKEND/* $SERVER_USER@$SERVER_IP:$BACKEND_DIST/

    # 上传前端
    echo -e "${GREEN}[4/5] 上传前端代码到服务器...${NC}"
    scp -i $SSH_KEY -r $LOCAL_FRONTEND/* $SERVER_USER@$SERVER_IP:$FRONTEND_DIST/

    # 重启服务
    echo -e "${GREEN}[5/5] 重启服务...${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 restart all"

    echo -e "${GREEN}✅ 完整部署成功！${NC}"
}

# 2. 仅部署后端
deploy_backend() {
    echo -e "${YELLOW}部署后端...${NC}"

    echo -e "${GREEN}[1/3] 编译后端代码...${NC}"
    cd backend
    npm run build
    cd ..

    echo -e "${GREEN}[2/3] 上传到服务器...${NC}"
    scp -i $SSH_KEY -r $LOCAL_BACKEND/* $SERVER_USER@$SERVER_IP:$BACKEND_DIST/

    echo -e "${GREEN}[3/3] 重启后端服务...${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 restart dazzling-star-backend"

    echo -e "${GREEN}✅ 后端部署成功！${NC}"
}

# 3. 仅部署前端
deploy_frontend() {
    echo -e "${YELLOW}部署前端...${NC}"

    echo -e "${GREEN}[1/2] 编译前端代码...${NC}"
    npm run build

    echo -e "${GREEN}[2/2] 上传到服务器...${NC}"
    scp -i $SSH_KEY -r $LOCAL_FRONTEND/* $SERVER_USER@$SERVER_IP:$FRONTEND_DIST/

    echo -e "${GREEN}✅ 前端部署成功！${NC}"
}

# 4. 重启所有服务
restart_services() {
    echo -e "${YELLOW}重启所有服务...${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 restart all"
    echo -e "${GREEN}✅ 服务重启成功！${NC}"
}

# 5. 重置管理员密码
reset_admin_password() {
    echo -e "${YELLOW}重置管理员密码...${NC}"

    read -p "请输入新密码（留空使用默认: Admin123456）: " new_password
    new_password=${new_password:-Admin123456}

    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP << EOF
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
    const hash = await bcrypt.hash('${new_password}', 10);
    const result = await pool.query(
      'UPDATE users SET password_hash = \$1 WHERE email = \$2 RETURNING id, email',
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
EOF

    echo -e "${GREEN}✅ 管理员密码已重置为: ${new_password}${NC}"
}

# 6. 检查服务状态
check_status() {
    echo -e "${YELLOW}检查服务状态...${NC}"
    echo ""

    echo -e "${GREEN}[PM2 服务状态]${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 list"
    echo ""

    echo -e "${GREEN}[Nginx 状态]${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "systemctl status nginx | head -5"
    echo ""

    echo -e "${GREEN}[PostgreSQL 状态]${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "systemctl status postgresql | head -5"
    echo ""

    echo -e "${GREEN}[数据库统计]${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP << 'EOF'
PGPASSWORD=zhxf8504 psql -U juxian12345 -d dazzling_star -h localhost -c "
SELECT
  (SELECT COUNT(*) FROM users) as users,
  (SELECT COUNT(*) FROM generations) as generations,
  (SELECT COUNT(*) FROM api_logs) as api_logs;
"
EOF
}

# 7. 备份数据库
backup_database() {
    echo -e "${YELLOW}备份数据库...${NC}"

    timestamp=$(date +%Y%m%d-%H%M%S)
    backup_file="backup-${timestamp}.sql"

    echo -e "${GREEN}[1/2] 创建备份...${NC}"
    ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP \
        "PGPASSWORD=zhxf8504 pg_dump -U juxian12345 -h localhost dazzling_star > /root/${backup_file}"

    echo -e "${GREEN}[2/2] 下载备份到本地...${NC}"
    scp -i $SSH_KEY $SERVER_USER@$SERVER_IP:/root/${backup_file} ./

    echo -e "${GREEN}✅ 数据库备份成功！${NC}"
    echo -e "备份文件: ${backup_file}"
}

# 8. 查看服务日志
view_logs() {
    echo "选择要查看的日志："
    echo "  [1] 后端日志"
    echo "  [2] 上传服务器日志"
    echo "  [3] Nginx错误日志"
    echo ""
    read -p "请选择 [1-3]: " log_choice

    case $log_choice in
        1)
            echo -e "${YELLOW}查看后端日志...${NC}"
            ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 logs dazzling-star-backend --lines 50 --nostream"
            ;;
        2)
            echo -e "${YELLOW}查看上传服务器日志...${NC}"
            ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "pm2 logs upload-server --lines 50 --nostream"
            ;;
        3)
            echo -e "${YELLOW}查看Nginx错误日志...${NC}"
            ssh -i $SSH_KEY $SERVER_USER@$SERVER_IP "tail -50 /var/log/nginx/error.log"
            ;;
        *)
            echo -e "${RED}无效选项${NC}"
            ;;
    esac
}

# 主程序
main() {
    while true; do
        show_menu

        case $choice in
            1)
                full_deploy
                ;;
            2)
                deploy_backend
                ;;
            3)
                deploy_frontend
                ;;
            4)
                restart_services
                ;;
            5)
                reset_admin_password
                ;;
            6)
                check_status
                ;;
            7)
                backup_database
                ;;
            8)
                view_logs
                ;;
            0)
                echo "退出程序"
                exit 0
                ;;
            *)
                echo -e "${RED}无效选项，请重新选择${NC}"
                ;;
        esac

        echo ""
        read -p "按回车键继续..."
        clear
    done
}

# 运行主程序
main
