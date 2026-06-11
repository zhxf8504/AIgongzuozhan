#!/bin/bash
echo "========== SSH配置修复 =========="

# 备份原配置
echo "1. 备份现有配置..."
cp /etc/ssh/sshd_config /etc/ssh/sshd_config.backup.$(date +%Y%m%d-%H%M%S)

# 修复常见问题
echo "2. 修复sshd配置..."

# 确保允许root登录
sed -i 's/^#*PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config
if ! grep -q "^PermitRootLogin" /etc/ssh/sshd_config; then
    echo "PermitRootLogin yes" >> /etc/ssh/sshd_config
fi

# 确保允许公钥认证
sed -i 's/^#*PubkeyAuthentication.*/PubkeyAuthentication yes/' /etc/ssh/sshd_config
if ! grep -q "^PubkeyAuthentication" /etc/ssh/sshd_config; then
    echo "PubkeyAuthentication yes" >> /etc/ssh/sshd_config
fi

# 确保允许非交互式会话
sed -i 's/^#*PermitTTY.*/PermitTTY yes/' /etc/ssh/sshd_config
if ! grep -q "^PermitTTY" /etc/ssh/sshd_config; then
    echo "PermitTTY yes" >> /etc/ssh/sshd_config
fi

# 设置合理的会话数量
sed -i 's/^#*MaxSessions.*/MaxSessions 10/' /etc/ssh/sshd_config
if ! grep -q "^MaxSessions" /etc/ssh/sshd_config; then
    echo "MaxSessions 10" >> /etc/ssh/sshd_config
fi

# 允许Agent转发
sed -i 's/^#*AllowAgentForwarding.*/AllowAgentForwarding yes/' /etc/ssh/sshd_config
if ! grep -q "^AllowAgentForwarding" /etc/ssh/sshd_config; then
    echo "AllowAgentForwarding yes" >> /etc/ssh/sshd_config
fi

# 允许TCP转发
sed -i 's/^#*AllowTcpForwarding.*/AllowTcpForwarding yes/' /etc/ssh/sshd_config
if ! grep -q "^AllowTcpForwarding" /etc/ssh/sshd_config; then
    echo "AllowTcpForwarding yes" >> /etc/ssh/sshd_config
fi

# 配置ClientAlive（保活）
sed -i 's/^#*ClientAliveInterval.*/ClientAliveInterval 60/' /etc/ssh/sshd_config
if ! grep -q "^ClientAliveInterval" /etc/ssh/sshd_config; then
    echo "ClientAliveInterval 60" >> /etc/ssh/sshd_config
fi

sed -i 's/^#*ClientAliveCountMax.*/ClientAliveCountMax 3/' /etc/ssh/sshd_config
if ! grep -q "^ClientAliveCountMax" /etc/ssh/sshd_config; then
    echo "ClientAliveCountMax 3" >> /etc/ssh/sshd_config
fi

# 测试配置
echo "3. 测试配置..."
sshd -t
if [ $? -eq 0 ]; then
    echo "✅ 配置测试通过"
    
    # 重启sshd服务
    echo "4. 重启SSH服务..."
    systemctl restart sshd
    
    if [ $? -eq 0 ]; then
        echo "✅ SSH服务重启成功"
        echo ""
        echo "========== 修复完成 =========="
        echo "请在本地测试SSH连接："
        echo "ssh dazzling 'echo test && whoami'"
    else
        echo "❌ SSH服务重启失败，恢复备份配置"
        cp /etc/ssh/sshd_config.backup.* /etc/ssh/sshd_config
        systemctl restart sshd
    fi
else
    echo "❌ 配置测试失败，未应用更改"
    exit 1
fi
