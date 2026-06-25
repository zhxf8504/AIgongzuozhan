import React, { useState, useEffect } from 'react';
import {
  Users,
  Coins,
  BarChart3,
  Activity,
  Search,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Plus,
  Minus,
  DollarSign,
  Image,
  Video,
  Clock,
  Trash2,
  Eye,
  X,
  Key,
  Zap,
  Copy,
  RefreshCw,
  CreditCard,
  Tag,
  Mail
} from 'lucide-react';
import { request } from '../services/backendApi';
import { sendMessage } from '../services/messageService';

interface User {
  id: number;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  status: 'reviewing' | 'active' | 'disabled';
  points: number;
  invitationCode: string | null;
  premiumFeatures: { seedance?: boolean; [key: string]: boolean | undefined };
  createdAt: string;
}

interface InvitationCode {
  id: number;
  code: string;
  feature: string;
  status: 'active' | 'used' | 'expired' | 'revoked';
  created_by: number;
  created_by_email: string;
  used_by: number | null;
  used_by_email: string | null;
  used_at: string | null;
  expires_at: string | null;
  created_at: string;
  max_uses: number;
  used_count: number;
  bonus_points: number;
  remark: string | null;
}

interface Stats {
  users: { total: number; active: number; reviewing: number };
  todayGenerations: { images: number; videos: number };
  revenue: { total: number; currency: string };
}

interface ApiLog {
  id: number;
  user_id: number;
  type: string;
  engine: string;
  model: string;
  prompt: string;
  result_url: string;
  points_consumed: number;
  status: string;
  created_at: string;
  email: string;
  phone: string;
  balance: number;
  total_recharged: number;
  total_consumed: number;
}

interface PointsRecord {
  id: number;
  type: 'recharge' | 'consume' | 'adjust';
  amount: number;
  balanceAfter: number;
  description: string;
  relatedId?: string;
  createdAt: string;
}

interface UserPointsData {
  user: { id: number; email: string; phone: string };
  stats: { balance: number; totalRecharged: number; totalConsumed: number } | null;
  records: PointsRecord[];
}

interface RechargeRecord {
  id: number;
  orderNo: string;
  userId: number;
  email: string;
  phone: string;
  amount: number;
  points: number;
  paymentMethod: string | null;
  status: 'pending' | 'paid' | 'failed' | 'cancelled';
  paidAt: string | null;
  createdAt: string;
  invitationCode: string | null;
  invitationRemark: string | null;
}

const AdminPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'users' | 'points' | 'stats' | 'api' | 'invitations' | 'recharge' | 'messages'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [apiLogs, setApiLogs] = useState<ApiLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUserPoints, setSelectedUserPoints] = useState<UserPointsData | null>(null);
  const [loadingPoints, setLoadingPoints] = useState(false);
  const [rechargeRecords, setRechargeRecords] = useState<RechargeRecord[]>([]);
  const [loadingRecharge, setLoadingRecharge] = useState(false);
  const [rechargeStatusFilter, setRechargeStatusFilter] = useState<string>('');
  const [rechargeStartDate, setRechargeStartDate] = useState<string>('');
  const [rechargeEndDate, setRechargeEndDate] = useState<string>('');
  const [dateRangeError, setDateRangeError] = useState<string>('');
  const [rechargePage, setRechargePage] = useState(1);
  const rechargePerPage = 10;
  // API 监控手机号筛选
  const [phoneFilter, setPhoneFilter] = useState('');
  const [loadingApiLogs, setLoadingApiLogs] = useState(false);
  // 用户列表分页状态
  const [usersPage, setUsersPage] = useState(1);
  const usersPerPage = 15;
  // 邀请码状态
  const [invitationCodes, setInvitationCodes] = useState<InvitationCode[]>([]);
  const [loadingCodes, setLoadingCodes] = useState(false);
  const [genCount, setGenCount] = useState(1);
  const [genFeature, setGenFeature] = useState('seedance');
  const [genMaxUses, setGenMaxUses] = useState(1);
  const [genBonusPoints, setGenBonusPoints] = useState(50000);
  const [genRemark, setGenRemark] = useState('');
  const [generating, setGenerating] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [codesPage, setCodesPage] = useState(1);
  const codesPerPage = 10;

  // 消息状态
  const [msgTitle, setMsgTitle] = useState('');
  const [msgContent, setMsgContent] = useState('');
  const [msgTargetUserId, setMsgTargetUserId] = useState<string>('');
  const [msgType, setMsgType] = useState<'announcement' | 'notification' | 'system'>('notification');
  const [sending, setSending] = useState(false);

  const loadUsers = async () => {
    try {
      setLoading(true);
      // 传递较大的 limit 以确保获取所有用户（后端默认只返回 20 条）
      const response = await request<{ users: User[] }>('/api/admin/users?limit=500', { method: 'GET' });
      setUsers(response.users);
    } catch (error) {
      console.error('加载用户列表失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const response = await request<Stats>('/api/admin/stats', { method: 'GET' });
      setStats(response);
    } catch (error) {
      console.error('加载统计数据失败:', error);
    }
  };

  const handlePhoneFilter = async () => {
    setLoadingApiLogs(true);
    await loadApiLogs(phoneFilter);
  };

  const loadApiLogs = async (phone?: string) => {
    try {
      let url = '/api/admin/api-logs';
      if (phone) {
        url += `?phone=${encodeURIComponent(phone)}`;
      }
      const response = await request<{ logs: ApiLog[] }>(url, { method: 'GET' });
      setApiLogs(response.logs);
    } catch (error) {
      console.error('加载API日志失败:', error);
    } finally {
      setLoadingApiLogs(false);
    }
  };

  const loadRechargeRecords = async (status?: string, startDate?: string, endDate?: string) => {
    // 校验日期范围不超过 3 个月
    if (startDate && endDate) {
      const start = new Date(startDate);
      const end = new Date(endDate);
      if (end < start) {
        setDateRangeError('结束日期不能早于开始日期');
        return;
      }
      const maxEnd = new Date(start);
      maxEnd.setMonth(maxEnd.getMonth() + 3);
      if (end > maxEnd) {
        setDateRangeError('时间范围最多 3 个月');
        return;
      }
    }
    setDateRangeError('');
    try {
      setLoadingRecharge(true);
      const params = new URLSearchParams();
      if (status) params.set('status', status);
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const response = await request<{ records: RechargeRecord[] }>(`/api/admin/recharge-records${qs}`, { method: 'GET' });
      setRechargeRecords(response.records);
      setRechargePage(1);
    } catch (error) {
      console.error('加载充值记录失败:', error);
    } finally {
      setLoadingRecharge(false);
    }
  };

  // 导出 CSV
  const exportRechargeCSV = () => {
    if (rechargeRecords.length === 0) return;
    const headers = ['创建时间', '邮箱', '手机号', '订单号', '金额(¥)', '点数', '支付方式', '状态', '邀请码', '备注（来源）'];
    const statusMap: Record<string, string> = { paid: '已支付', pending: '待支付', failed: '失败', cancelled: '已取消' };
    const methodMap: Record<string, string> = { alipay: '支付宝', wechat: '微信' };
    const rows = rechargeRecords.map(r => [
      new Date(r.createdAt).toLocaleString('zh-CN'),
      r.email,
      r.phone,
      r.orderNo,
      r.amount.toFixed(2),
      r.points.toString(),
      r.paymentMethod ? (methodMap[r.paymentMethod] || r.paymentMethod) : '',
      statusMap[r.status] || r.status,
      r.invitationCode || '',
      r.invitationRemark || '',
    ]);
    const csvContent = [headers, ...rows]
      .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStr = rechargeStartDate && rechargeEndDate
      ? `${rechargeStartDate}_${rechargeEndDate}`
      : new Date().toISOString().slice(0, 10);
    a.download = `充值记录_${dateStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const loadInvitationCodes = async () => {
    try {
      setLoadingCodes(true);
      const response = await request<{ invitationCodes: InvitationCode[] }>('/api/admin/invitation-codes', { method: 'GET' });
      setInvitationCodes(response.invitationCodes || []);
    } catch (error) {
      console.error('加载邀请码失败:', error);
    } finally {
      setLoadingCodes(false);
    }
  };

  const approveUser = async (userId: number, status: 'active' | 'disabled') => {
    try {
      await request(`/api/admin/users/${userId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setUsersPage(1);
      await loadUsers();
    } catch (error) {
      console.error('审核用户失败:', error);
      alert('操作失败');
    }
  };

  const adjustPoints = async (userId: number, amount: number) => {
    const description = prompt(`请输入${amount > 0 ? '充值' : '扣除'}说明：`);
    if (!description) return;
    try {
      const result = await request(`/api/admin/users/${userId}/adjust-points`, {
        method: 'POST',
        body: JSON.stringify({ amount, description }),
      });
      await loadUsers();
      alert(`点数调整成功！${amount > 0 ? '+' : ''}${amount}点，调整后余额：${result.newBalance}点`);
    } catch (error: any) {
      const msg = error?.message || '操作失败';
      console.error('调整点数失败:', error);
      alert(`点数调整失败：${msg}`);
      // 失败时也刷新列表，确保显示最新余额
      await loadUsers().catch(() => {});
    }
  };

  const deleteUser = async (userId: number, userEmail: string) => {
    if (!confirm(`确定要删除用户 ${userEmail} 吗？此操作不可恢复！`)) return;
    try {
      await request(`/api/admin/users/${userId}`, { method: 'DELETE' });
      setUsersPage(1);
      await loadUsers();
      alert('用户已删除');
    } catch (error: any) {
      console.error('删除用户失败:', error);
      alert(error.message || '操作失败');
    }
  };

  const loadUserPointsRecords = async (userId: number) => {
    try {
      setLoadingPoints(true);
      const response = await request<UserPointsData>(`/api/admin/users/${userId}/points-records`, { method: 'GET' });
      setSelectedUserPoints(response);
    } catch (error) {
      console.error('加载用户点数记录失败:', error);
      alert('加载失败');
    } finally {
      setLoadingPoints(false);
    }
  };

  // 切换 Seedance 权限
  const toggleSeedance = async (user: User) => {
    const hasSeedance = user.premiumFeatures?.seedance === true;
    const action = hasSeedance ? '关闭' : '开启';
    if (!confirm(`确定要${action}用户 ${user.email} 的地表最强权限吗？`)) return;
    try {
      if (hasSeedance) {
        await request(`/api/admin/users/${user.id}/permissions/seedance`, { method: 'DELETE' });
      } else {
        await request(`/api/admin/users/${user.id}/permissions`, {
          method: 'POST',
          body: JSON.stringify({ feature: 'seedance' }),
        });
      }
      setUsersPage(1);
      await loadUsers();
    } catch (error) {
      console.error('切换权限失败:', error);
      alert('操作失败');
    }
  };

  // 生成邀请码
  const generateCodes = async () => {
    try {
      setGenerating(true);
      await request('/api/admin/invitation-codes', {
        method: 'POST',
        body: JSON.stringify({ feature: genFeature, count: genCount, maxUses: genMaxUses, bonusPoints: genBonusPoints, remark: genRemark }),
      });
      await loadInvitationCodes();
      setCodesPage(1);
    } catch (error) {
      console.error('生成邀请码失败:', error);
      alert('生成失败');
    } finally {
      setGenerating(false);
    }
  };

  // 撤销邀请码
  const revokeCode = async (codeId: number) => {
    if (!confirm('确定要撤销这个邀请码吗？')) return;
    try {
      await request(`/api/admin/invitation-codes/${codeId}`, { method: 'DELETE' });
      await loadInvitationCodes();
    } catch (error) {
      console.error('撤销邀请码失败:', error);
      alert('操作失败');
    }
  };

  // 复制邀请码
  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  // 发送消息
  const handleSendMessage = async () => {
    if (!msgTitle.trim() || !msgContent.trim()) {
      alert('请填写标题和内容');
      return;
    }
    try {
      setSending(true);
      const targetId = msgTargetUserId.trim() ? parseInt(msgTargetUserId) : null;
      await sendMessage(msgTitle, msgContent, targetId, msgType);
      alert('消息发送成功！');
      setMsgTitle('');
      setMsgContent('');
      setMsgTargetUserId('');
    } catch (error: any) {
      alert(error.message || '发送失败');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    loadUsers();
    loadStats();
    loadApiLogs();
  }, []);

  useEffect(() => {
    if (activeTab === 'invitations') {
      loadInvitationCodes();
    } else if (activeTab === 'recharge') {
      loadRechargeRecords(rechargeStatusFilter || undefined, rechargeStartDate || undefined, rechargeEndDate || undefined);
    }
  }, [activeTab]);

  const filteredUsers = users.filter(u =>
    u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.phone.includes(searchQuery)
  );

  const usersByPoints = [...users].sort((a, b) => b.points - a.points);

  const statsDisplay = stats ? [
    { label: '总用户数', value: stats.users.total.toString(), change: `审核中: ${stats.users.reviewing}`, positive: true },
    { label: '今日生成图片', value: stats.todayGenerations.images.toLocaleString(), change: '张', positive: true },
    { label: '今日生成视频', value: stats.todayGenerations.videos.toLocaleString(), change: '个', positive: true },
    { label: '总营收', value: `¥${stats.revenue.total.toFixed(2)}`, change: stats.revenue.currency, positive: true },
  ] : [];

  const statusBadge = (status: InvitationCode['status']) => {
    const map = {
      active: 'bg-green-500/10 text-green-500',
      used: 'bg-gray-500/10 text-gray-400',
      expired: 'bg-orange-500/10 text-orange-400',
      revoked: 'bg-red-500/10 text-red-500',
    };
    const label = { active: '有效', used: '已使用', expired: '已过期', revoked: '已撤销' };
    return (
      <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${map[status]}`}>
        {label[status]}
      </span>
    );
  };

  return (
    <div className="flex h-full bg-[#0a0a0a]">
      {/* 点数记录弹窗 */}
      {selectedUserPoints && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl w-[760px] max-h-[80vh] flex flex-col">
            <div className="p-6 border-b border-gray-800 flex items-center justify-between flex-shrink-0">
              <div>
                <h3 className="font-bold text-lg text-white flex items-center gap-2">
                  <Coins size={20} className="text-yellow-500" />
                  点数使用记录
                </h3>
                <p className="text-sm text-gray-400 mt-1">
                  {selectedUserPoints.user.email} · #{selectedUserPoints.user.id}
                </p>
              </div>
              <button onClick={() => setSelectedUserPoints(null)} className="p-2 hover:bg-gray-700 rounded-lg text-gray-400 transition-colors">
                <X size={20} />
              </button>
            </div>
            {selectedUserPoints.stats && (
              <div className="grid grid-cols-3 gap-4 p-6 border-b border-gray-800 flex-shrink-0">
                <div className="bg-blue-500/10 border border-blue-500/20 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-blue-400 tabular-nums">{selectedUserPoints.stats.balance.toLocaleString()}</div>
                  <div className="text-xs text-gray-500 mt-1">当前余额</div>
                </div>
                <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-green-400 tabular-nums">+{selectedUserPoints.stats.totalRecharged.toLocaleString()}</div>
                  <div className="text-xs text-gray-500 mt-1">累计充值</div>
                </div>
                <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-4 text-center">
                  <div className="text-2xl font-bold text-red-400 tabular-nums">-{selectedUserPoints.stats.totalConsumed.toLocaleString()}</div>
                  <div className="text-xs text-gray-500 mt-1">累计消耗</div>
                </div>
              </div>
            )}
            <div className="flex-1 overflow-y-auto">
              {loadingPoints ? (
                <div className="p-8 text-center text-gray-500">加载中...</div>
              ) : selectedUserPoints.records.length === 0 ? (
                <div className="p-8 text-center text-gray-500">暂无点数记录</div>
              ) : (
                <table className="w-full text-left">
                  <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest sticky top-0">
                    <tr>
                      <th className="px-6 py-3">时间</th>
                      <th className="px-6 py-3">类型</th>
                      <th className="px-6 py-3">变动</th>
                      <th className="px-6 py-3">余额</th>
                      <th className="px-6 py-3">说明</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800/50">
                    {selectedUserPoints.records.map(r => (
                      <tr key={r.id} className="hover:bg-gray-800/20 transition-colors">
                        <td className="px-6 py-3 text-xs text-gray-500 whitespace-nowrap">
                          {new Date(r.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-6 py-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            r.type === 'recharge' ? 'bg-green-500/10 text-green-500' :
                            r.type === 'consume' ? 'bg-red-500/10 text-red-500' :
                            'bg-yellow-500/10 text-yellow-500'
                          }`}>
                            {r.type === 'recharge' ? '充值' : r.type === 'consume' ? '消耗' : '调整'}
                          </span>
                        </td>
                        <td className={`px-6 py-3 text-sm font-bold tabular-nums ${
                          r.type === 'recharge' || (r.type === 'adjust' && r.amount > 0) ? 'text-green-400' : 'text-red-400'
                        }`}>
                          {r.type === 'recharge' || (r.type === 'adjust' && r.amount > 0) ? '+' : '-'}
                          {Math.abs(r.amount).toLocaleString()}
                        </td>
                        <td className="px-6 py-3 text-sm text-gray-400 tabular-nums">{r.balanceAfter.toLocaleString()}</td>
                        <td className="px-6 py-3 text-xs text-gray-400 max-w-[200px] truncate" title={r.description}>{r.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <div className="w-64 bg-[#141414] border-r border-gray-800 p-6 flex flex-col gap-8">
        <div className="flex items-center gap-3 px-2">
          <ShieldCheck className="text-blue-500" />
          <h2 className="font-bold text-white">管理控制台</h2>
        </div>
        <nav className="flex flex-col gap-2">
          {[
            { id: 'users', label: '用户管理', icon: <Users size={18} /> },
            { id: 'invitations', label: '邀请码管理', icon: <Key size={18} /> },
            { id: 'recharge', label: '充值记录', icon: <CreditCard size={18} /> },
            { id: 'points', label: '点数管理', icon: <Coins size={18} /> },
            { id: 'stats', label: '数据统计', icon: <BarChart3 size={18} /> },
            { id: 'api', label: 'API 监控', icon: <Activity size={18} /> },
            { id: 'messages', label: '消息管理', icon: <Mail size={18} /> },
          ].map(item => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id as any)}
              className={`flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium text-sm ${
                activeTab === item.id
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/20'
                  : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Content */}
      <div className="flex-1 p-8 overflow-y-auto">
        {/* 统计卡片 */}
        <div className="grid grid-cols-4 gap-6 mb-10">
          {statsDisplay.map(s => (
            <div key={s.label} className="bg-[#1a1a1a] p-6 rounded-2xl border border-gray-800 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs text-gray-500 font-bold uppercase tracking-wider">{s.label}</span>
                <div className="text-[10px] font-bold px-1.5 py-0.5 rounded text-gray-400">{s.change}</div>
              </div>
              <p className="text-3xl font-bold text-white tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {/* 用户管理 */}
        {activeTab === 'users' && (
          <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-6 border-b border-gray-800 flex items-center justify-between">
              <h3 className="font-bold text-lg text-white">用户列表</h3>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
                <input
                  type="text"
                  placeholder="搜索邮箱或手机号..."
                  className="bg-gray-900 border border-gray-800 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-64"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
            {loading ? (
              <div className="p-8 text-center text-gray-500">加载中...</div>
            ) : (
              <>
              <table className="w-full text-left">
                <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-4 py-4">用户 ID</th>
                    <th className="px-4 py-4">账号信息</th>
                    <th className="px-4 py-4">角色</th>
                    <th className="px-4 py-4">当前点数</th>
                    <th className="px-4 py-4">地表最强</th>
                    <th className="px-4 py-4">状态</th>
                    <th className="px-4 py-4">加入日期</th>
                    <th className="px-4 py-4">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {filteredUsers.slice((usersPage - 1) * usersPerPage, usersPage * usersPerPage).map(u => (
                    <tr key={u.id} className="hover:bg-gray-800/30 transition-colors">
                      <td className="px-4 py-4 text-xs font-mono text-gray-500">#{u.id}</td>
                      <td className="px-4 py-4">
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-gray-200">{u.email}</span>
                          <span className="text-xs text-gray-500">{u.phone}</span>
                        </div>
                      </td>
                      <td className="px-4 py-4">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                          u.role === 'admin' ? 'bg-purple-500/10 text-purple-500' : 'bg-gray-500/10 text-gray-500'
                        }`}>
                          {u.role === 'admin' ? '管理员' : '用户'}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-sm font-bold text-blue-400 tabular-nums">{u.points.toLocaleString()}</td>
                      {/* Seedance 权限开关 */}
                      <td className="px-4 py-4">
                        {u.role !== 'admin' ? (
                          <button
                            onClick={() => toggleSeedance(u)}
                            title={u.premiumFeatures?.seedance ? '点击关闭地表最强' : '点击开启地表最强'}
                            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                              u.premiumFeatures?.seedance ? 'bg-purple-600' : 'bg-gray-700'
                            }`}
                          >
                            <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform shadow ${
                              u.premiumFeatures?.seedance ? 'translate-x-6' : 'translate-x-1'
                            }`} />
                          </button>
                        ) : (
                          <span className="text-xs text-gray-600">—</span>
                        )}
                      </td>
                      <td className="px-4 py-4">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                          u.status === 'active' ? 'bg-green-500/10 text-green-500' :
                          u.status === 'reviewing' ? 'bg-yellow-500/10 text-yellow-500' :
                          'bg-red-500/10 text-red-500'
                        }`}>
                          {u.status === 'active' ? '正常' : u.status === 'reviewing' ? '审核中' : '已禁用'}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-xs text-gray-500">
                        {new Date(u.createdAt).toLocaleDateString('zh-CN')}
                      </td>
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-2">
                          {u.status === 'reviewing' && (
                            <>
                              <button onClick={() => approveUser(u.id, 'active')} className="p-1.5 hover:bg-green-500/10 rounded text-green-500 transition-colors" title="通过审核">
                                <CheckCircle size={16} />
                              </button>
                              <button onClick={() => approveUser(u.id, 'disabled')} className="p-1.5 hover:bg-red-500/10 rounded text-red-500 transition-colors" title="拒绝">
                                <XCircle size={16} />
                              </button>
                            </>
                          )}
                          {u.status === 'active' && (
                            <>
                              <button onClick={() => { const a = prompt('请输入充值点数：'); if (a) adjustPoints(u.id, parseInt(a)); }} className="p-1.5 hover:bg-blue-500/10 rounded text-blue-500 transition-colors" title="充值点数">
                                <Plus size={16} />
                              </button>
                              <button onClick={() => { const a = prompt('请输入扣除点数：'); if (a) adjustPoints(u.id, -parseInt(a)); }} className="p-1.5 hover:bg-orange-500/10 rounded text-orange-500 transition-colors" title="扣除点数">
                                <Minus size={16} />
                              </button>
                              <button onClick={() => loadUserPointsRecords(u.id)} className="p-1.5 hover:bg-purple-500/10 rounded text-purple-500 transition-colors" title="查看点数记录">
                                <Eye size={16} />
                              </button>
                            </>
                          )}
                          {u.role !== 'admin' && (
                            <button onClick={() => deleteUser(u.id, u.email)} className="p-1.5 hover:bg-red-500/10 rounded text-red-500 transition-colors" title="删除用户">
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(() => {
                const totalPages = Math.max(1, Math.ceil(filteredUsers.length / usersPerPage));
                return (
                  <div className="flex items-center justify-between px-6 py-4 border-t border-gray-800">
                    <span className="text-xs text-gray-500">第 {usersPage}/{totalPages} 页，共 {filteredUsers.length} 条</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setUsersPage(p => Math.max(1, p - 1))}
                        disabled={usersPage <= 1}
                        className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >上一页</button>
                      <button
                        onClick={() => setUsersPage(p => Math.min(totalPages, p + 1))}
                        disabled={usersPage >= totalPages}
                        className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                      >下一页</button>
                    </div>
                  </div>
                );
              })()}
              </>
            )}
          </div>
        )}

        {/* 邀请码管理 */}
        {activeTab === 'invitations' && (
          <div className="space-y-6">
            {/* 生成邀请码 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-4 flex items-center gap-2">
                <Key size={20} className="text-yellow-500" />
                生成邀请码
              </h3>
              <div className="flex flex-wrap items-end gap-4">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">功能权限</label>
                  <select
                    value={genFeature}
                    onChange={(e) => setGenFeature(e.target.value)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="seedance">地表最强 (Seedance)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">生成数量</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={genCount}
                    onChange={(e) => setGenCount(parseInt(e.target.value) || 1)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-24"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">使用次数 <span className="text-red-400">*</span></label>
                  <input
                    type="number"
                    min={1}
                    max={9999}
                    value={genMaxUses}
                    onChange={(e) => setGenMaxUses(parseInt(e.target.value) || 1)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-28"
                    placeholder="例如: 10"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">赠送点数</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={genBonusPoints}
                    onChange={(e) => setGenBonusPoints(parseInt(e.target.value) || 0)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-32"
                    placeholder="默认 50000"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">备注（可选）</label>
                  <input
                    type="text"
                    value={genRemark}
                    onChange={(e) => setGenRemark(e.target.value)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 w-48"
                    placeholder="例如：给张三的邀请码"
                    maxLength={200}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500 opacity-0">生成</label>
                  <button
                    onClick={generateCodes}
                    disabled={generating}
                    className="flex items-center gap-2 px-4 py-2 bg-yellow-600 hover:bg-yellow-500 disabled:opacity-50 text-white text-sm font-bold rounded-lg transition-colors"
                  >
                    <Zap size={16} />
                    {generating ? '生成中...' : '生成邀请码'}
                  </button>
                </div>
                <div className="flex flex-col gap-1 ml-auto">
                  <label className="text-xs text-gray-500 opacity-0">刷新</label>
                  <button
                    onClick={loadInvitationCodes}
                    className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
                  >
                    <RefreshCw size={14} />
                    刷新
                  </button>
                </div>
              </div>
            </div>

            {/* 邀请码列表 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
              <div className="p-6 border-b border-gray-800 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg text-white">邀请码列表</h3>
                  <p className="text-sm text-gray-500 mt-1">共 {invitationCodes.filter(c => c.status !== 'revoked').length} 个邀请码</p>
                </div>
                <div className="flex items-center gap-4">
                <button
                  onClick={() => {
                    const activeCodes = invitationCodes.filter(c => c.status !== 'revoked');
                    if (activeCodes.length === 0) return;
                    const headers = ['邀请码', '权限', '状态', '已用/总次数', '赠送点数', '备注', '使用者', '创建时间'];
                    const statusLabel: Record<string, string> = { active: '有效', used: '已使用', expired: '已过期', revoked: '已撤销' };
                    const rows = activeCodes.map(c => [
                      c.code,
                      c.feature === 'seedance' ? '地表最强' : c.feature,
                      statusLabel[c.status] || c.status,
                      `${c.used_count}/${c.max_uses}`,
                      c.bonus_points > 0 ? `+${c.bonus_points}` : '0',
                      c.remark || '',
                      c.used_by_email || '',
                      new Date(c.created_at).toLocaleString('zh-CN'),
                    ]);
                    const csv = [headers, ...rows].map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
                    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `邀请码_${new Date().toISOString().slice(0, 10)}.csv`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                  }}
                  disabled={invitationCodes.filter(c => c.status !== 'revoked').length === 0}
                  className="flex items-center gap-2 px-4 py-2 bg-green-700 hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold rounded-lg transition-colors"
                >
                  <DollarSign size={16} />
                  导出 CSV
                </button>
                <div className="flex gap-3 text-xs text-gray-500">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" />有效: {invitationCodes.filter(c => c.status === 'active').length}</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-500 inline-block" />已用: {invitationCodes.filter(c => c.status === 'used').length}</span>
                </div>
                </div>
              </div>
              {loadingCodes ? (
                <div className="p-8 text-center text-gray-500">加载中...</div>
              ) : invitationCodes.filter(c => c.status !== 'revoked').length === 0 ? (
                <div className="p-12 text-center text-gray-500">
                  <Key size={32} className="mx-auto mb-3 opacity-30" />
                  <p>还没有邀请码，点击上方「生成邀请码」创建</p>
                </div>
              ) : (
                <>
                <table className="w-full text-left">
                  <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                    <tr>
                      <th className="px-6 py-4">邀请码</th>
                      <th className="px-6 py-4">权限</th>
                      <th className="px-6 py-4">状态</th>
                      <th className="px-6 py-4">使用情况</th>
                      <th className="px-6 py-4">赠送点数</th>
                      <th className="px-6 py-4">备注</th>
                      <th className="px-6 py-4">使用者</th>
                      <th className="px-6 py-4">创建时间</th>
                      <th className="px-6 py-4">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {invitationCodes.filter(c => c.status !== 'revoked').slice((codesPage - 1) * codesPerPage, codesPage * codesPerPage).map(code => (
                      <tr key={code.id} className="hover:bg-gray-800/30 transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-bold text-yellow-400 tracking-widest">{code.code}</span>
                            <button
                              onClick={() => copyCode(code.code)}
                              className="p-1 hover:bg-gray-700 rounded text-gray-500 hover:text-gray-300 transition-colors"
                              title="复制"
                            >
                              {copiedCode === code.code ? (
                                <CheckCircle size={14} className="text-green-500" />
                              ) : (
                                <Copy size={14} />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-purple-500/10 text-purple-400 uppercase">
                            {code.feature === 'seedance' ? '地表最强' : code.feature}
                          </span>
                        </td>
                        <td className="px-6 py-4">{statusBadge(code.status)}</td>
                        <td className="px-6 py-4">
                          <span className="text-sm font-bold tabular-nums text-gray-300">
                            {code.used_count} / {code.max_uses}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-sm font-bold tabular-nums text-yellow-400">
                          {code.bonus_points > 0 ? `+${code.bonus_points.toLocaleString()}` : '—'}
                        </td>
                        <td className="px-6 py-4 text-xs text-gray-400 max-w-[160px] truncate" title={code.remark || ''}>
                          {code.remark || <span className="text-gray-600">—</span>}
                        </td>
                        <td className="px-6 py-4 text-xs text-gray-500">
                          {code.used_by_email ? (
                            <span className="text-gray-300">{code.used_by_email}</span>
                          ) : '—'}
                        </td>
                        <td className="px-6 py-4 text-xs text-gray-500">
                          {new Date(code.created_at).toLocaleDateString('zh-CN')}
                        </td>
                        <td className="px-6 py-4">
                          {code.status === 'active' && (
                            <button
                              onClick={() => revokeCode(code.id)}
                              className="text-xs px-3 py-1 rounded-lg bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-colors"
                            >
                              撤销
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(() => {
                  const filtered = invitationCodes.filter(c => c.status !== 'revoked');
                  const totalPages = Math.max(1, Math.ceil(filtered.length / codesPerPage));
                  return (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-gray-800">
                      <span className="text-xs text-gray-500">第 {codesPage}/{totalPages} 页，共 {filtered.length} 条</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setCodesPage(p => Math.max(1, p - 1))}
                          disabled={codesPage <= 1}
                          className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >上一页</button>
                        <button
                          onClick={() => setCodesPage(p => Math.min(totalPages, p + 1))}
                          disabled={codesPage >= totalPages}
                          className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >下一页</button>
                      </div>
                    </div>
                  );
                })()}
                </>
              )}
            </div>
          </div>
        )}

        {/* 充值记录 */}
        {activeTab === 'recharge' && (
          <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-6 border-b border-gray-800">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="font-bold text-lg text-white flex items-center gap-2">
                    <CreditCard size={20} className="text-green-500" />
                    充值记录
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">共 {rechargeRecords.length} 条记录</p>
                </div>
                <button
                  onClick={exportRechargeCSV}
                  disabled={rechargeRecords.length === 0}
                  className="flex items-center gap-2 px-4 py-2 bg-green-700 hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold rounded-lg transition-colors"
                >
                  <DollarSign size={16} />
                  导出 CSV
                </button>
              </div>
              {/* 筛选栏 */}
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">开始日期</label>
                  <input
                    type="date"
                    value={rechargeStartDate}
                    onChange={(e) => setRechargeStartDate(e.target.value)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">结束日期</label>
                  <input
                    type="date"
                    value={rechargeEndDate}
                    onChange={(e) => setRechargeEndDate(e.target.value)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500">支付状态</label>
                  <select
                    value={rechargeStatusFilter}
                    onChange={(e) => setRechargeStatusFilter(e.target.value)}
                    className="bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="">全部状态</option>
                    <option value="paid">已支付</option>
                    <option value="pending">待支付</option>
                    <option value="failed">失败</option>
                    <option value="cancelled">已取消</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500 opacity-0">查询</label>
                  <button
                    onClick={() => loadRechargeRecords(rechargeStatusFilter || undefined, rechargeStartDate || undefined, rechargeEndDate || undefined)}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-600 text-white text-sm font-bold rounded-lg transition-colors"
                  >
                    查询
                  </button>
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-xs text-gray-500 opacity-0">重置</label>
                  <button
                    onClick={() => {
                      setRechargeStartDate('');
                      setRechargeEndDate('');
                      setRechargeStatusFilter('');
                      setDateRangeError('');
                      loadRechargeRecords();
                    }}
                    className="flex items-center gap-2 px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm rounded-lg transition-colors"
                  >
                    <RefreshCw size={14} />
                    重置
                  </button>
                </div>
                {dateRangeError && (
                  <p className="text-xs text-red-400 self-end pb-2">{dateRangeError}</p>
                )}
                <p className="text-xs text-gray-600 self-end pb-2">（时间范围最多 3 个月）</p>
              </div>
            </div>
            {loadingRecharge ? (
              <div className="p-8 text-center text-gray-500">加载中...</div>
            ) : rechargeRecords.length === 0 ? (
              <div className="p-12 text-center text-gray-500">
                <CreditCard size={32} className="mx-auto mb-3 opacity-30" />
                <p>暂无充值记录</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left">
                  <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                    <tr>
                      <th className="px-4 py-4">创建时间</th>
                      <th className="px-4 py-4">用户</th>
                      <th className="px-4 py-4">订单号</th>
                      <th className="px-4 py-4">金额</th>
                      <th className="px-4 py-4">点数</th>
                      <th className="px-4 py-4">支付方式</th>
                      <th className="px-4 py-4">状态</th>
                      <th className="px-4 py-4">邀请码</th>
                      <th className="px-4 py-4">备注（来源）</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {rechargeRecords.slice((rechargePage - 1) * rechargePerPage, rechargePage * rechargePerPage).map(r => (
                      <tr key={r.id} className="hover:bg-gray-800/30 transition-colors">
                        <td className="px-4 py-4 text-xs text-gray-500 whitespace-nowrap">
                          {new Date(r.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-col">
                            <span className="text-sm font-bold text-gray-200">{r.email}</span>
                            <span className="text-xs text-gray-500">{r.phone}</span>
                          </div>
                        </td>
                        <td className="px-4 py-4 text-xs font-mono text-gray-400">{r.orderNo}</td>
                        <td className="px-4 py-4 text-sm font-bold text-green-400 tabular-nums">¥{r.amount.toFixed(2)}</td>
                        <td className="px-4 py-4 text-sm font-bold text-blue-400 tabular-nums">+{r.points.toLocaleString()}</td>
                        <td className="px-4 py-4">
                          {r.paymentMethod ? (
                            <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                              r.paymentMethod === 'alipay' ? 'bg-blue-500/10 text-blue-400' : 'bg-green-500/10 text-green-400'
                            }`}>
                              {r.paymentMethod === 'alipay' ? '支付宝' : '微信'}
                            </span>
                          ) : <span className="text-gray-600">—</span>}
                        </td>
                        <td className="px-4 py-4">
                          <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                            r.status === 'paid' ? 'bg-green-500/10 text-green-500' :
                            r.status === 'pending' ? 'bg-yellow-500/10 text-yellow-500' :
                            r.status === 'failed' ? 'bg-red-500/10 text-red-500' :
                            'bg-gray-500/10 text-gray-400'
                          }`}>
                            {r.status === 'paid' ? '已支付' : r.status === 'pending' ? '待支付' : r.status === 'failed' ? '失败' : '已取消'}
                          </span>
                        </td>
                        <td className="px-4 py-4">
                          {r.invitationCode ? (
                            <span className="font-mono text-xs font-bold text-yellow-400 tracking-widest">{r.invitationCode}</span>
                          ) : <span className="text-gray-600 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-4">
                          {r.invitationRemark ? (
                            <span className="flex items-center gap-1 text-xs text-purple-400">
                              <Tag size={12} />
                              {r.invitationRemark}
                            </span>
                          ) : <span className="text-gray-600 text-xs">—</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {(() => {
                  const totalPages = Math.max(1, Math.ceil(rechargeRecords.length / rechargePerPage));
                  return (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-gray-800">
                      <span className="text-xs text-gray-500">第 {rechargePage}/{totalPages} 页，共 {rechargeRecords.length} 条</span>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setRechargePage(p => Math.max(1, p - 1))}
                          disabled={rechargePage <= 1}
                          className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >上一页</button>
                        <button
                          onClick={() => setRechargePage(p => Math.min(totalPages, p + 1))}
                          disabled={rechargePage >= totalPages}
                          className="px-3 py-1.5 text-xs rounded-lg bg-gray-800 text-gray-300 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                        >下一页</button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

        {/* 点数管理 */}
        {activeTab === 'points' && (
          <div className="space-y-6">
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
              <div className="p-6 border-b border-gray-800">
                <h3 className="font-bold text-lg text-white">点数排行榜</h3>
                <p className="text-sm text-gray-500 mt-1">按用户点数余额排序</p>
              </div>
              <div className="p-6 space-y-3">
                {usersByPoints.slice(0, 10).map((user, index) => (
                  <div key={user.id} className="flex items-center justify-between p-4 bg-gray-900/50 rounded-xl hover:bg-gray-800/50 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm ${
                        index === 0 ? 'bg-yellow-500/20 text-yellow-500' :
                        index === 1 ? 'bg-gray-400/20 text-gray-400' :
                        index === 2 ? 'bg-orange-500/20 text-orange-500' :
                        'bg-gray-700 text-gray-400'
                      }`}>#{index + 1}</div>
                      <div>
                        <div className="font-bold text-white">{user.email}</div>
                        <div className="text-xs text-gray-500">{user.phone}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-2xl font-bold text-blue-400 tabular-nums">{user.points.toLocaleString()}</div>
                        <div className="text-xs text-gray-500">点数余额</div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => { const a = prompt('请输入充值点数：'); if (a) adjustPoints(user.id, parseInt(a)); }} className="p-2 hover:bg-blue-500/10 rounded-lg text-blue-500 transition-colors"><Plus size={16} /></button>
                        <button onClick={() => { const a = prompt('请输入扣除点数：'); if (a) adjustPoints(user.id, -parseInt(a)); }} className="p-2 hover:bg-orange-500/10 rounded-lg text-orange-500 transition-colors"><Minus size={16} /></button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 数据统计 */}
        {activeTab === 'stats' && stats && (
          <div className="space-y-6">
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <Users size={20} className="text-blue-500" />用户统计
              </h3>
              <div className="grid grid-cols-3 gap-6">
                <div className="text-center p-6 bg-gray-900/50 rounded-xl">
                  <div className="text-4xl font-bold text-white mb-2">{stats.users.total}</div>
                  <div className="text-sm text-gray-500">总用户数</div>
                </div>
                <div className="text-center p-6 bg-green-500/5 rounded-xl border border-green-500/20">
                  <div className="text-4xl font-bold text-green-500 mb-2">{stats.users.active}</div>
                  <div className="text-sm text-gray-500">活跃用户</div>
                </div>
                <div className="text-center p-6 bg-yellow-500/5 rounded-xl border border-yellow-500/20">
                  <div className="text-4xl font-bold text-yellow-500 mb-2">{stats.users.reviewing}</div>
                  <div className="text-sm text-gray-500">待审核</div>
                </div>
              </div>
            </div>
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <Activity size={20} className="text-purple-500" />今日生成统计
              </h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="flex items-center gap-4 p-6 bg-blue-500/5 rounded-xl border border-blue-500/20">
                  <div className="p-3 bg-blue-500/10 rounded-lg"><Image size={32} className="text-blue-500" /></div>
                  <div>
                    <div className="text-3xl font-bold text-white">{stats.todayGenerations.images.toLocaleString()}</div>
                    <div className="text-sm text-gray-500">图片生成</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-6 bg-purple-500/5 rounded-xl border border-purple-500/20">
                  <div className="p-3 bg-purple-500/10 rounded-lg"><Video size={32} className="text-purple-500" /></div>
                  <div>
                    <div className="text-3xl font-bold text-white">{stats.todayGenerations.videos.toLocaleString()}</div>
                    <div className="text-sm text-gray-500">视频生成</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <DollarSign size={20} className="text-green-500" />营收统计
              </h3>
              <div className="p-8 bg-gradient-to-br from-green-500/10 to-emerald-500/5 rounded-xl border border-green-500/20 text-center">
                <div className="text-5xl font-bold text-green-500 mb-2">¥{stats.revenue.total.toFixed(2)}</div>
                <div className="text-sm text-gray-500">累计营收（{stats.revenue.currency}）</div>
              </div>
            </div>
          </div>
        )}

        {/* API 监控 */}
        {activeTab === 'api' && (
          <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-6 border-b border-gray-800">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg text-white">用户生成记录</h3>
                  <p className="text-sm text-gray-500 mt-1">最近 100 条图片/视频生成记录</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <input
                      type="text"
                      value={phoneFilter}
                      onChange={(e) => setPhoneFilter(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handlePhoneFilter()}
                      placeholder="输入手机号筛选"
                      className="w-48 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600" />
                  </div>
                  <button
                    onClick={handlePhoneFilter}
                    disabled={loadingApiLogs}
                    className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-sm font-bold rounded-lg transition-colors"
                  >
                    <Search size={14} />
                    筛选
                  </button>
                  {phoneFilter && (
                    <button
                      onClick={() => {
                        setPhoneFilter('');
                        loadApiLogs();
                      }}
                      className="px-3 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold rounded-lg transition-colors"
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>
            </div>
            <table className="w-full text-left">
              <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                <tr>
                  <th className="px-6 py-4">时间</th>
                  <th className="px-6 py-4">账号</th>
                  <th className="px-6 py-4">手机号</th>
                  <th className="px-6 py-4">类型</th>
                  <th className="px-6 py-4">结果URL</th>
                  <th className="px-6 py-4">消耗点数</th>
                  <th className="px-6 py-4">剩余点数</th>
                  <th className="px-6 py-4">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {apiLogs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-800/30 transition-colors">
                    <td className="px-6 py-4 text-xs text-gray-500">{new Date(log.created_at).toLocaleString('zh-CN')}</td>
                    <td className="px-6 py-4 text-xs text-gray-300">{log.email || '-'}</td>
                    <td className="px-6 py-4 text-xs text-gray-300">{log.phone || '-'}</td>
                    <td className="px-6 py-4">
                      {log.type === 'image' ? (
                        <span className="flex items-center gap-1.5 text-xs text-blue-400">
                          <Image size={14} /> 图片
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-xs text-purple-400">
                          <Video size={14} /> 视频
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {log.result_url ? (
                        <a href={log.result_url} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-400 hover:underline truncate block max-w-[200px]">
                          {log.result_url}
                        </a>
                      ) : (
                        <span className="text-xs text-gray-600">-</span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-white font-mono font-bold">{log.points_consumed}</td>
                    <td className="px-6 py-4 text-sm font-mono font-bold tabular-nums" style={{ color: (log.balance || 0) >= 0 ? '#10b981' : '#ef4444' }}>
                      {log.balance || 0}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded ${
                        log.status === 'success' ? 'bg-green-500/10 text-green-500' :
                        log.status === 'failed' ? 'bg-red-500/10 text-red-500' :
                        'bg-yellow-500/10 text-yellow-500'
                      }`}>{log.status === 'success' ? '成功' : log.status === 'failed' ? '失败' : log.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 消息管理 */}
        {activeTab === 'messages' && (
          <div className="space-y-6">
            {/* 发送消息 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-4 flex items-center gap-2">
                <Mail size={20} className="text-blue-500" />
                发送消息
              </h3>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">消息类型</label>
                    <select
                      value={msgType}
                      onChange={(e) => setMsgType(e.target.value as any)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="announcement">公告</option>
                      <option value="notification">通知</option>
                      <option value="system">系统消息</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-gray-500 mb-1 block">
                      目标用户 <span className="text-gray-600">(留空=全体用户)</span>
                    </label>
                    <input
                      type="number"
                      value={msgTargetUserId}
                      onChange={(e) => setMsgTargetUserId(e.target.value)}
                      className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="用户ID"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">消息标题</label>
                  <input
                    type="text"
                    value={msgTitle}
                    onChange={(e) => setMsgTitle(e.target.value)}
                    maxLength={255}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    placeholder="输入消息标题"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-500 mb-1 block">消息内容</label>
                  <textarea
                    value={msgContent}
                    onChange={(e) => setMsgContent(e.target.value)}
                    rows={6}
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none"
                    placeholder="输入消息内容"
                  />
                </div>
                <button
                  onClick={handleSendMessage}
                  disabled={sending || !msgTitle.trim() || !msgContent.trim()}
                  className="flex items-center gap-2 px-6 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-800 disabled:text-gray-500 text-white text-sm font-bold rounded-lg transition-colors"
                >
                  <Mail size={16} />
                  {sending ? '发送中...' : '发送消息'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPanel;
