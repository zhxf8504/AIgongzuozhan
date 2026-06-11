#!/bin/bash
echo "========== SSH服务器诊断 =========="

echo -e "\n1. 检查sshd服务状态："
systemctl status sshd | head -20

echo -e "\n2. 检查sshd配置："
grep -E "^[^#]*(PermitTTY|MaxSessions|AllowAgentForwarding|PermitRootLogin|PubkeyAuthentication|PasswordAuthentication|UsePAM)" /etc/ssh/sshd_config

echo -e "\n3. 检查SSH日志（最后20行）："
if [ -f /var/log/auth.log ]; then
    tail -20 /var/log/auth.log
elif [ -f /var/log/secure ]; then
    tail -20 /var/log/secure
fi

echo -e "\n4. 检查防火墙规则："
iptables -L -n | grep -E "22|ssh"

echo -e "\n5. 检查连接限制："
grep -E "maxlogins|maxsyslogins" /etc/security/limits.conf

echo -e "\n========== 诊断完成 =========="
