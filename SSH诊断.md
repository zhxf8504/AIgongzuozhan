[root@VM-0-15-opencloudos ~]# # 1. 搜索特定 IP 的日志
echo "=== 查看 203.27.106.244 的连接记录 ==="
grep "203.27.106.244" /var/log/secure | tail -n 30 || echo "未发现该 IP 的记录"

# 2. 搜索所有连接尝试（看看是否有其他 IP 进来了，或者有报错）
echo -e "\n=== 最近 50 行 SSH 关键行为日志 ==="
tail -n 50 /var/log/secure | grep -iE "Connection from|Accepted|Failed|error|fatal|refused"
=== 查看 203.27.106.244 的连接记录 ===

=== 最近 50 行 SSH 关键行为日志 ===
2026-01-23T21:44:51.719621+08:00 VM-0-15-opencloudos sshd[14855]: Connection from 120.224.176.139 port 64185 on 10.5.0.15 port 22 rdomain ""
[root@VM-0-15-opencloudos ~]# 