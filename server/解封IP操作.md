# 解封IP + 添加白名单操作指南

## 步骤1：查看你的本地公网IP

在本地电脑运行：
```bash
curl ifconfig.me
```

或访问：https://www.ip.cn/

假设你的IP是：`203.27.106.244`（根据SSH诊断.md）

---

## 步骤2：登录服务器检查封禁规则

### 方法A：宝塔面板（推荐）

1. 登录宝塔面板：https://43.154.80.163:8888
2. 进入【安全】→【系统防火墙】
3. 查看【黑名单】或【CC防护规则】
4. 找到并删除 `203.27.106.244`

### 方法B：命令行检查

SSH登录服务器后执行：

```bash
# 检查iptables规则
sudo iptables -L -n --line-numbers | grep 203.27.106.244

# 检查fail2ban（如果安装了）
sudo fail2ban-client status
sudo fail2ban-client status sshd

# 检查Nginx限流
sudo cat /www/server/nginx/conf/nginx.conf | grep limit_req

# 检查宝塔防火墙
sudo cat /www/server/panel/data/rules.json
```

---

## 步骤3：解封IP

### 方法A：宝塔面板
1. 在【黑名单】中删除 `203.27.106.244`
2. 点击【保存】

### 方法B：命令行解封

```bash
# 删除iptables规则（假设规则编号是5）
sudo iptables -D INPUT 5

# fail2ban解封
sudo fail2ban-client set sshd unbanip 203.27.106.244

# 重启防火墙
sudo systemctl restart firewalld
```

---

## 步骤4：添加白名单（防止再次被封）

### 方法A：宝塔面板
1. 进入【安全】→【系统防火墙】
2. 点击【白名单】→【添加规则】
3. 输入IP：`203.27.106.244`
4. 备注：本地开发机器
5. 点击【保存】

### 方法B：iptables白名单

```bash
# 添加白名单规则（放在最前面）
sudo iptables -I INPUT 1 -s 203.27.106.244 -j ACCEPT

# 保存规则
sudo service iptables save
```

---

## 步骤5：调整CC防护阈值（可选）

如果你使用宝塔面板的Nginx防火墙：

1. 进入【安全】→【Nginx防火墙】
2. 调整CC防护参数：
   - 单IP请求频率：30次/秒 → 60次/秒
   - URI请求频率：60次/秒 → 120次/秒
   - 封禁时间：300秒 → 60秒

---

## 步骤6：测试连接

本地运行测试：

```bash
# 测试服务器连通性
curl https://juxian12345.cn/api/upload/health

# 期望输出：
# {"status":"ok","service":"upload-server","port":3003,...}
```

如果返回正常，说明已解封成功！

---

## 常见问题

### Q1：宝塔面板打不开怎么办？
可能是面板端口也被封了，需要通过云服务商控制台添加安全组规则

### Q2：不知道具体是哪个防火墙封的？
按以下顺序排查：
1. 云服务商安全组
2. 宝塔Nginx防火墙
3. 系统防火墙（firewalld/iptables）
4. fail2ban

### Q3：解封后还是连不上？
检查Nginx错误日志：
```bash
sudo tail -n 100 /www/wwwlogs/error.log
```
