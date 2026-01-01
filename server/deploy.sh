#!/bin/bash

# ====================================
# 图片上传服务器部署脚�?
# 自动部署到腾讯云服务�?
# ====================================

# 服务器配�?
SERVER_HOST="43.154.80.163"
SERVER_USER="root"
SERVER_PORT="22"

# 本地文件路径
LOCAL_DIR="./server"
LOCAL_NGINX_CONF="./server/nginx-config/juxian12345.conf"
LOCAL_ECOSYSTEM="./ecosystem.config.js"

# 服务器路�?
REMOTE_DIR="/www/wwwroot/upload-service"
REMOTE_UPLOAD_DIR="/www/wwwroot/uploads/images"
REMOTE_NGINX_CONF="/etc/nginx/conf.d/juxian12345.conf"

# 颜色输出
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${GREEN}╔════════════════════════════════════════╗${NC}"
echo -e "${GREEN}�?    图片上传服务器部署脚�?            �?{NC}"
echo -e "${GREEN}╚════════════════════════════════════════╝${NC}"
echo ""

# 步骤1：连接测�?
echo -e "${YELLOW}[1/8] 测试服务器连�?..${NC}"
ssh -p $SERVER_PORT $SERVER_USER@$SERVER_HOST "echo '�?服务器连接成�?" || {
    echo -e "${RED}�?服务器连接失败，请检查网络和SSH配置${NC}"
    exit 1
}
echo ""

# 步骤2：创建目�?
echo -e "${YELLOW}[2/8] 创建服务器目�?..${NC}"
ssh -p $SERVER_PORT $SERVER_USER@$SERVER_HOST << EOF
    mkdir -p $REMOTE_DIR
    mkdir -p $REMOTE_UPLOAD_DIR
    mkdir -p /www/wwwroot/upload-service/logs
    echo "�?目录创建完成"
EOF
echo ""

# 步骤3：上传服务器文件
echo -e "${YELLOW}[3/8] 上传服务器代�?..${NC}"
scp -P $SERVER_PORT -r $LOCAL_DIR/* $SERVER_USER@$SERVER_HOST:$REMOTE_DIR/ || {
    echo -e "${RED}�?文件上传失败${NC}"
    exit 1
}
echo -e "${GREEN}�?代码上传完成${NC}"
echo ""

# 步骤4：上传PM2配置
echo -e "${YELLOW}[4/8] 上传PM2配置...${NC}"
scp -P $SERVER_PORT $LOCAL_ECOSYSTEM $SERVER_USER@$SERVER_HOST:$REMOTE_DIR/ || {
    echo -e "${RED}�?PM2配置上传失败${NC}"
    exit 1
}
echo -e "${GREEN}�?PM2配置上传完成${NC}"
echo ""

# 步骤5：安装依�?
echo -e "${YELLOW}[5/8] 安装Node.js依赖...${NC}"
ssh -p $SERVER_PORT $SERVER_USER@$SERVER_HOST << EOF
    cd $REMOTE_DIR
    npm install express multer cors --save
    echo "�?依赖安装完成"
EOF
echo ""

# 步骤6：配置Nginx
echo -e "${YELLOW}[6/8] 配置Nginx...${NC}"
scp -P $SERVER_PORT $LOCAL_NGINX_CONF $SERVER_USER@$SERVER_HOST:$REMOTE_NGINX_CONF || {
    echo -e "${RED}�?Nginx配置上传失败${NC}"
    exit 1
}

ssh -p $SERVER_PORT $SERVER_USER@$SERVER_HOST << EOF
    # 测试Nginx配置
    nginx -t
    if [ \$? -eq 0 ]; then
        # 重载Nginx
        nginx -s reload
        echo "�?Nginx配置已生�?
    else
        echo "�?Nginx配置有误，请检�?
        exit 1
    fi
EOF
echo ""

# 步骤7：启动PM2服务
echo -e "${YELLOW}[7/8] 启动PM2服务...${NC}"
ssh -p $SERVER_PORT $SERVER_USER@$SERVER_HOST << EOF
    cd $REMOTE_DIR

    # 删除旧服务（如果存在�?
    pm2 delete upload-server 2>/dev/null || true
    pm2 delete cleanup-images 2>/dev/null || true

    # 启动新服�?
    pm2 start ecosystem.config.js
    pm2 save

    echo "�?PM2服务已启�?
    echo ""
    pm2 status
EOF
echo ""

# 步骤8：验证服�?
echo -e "${YELLOW}[8/8] 验证服务运行状�?..${NC}"
sleep 2
curl -s https://juxian12345.cn/api/upload/health | grep -q '"status":"ok"' && {
    echo -e "${GREEN}�?服务运行正常${NC}"
} || {
    echo -e "${RED}�?服务可能未正常运行，请检查日�?{NC}"
}
echo ""

# 部署完成
echo -e "${GREEN}╔════════════════════════════════════════╗${NC}"
echo -e "${GREEN}�?    部署完成�?                        �?{NC}"
echo -e "${GREEN}╚════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GREEN}🚀 服务信息:${NC}"
echo -e "  健康检�? https://juxian12345.cn/api/upload/health"
echo -e "  上传接口: https://juxian12345.cn/api/upload/image"
echo -e "  图片访问: https://juxian12345.cn/uploads/images/xxx.jpg"
echo ""
echo -e "${YELLOW}💡 常用命令:${NC}"
echo -e "  查看日志: ssh root@$SERVER_HOST 'pm2 logs upload-server'"
echo -e "  重启服务: ssh root@$SERVER_HOST 'pm2 restart upload-server'"
echo -e "  停止服务: ssh root@$SERVER_HOST 'pm2 stop upload-server'"
echo ""
