# VNC紧急解封操作指南

## 问题现状
- ❌ 本地IP被服务器完全封禁：`203.27.106.244`
- ❌ SSH无法连接（Connection reset）
- ❌ 前端显示"与后台断开"

---

## 🚀 立即操作（通过腾讯云VNC登录）

### 步骤1：登录腾讯云控制台（30秒）

1. 访问：https://console.cloud.tencent.com/
2. 登录你的腾讯云账号

---

### 步骤2：找到服务器并VNC登录（1分钟）

1. 点击左侧菜单【云服务器】→【实例列表】
2. 找到服务器：`43.154.80.163`（VM-0-15-opencloudos）
3. 点击右侧【登录】按钮
4. 选择【VNC登录】
5. 输入root密码登录（绕过SSH防火墙）

---

### 步骤3：执行解封命令（1分钟）

在VNC终端执行以下命令：

```bash
# 1. 查看当前防火墙规则
echo "=== 检查iptables规则 ==="
sudo iptables -L -n --line-numbers | grep 203.27.106.244

# 2. 解封IP（删除封禁规则）
echo "=== 解封IP ==="
sudo iptables -D INPUT -s 203.27.106.244 -j DROP
sudo iptables -D INPUT -s 203.27.106.244 -j REJECT

# 3. 添加白名单（防止再次封禁）
echo "=== 添加白名单 ==="
sudo iptables -I INPUT 1 -s 203.27.106.244 -j ACCEPT

# 4. 保存规则
echo "=== 保存防火墙规则 ==="
sudo service iptables save || sudo iptables-save > /etc/iptables/rules.v4

# 5. 如果使用fail2ban，解封fail2ban
echo "=== 解封fail2ban ==="
sudo fail2ban-client status 2>/dev/null && sudo fail2ban-client set sshd unbanip 203.27.106.244

# 6. 重启防火墙
echo "=== 重启防火墙 ==="
sudo systemctl restart firewalld || sudo systemctl restart iptables

# 7. 验证规则
echo "=== 验证白名单 ==="
sudo iptables -L INPUT -n --line-numbers | head -n 10

echo "✅ 解封完成！"
```

---

### 步骤4：测试连接（30秒）

**在本地电脑执行：**

```bash
# 测试SSH连接
ssh -i ~/.ssh/dazzling_deploy root@43.154.80.163 "echo '✅ SSH连接成功！'"

# 测试API连接
curl https://juxian12345.cn/api/upload/health
```

**期望输出：**
```
✅ SSH连接成功！
{"status":"ok","service":"upload-server",...}
```

---

## 🔄 后续操作（上传更新后的文件）

解封成功后，继续执行：

```bash
# 1. 上传更新后的服务器文件
scp -i ~/.ssh/dazzling_deploy "F:\AI生产力\.claude\炫彩智星ai短剧工作站\server\upload-server.cjs" root@43.154.80.163:/www/wwwroot/dazzling-star/server/

# 2. SSH登录服务器
ssh -i ~/.ssh/dazzling_deploy root@43.154.80.163

# 3. 安装依赖并重启
cd /www/wwwroot/dazzling-star/server
npm install express-rate-limit --save
kill -9 $(lsof -ti:3003)
nohup node upload-server.cjs > upload-server.log 2>&1 &

# 4. 验证启动
lsof -ti:3003
# 有输出说明启动成功

# 5. 查看日志
tail -f upload-server.log
```

---

## 🛡️ 防止再次封禁（宝塔面板白名单）

1. 登录宝塔面板：https://43.154.80.163:8888
2. 进入【安全】→【Nginx防火墙】或【系统防火墙】
3. 点击【白名单】→【添加规则】
4. 输入IP：`203.27.106.244`
5. 备注：`本地开发机器（永久白名单）`
6. 点击【保存】

---

## ❓ 常见问题

### Q1：VNC登录密码忘了怎么办？
在腾讯云控制台，点击【重置密码】即可

### Q2：执行命令后还是连不上？
检查是否有其他防火墙规则：
```bash
# 查看所有防火墙规则
sudo iptables -L -n --line-numbers

# 查看宝塔防火墙
cat /www/server/panel/data/rules.json
```

### Q3：找不到VNC登录按钮？
不同云服务商名称不同：
- 腾讯云：VNC登录
- 阿里云：远程连接
- 华为云：远程登录

---

## 📞 需要帮助？
- 完整方案：查看 `防封禁完整方案.md`
- 快速指南：查看 `快速解封指南.md`
