#!/bin/bash
echo "========== SSH深度诊断 =========="

echo -e "\n1. 检查SELinux状态："
getenforce 2>/dev/null || echo "SELinux未安装"

echo -e "\n2. 检查SSH相关的SELinux布尔值："
getsebool -a 2>/dev/null | grep ssh || echo "无SELinux"

echo -e "\n3. 检查宝塔防火墙/安全设置："
if [ -d /www/server/panel ]; then
    echo "检测到宝塔面板"
    # 检查宝塔SSH配置
    if [ -f /www/server/panel/data/ssh_config.conf ]; then
        echo "宝塔SSH配置："
        cat /www/server/panel/data/ssh_config.conf
    fi
fi

echo -e "\n4. 检查PAM SSH配置："
cat /etc/pam.d/sshd

echo -e "\n5. 检查TCP Wrappers："
echo "hosts.allow:"
cat /etc/hosts.allow 2>/dev/null || echo "文件不存在"
echo "hosts.deny:"
cat /etc/hosts.deny 2>/dev/null || echo "文件不存在"

echo -e "\n6. 检查SSH日志中的错误（最后50行）："
if [ -f /var/log/auth.log ]; then
    tail -50 /var/log/auth.log | grep -E "error|fail|reset|refused"
elif [ -f /var/log/secure ]; then
    tail -50 /var/log/secure | grep -E "error|fail|reset|refused"
fi

echo -e "\n7. 实时监控SSH连接（运行10秒）："
echo "请在另一个终端尝试SSH连接，观察日志..."
timeout 10 tail -f /var/log/auth.log 2>/dev/null || tail -f /var/log/secure 2>/dev/null || echo "无法监控日志"

echo -e "\n========== 诊断完成 =========="
