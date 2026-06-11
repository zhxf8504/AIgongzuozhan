#!/bin/bash
echo "========== SSH高级修复 =========="

# 1. 禁用SELinux（如果启用）
echo "1. 检查并禁用SELinux..."
if command -v getenforce &> /dev/null; then
    if [ "$(getenforce)" != "Disabled" ]; then
        echo "临时禁用SELinux..."
        setenforce 0
        echo "永久禁用SELinux..."
        sed -i 's/^SELINUX=.*/SELINUX=disabled/' /etc/selinux/config
        echo "✅ SELinux已禁用（需重启生效）"
    else
        echo "SELinux已是禁用状态"
    fi
else
    echo "系统未安装SELinux"
fi

# 2. 配置PAM允许非交互式会话
echo -e "\n2. 配置PAM..."
if grep -q "pam_loginuid.so" /etc/pam.d/sshd; then
    echo "修改PAM配置以允许非交互式会话..."
    sed -i 's/^session\s*required\s*pam_loginuid.so/session optional pam_loginuid.so/' /etc/pam.d/sshd
    echo "✅ PAM配置已修改"
else
    echo "PAM配置无需修改"
fi

# 3. 检查并修复TCP Wrappers
echo -e "\n3. 检查TCP Wrappers..."
if [ -f /etc/hosts.deny ]; then
    if grep -q "sshd" /etc/hosts.deny; then
        echo "⚠️  发现SSH被hosts.deny限制，正在移除..."
        sed -i '/sshd/d' /etc/hosts.deny
        echo "✅ 已从hosts.deny移除SSH限制"
    fi
fi

# 4. 确保sshd监听所有接口
echo -e "\n4. 确保SSH监听所有接口..."
sed -i 's/^#*ListenAddress.*/ListenAddress 0.0.0.0/' /etc/ssh/sshd_config
if ! grep -q "^ListenAddress" /etc/ssh/sshd_config; then
    echo "ListenAddress 0.0.0.0" >> /etc/ssh/sshd_config
fi

# 5. 禁用UseDNS（加快连接速度）
echo -e "\n5. 禁用DNS解析..."
sed -i 's/^#*UseDNS.*/UseDNS no/' /etc/ssh/sshd_config
if ! grep -q "^UseDNS" /etc/ssh/sshd_config; then
    echo "UseDNS no" >> /etc/ssh/sshd_config
fi

# 6. 放宽认证设置
echo -e "\n6. 放宽认证设置..."
sed -i 's/^#*GSSAPIAuthentication.*/GSSAPIAuthentication no/' /etc/ssh/sshd_config
if ! grep -q "^GSSAPIAuthentication" /etc/ssh/sshd_config; then
    echo "GSSAPIAuthentication no" >> /etc/ssh/sshd_config
fi

# 7. 增加日志详细程度
echo -e "\n7. 增加SSH日志级别..."
sed -i 's/^#*LogLevel.*/LogLevel VERBOSE/' /etc/ssh/sshd_config
if ! grep -q "^LogLevel" /etc/ssh/sshd_config; then
    echo "LogLevel VERBOSE" >> /etc/ssh/sshd_config
fi

# 8. 测试配置
echo -e "\n8. 测试sshd配置..."
sshd -t
if [ $? -eq 0 ]; then
    echo "✅ 配置测试通过"
    
    # 重启SSH服务
    echo -e "\n9. 重启SSH服务..."
    systemctl restart sshd
    
    if [ $? -eq 0 ]; then
        echo "✅ SSH服务重启成功"
        
        # 显示当前配置
        echo -e "\n========== 当前SSH配置 =========="
        grep -E "^[^#]" /etc/ssh/sshd_config | grep -E "Permit|Allow|Listen|UseDNS|LogLevel|ClientAlive"
        
        echo -e "\n========== 修复完成 =========="
        echo "请测试SSH连接："
        echo "ssh root@43.154.80.163 'echo test'"
    else
        echo "❌ SSH服务重启失败"
        systemctl status sshd
    fi
else
    echo "❌ 配置测试失败"
    exit 1
fi
