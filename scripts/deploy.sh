#!/bin/bash

# 炫彩智星AI短剧工作站 - 自动部署脚本
# 用途：在服务器上一键完成所有部署步骤

set -e  # 遇到错误立即退出

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 配置变量
PROJECT_DIR="/www/wwwroot/dazzling-star"
FRONTEND_DIR="/www/wwwroot/juxian12345.cn"
DB_NAME="dazzling_star"
DB_USER="juxian12345"
DB_PASSWORD="zhxf8504"

# 日志函数
log_info() {
    echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
    echo -e "${GREEN}✅ $1${NC}"
}

log_warning() {
    echo -e "${YELLOW}⚠️  $1${NC}"
}

log_error() {
    echo -e "${RED}❌ $1${NC}"
}

# 检查是否在正确的目录
check_directory() {
    log_info "检查项目目录..."
    if [ ! -f "package.json" ]; then
        log_error "错误：请在项目根目录运行此脚本"
        exit 1
    fi
    log_success "项目目录检查通过"
}

# 初始化数据库
init_database() {
    log_info "初始化数据库 $DB_NAME..."

    if [ ! -f "./backend/src/database/schema.sql" ]; then
        log_error "找不到 schema.sql 文件"
        exit 1
    fi

    # 创建数据库
    sudo -u postgres psql << EOF
SELECT 'CREATE DATABASE $DB_NAME'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '$DB_NAME')\gexec
GRANT ALL PRIVILEGES ON DATABASE $DB_NAME TO $DB_USER;
EOF

    # 导入表结构
    PGPASSWORD=$DB_PASSWORD psql -U $DB_USER -d $DB_NAME -f ./backend/src/database/schema.sql

    log_success "数据库初始化完成"
}

# 构建后端
build_backend() {
    log_info "构建后端服务..."

    cd backend

    # 安装依赖
    log_info "安装后端依赖..."
    npm install

    # 编译TypeScript
    log_info "编译TypeScript..."
    npm run build

    # 创建日志目录
    mkdir -p logs

    cd ..
    log_success "后端构建完成"
}

# 构建前端
build_frontend() {
    log_info "构建前端..."

    # 安装依赖
    log_info "安装前端依赖..."
    npm install

    # 构建生产版本
    log_info "构建生产版本..."
    npm run build

    # 部署到Nginx目录
    log_info "部署前端文件到 $FRONTEND_DIR..."
    rm -rf $FRONTEND_DIR/*
    cp -r dist/* $FRONTEND_DIR/

    log_success "前端构建完成"
}

# 配置Nginx
configure_nginx() {
    log_info "配置Nginx..."

    NGINX_CONF="/www/server/panel/vhost/nginx/juxian12345.cn.conf"

    # 备份现有配置
    if [ -f "$NGINX_CONF" ]; then
        cp $NGINX_CONF ${NGINX_CONF}.backup.$(date +%Y%m%d_%H%M%S)
        log_success "已备份现有Nginx配置"
    fi

    log_warning "请手动更新Nginx配置："
    log_warning "参考 scripts/nginx-update.conf 文件"
    log_warning "然后运行: nginx -t && nginx -s reload"
}

# 启动后端服务
start_backend() {
    log_info "启动后端服务..."

    cd backend

    # 检查PM2是否已运行
    if pm2 list | grep -q "dazzling-star-backend"; then
        log_info "重启现有服务..."
        pm2 restart dazzling-star-backend
    else
        log_info "启动新服务..."
        pm2 start ecosystem.config.js
    fi

    # 保存PM2配置
    pm2 save

    cd ..
    log_success "后端服务已启动"
}

# 验证部署
verify_deployment() {
    log_info "验证部署..."

    # 检查后端端口
    if netstat -tuln | grep -q ":3001"; then
        log_success "后端服务正在监听端口3001"
    else
        log_error "后端服务未启动（端口3001未监听）"
        return 1
    fi

    # 测试后端健康检查
    log_info "测试后端健康检查..."
    if curl -f http://localhost:3001/api/health > /dev/null 2>&1; then
        log_success "后端健康检查通过"
    else
        log_warning "后端健康检查失败（可能服务还在启动中）"
    fi

    # 检查前端文件
    if [ -f "$FRONTEND_DIR/index.html" ]; then
        log_success "前端文件部署成功"
    else
        log_error "前端文件未找到"
        return 1
    fi
}

# 主流程
main() {
    echo ""
    echo "╔════════════════════════════════════════════════════╗"
    echo "║   炫彩智星AI短剧工作站 - 自动部署脚本              ║"
    echo "╚════════════════════════════════════════════════════╝"
    echo ""

    log_info "开始部署流程..."
    echo ""

    # 步骤1：检查目录
    check_directory
    echo ""

    # 步骤2：初始化数据库
    log_info "========== 步骤 1/5：初始化数据库 =========="
    init_database
    echo ""

    # 步骤3：构建后端
    log_info "========== 步骤 2/5：构建后端 =========="
    build_backend
    echo ""

    # 步骤4：构建前端
    log_info "========== 步骤 3/5：构建前端 =========="
    build_frontend
    echo ""

    # 步骤5：配置Nginx
    log_info "========== 步骤 4/5：配置Nginx =========="
    configure_nginx
    echo ""

    # 步骤6：启动后端
    log_info "========== 步骤 5/5：启动后端服务 =========="
    start_backend
    echo ""

    # 验证部署
    log_info "========== 验证部署 =========="
    verify_deployment
    echo ""

    # 完成
    echo "╔════════════════════════════════════════════════════╗"
    echo "║              🎉 部署完成！                         ║"
    echo "╚════════════════════════════════════════════════════╝"
    echo ""
    log_success "访问地址: https://juxian12345.cn"
    log_info "查看后端日志: pm2 logs dazzling-star-backend"
    log_info "查看服务状态: pm2 list"
    echo ""
    log_warning "⚠️  请记得完成以下步骤："
    log_warning "1. 更新Nginx配置（参考 scripts/nginx-update.conf）"
    log_warning "2. 运行: nginx -t && nginx -s reload"
    log_warning "3. 测试前端访问和功能"
    echo ""
}

# 运行主流程
main
