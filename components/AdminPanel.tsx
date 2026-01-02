import React, { useState, useEffect } from 'react';
import {
  Users,
  Coins,
  BarChart3,
  Activity,
  Search,
  MoreVertical,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Plus,
  Minus,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Image,
  Video,
  Clock,
  AlertCircle,
  Trash2
} from 'lucide-react';
import { request } from '../services/backendApi';

interface User {
  id: number;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  status: 'reviewing' | 'active' | 'disabled';
  points: number;
  createdAt: string;
}

interface Stats {
  users: {
    total: number;
    active: number;
    reviewing: number;
  };
  todayGenerations: {
    images: number;
    videos: number;
  };
  revenue: {
    total: number;
    currency: string;
  };
}

interface ApiLog {
  id: number;
  user_id: number;
  endpoint: string;
  method: string;
  status_code: number;
  response_time: number;
  created_at: string;
}

const AdminPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'users' | 'points' | 'stats' | 'api'>('users');
  const [users, setUsers] = useState<User[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [apiLogs, setApiLogs] = useState<ApiLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  // 加载用户列表
  const loadUsers = async () => {
    try {
      setLoading(true);
      const response = await request<{ users: User[] }>('/api/admin/users', {
        method: 'GET',
      });
      setUsers(response.users);
    } catch (error) {
      console.error('加载用户列表失败:', error);
    } finally {
      setLoading(false);
    }
  };

  // 加载统计数据
  const loadStats = async () => {
    try {
      const response = await request<Stats>('/api/admin/stats', {
        method: 'GET',
      });
      setStats(response);
    } catch (error) {
      console.error('加载统计数据失败:', error);
    }
  };

  // 加载API日志
  const loadApiLogs = async () => {
    try {
      const response = await request<{ logs: ApiLog[] }>('/api/admin/api-logs', {
        method: 'GET',
      });
      setApiLogs(response.logs);
    } catch (error) {
      console.error('加载API日志失败:', error);
    }
  };

  // 审核用户
  const approveUser = async (userId: number, status: 'active' | 'disabled') => {
    try {
      await request(`/api/admin/users/${userId}/approve`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      await loadUsers(); // 只刷新用户列表
      alert(`用户已${status === 'active' ? '通过审核' : '拒绝'}`);
    } catch (error) {
      console.error('审核用户失败:', error);
      alert('操作失败');
    }
  };

  // 调整点数
  const adjustPoints = async (userId: number, amount: number) => {
    const description = prompt(`请输入${amount > 0 ? '充值' : '扣除'}说明：`);
    if (!description) return;

    try {
      await request(`/api/admin/users/${userId}/adjust-points`, {
        method: 'POST',
        body: JSON.stringify({ amount, description }),
      });
      await loadUsers();
      alert('点数调整成功');
    } catch (error) {
      console.error('调整点数失败:', error);
      alert('操作失败');
    }
  };

  // 删除用户
  const deleteUser = async (userId: number, userEmail: string) => {
    if (!confirm(`确定要删除用户 ${userEmail} 吗？此操作不可恢复！`)) {
      return;
    }

    try {
      await request(`/api/admin/users/${userId}`, {
        method: 'DELETE',
      });
      await loadUsers(); // 只刷新用户列表
      alert('用户已删除');
    } catch (error: any) {
      console.error('删除用户失败:', error);
      alert(error.message || '操作失败');
    }
  };

  // 初始加载
  useEffect(() => {
    loadUsers();
    loadStats();
    loadApiLogs();
  }, []);

  // 过滤用户
  const filteredUsers = users.filter(u =>
    u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
    u.phone.includes(searchQuery)
  );

  // 按点数排序的用户
  const usersByPoints = [...users].sort((a, b) => b.points - a.points);

  const statsDisplay = stats ? [
    {
      label: '总用户数',
      value: stats.users.total.toString(),
      change: `审核中: ${stats.users.reviewing}`,
      positive: true
    },
    {
      label: '今日生成图片',
      value: stats.todayGenerations.images.toLocaleString(),
      change: '张',
      positive: true
    },
    {
      label: '今日生成视频',
      value: stats.todayGenerations.videos.toLocaleString(),
      change: '个',
      positive: true
    },
    {
      label: '总营收',
      value: `¥${stats.revenue.total.toFixed(2)}`,
      change: stats.revenue.currency,
      positive: true
    },
  ] : [];

  return (
    <div className="flex h-full bg-[#0a0a0a]">
      {/* Sidebar */}
      <div className="w-64 bg-[#141414] border-r border-gray-800 p-6 flex flex-col gap-8">
        <div className="flex items-center gap-3 px-2">
          <ShieldCheck className="text-blue-500" />
          <h2 className="font-bold text-white">管理控制台</h2>
        </div>

        <nav className="flex flex-col gap-2">
          {[
            { id: 'users', label: '用户管理', icon: <Users size={18} /> },
            { id: 'points', label: '点数管理', icon: <Coins size={18} /> },
            { id: 'stats', label: '数据统计', icon: <BarChart3 size={18} /> },
            { id: 'api', label: 'API 监控', icon: <Activity size={18} /> },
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
                <div className="text-[10px] font-bold px-1.5 py-0.5 rounded text-gray-400">
                  {s.change}
                </div>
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
              <table className="w-full text-left">
                <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                  <tr>
                    <th className="px-6 py-4">用户 ID</th>
                    <th className="px-6 py-4">账号信息</th>
                    <th className="px-6 py-4">角色</th>
                    <th className="px-6 py-4">当前点数</th>
                    <th className="px-6 py-4">状态</th>
                    <th className="px-6 py-4">加入日期</th>
                    <th className="px-6 py-4">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800">
                  {filteredUsers.map(u => (
                    <tr key={u.id} className="hover:bg-gray-800/30 transition-colors">
                      <td className="px-6 py-4 text-xs font-mono text-gray-500">#{u.id}</td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-gray-200">{u.email}</span>
                          <span className="text-xs text-gray-500">{u.phone}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                          u.role === 'admin' ? 'bg-purple-500/10 text-purple-500' : 'bg-gray-500/10 text-gray-500'
                        }`}>
                          {u.role === 'admin' ? '管理员' : '用户'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm font-bold text-blue-400 tabular-nums">{u.points.toLocaleString()}</td>
                      <td className="px-6 py-4">
                        <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                          u.status === 'active' ? 'bg-green-500/10 text-green-500' :
                          u.status === 'reviewing' ? 'bg-yellow-500/10 text-yellow-500' :
                          'bg-red-500/10 text-red-500'
                        }`}>
                          {u.status === 'active' ? '正常' : u.status === 'reviewing' ? '审核中' : '已禁用'}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-xs text-gray-500">
                        {new Date(u.createdAt).toLocaleDateString('zh-CN')}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          {u.status === 'reviewing' && (
                            <>
                              <button
                                onClick={() => approveUser(u.id, 'active')}
                                className="p-1.5 hover:bg-green-500/10 rounded text-green-500 transition-colors"
                                title="通过审核"
                              >
                                <CheckCircle size={16} />
                              </button>
                              <button
                                onClick={() => approveUser(u.id, 'disabled')}
                                className="p-1.5 hover:bg-red-500/10 rounded text-red-500 transition-colors"
                                title="拒绝"
                              >
                                <XCircle size={16} />
                              </button>
                            </>
                          )}

                          {u.status === 'active' && (
                            <>
                              <button
                                onClick={() => {
                                  const amount = prompt('请输入充值点数：');
                                  if (amount) adjustPoints(u.id, parseInt(amount));
                                }}
                                className="p-1.5 hover:bg-blue-500/10 rounded text-blue-500 transition-colors"
                                title="充值点数"
                              >
                                <Plus size={16} />
                              </button>
                              <button
                                onClick={() => {
                                  const amount = prompt('请输入扣除点数：');
                                  if (amount) adjustPoints(u.id, -parseInt(amount));
                                }}
                                className="p-1.5 hover:bg-orange-500/10 rounded text-orange-500 transition-colors"
                                title="扣除点数"
                              >
                                <Minus size={16} />
                              </button>
                            </>
                          )}

                          {u.role !== 'admin' && (
                            <button
                              onClick={() => deleteUser(u.id, u.email)}
                              className="p-1.5 hover:bg-red-500/10 rounded text-red-500 transition-colors"
                              title="删除用户"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
                      }`}>
                        #{index + 1}
                      </div>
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
                        <button
                          onClick={() => {
                            const amount = prompt('请输入充值点数：');
                            if (amount) adjustPoints(user.id, parseInt(amount));
                          }}
                          className="p-2 hover:bg-blue-500/10 rounded-lg text-blue-500 transition-colors"
                        >
                          <Plus size={16} />
                        </button>
                        <button
                          onClick={() => {
                            const amount = prompt('请输入扣除点数：');
                            if (amount) adjustPoints(user.id, -parseInt(amount));
                          }}
                          className="p-2 hover:bg-orange-500/10 rounded-lg text-orange-500 transition-colors"
                        >
                          <Minus size={16} />
                        </button>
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
            {/* 用户统计 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <Users size={20} className="text-blue-500" />
                用户统计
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

            {/* 生成统计 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <Activity size={20} className="text-purple-500" />
                今日生成统计
              </h3>
              <div className="grid grid-cols-2 gap-6">
                <div className="flex items-center gap-4 p-6 bg-blue-500/5 rounded-xl border border-blue-500/20">
                  <div className="p-3 bg-blue-500/10 rounded-lg">
                    <Image size={32} className="text-blue-500" />
                  </div>
                  <div>
                    <div className="text-3xl font-bold text-white">{stats.todayGenerations.images.toLocaleString()}</div>
                    <div className="text-sm text-gray-500">图片生成</div>
                  </div>
                </div>
                <div className="flex items-center gap-4 p-6 bg-purple-500/5 rounded-xl border border-purple-500/20">
                  <div className="p-3 bg-purple-500/10 rounded-lg">
                    <Video size={32} className="text-purple-500" />
                  </div>
                  <div>
                    <div className="text-3xl font-bold text-white">{stats.todayGenerations.videos.toLocaleString()}</div>
                    <div className="text-sm text-gray-500">视频生成</div>
                  </div>
                </div>
              </div>
            </div>

            {/* 营收统计 */}
            <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 p-6 shadow-xl">
              <h3 className="font-bold text-lg text-white mb-6 flex items-center gap-2">
                <DollarSign size={20} className="text-green-500" />
                营收统计
              </h3>
              <div className="p-8 bg-gradient-to-br from-green-500/10 to-emerald-500/5 rounded-xl border border-green-500/20 text-center">
                <div className="text-5xl font-bold text-green-500 mb-2">
                  ¥{stats.revenue.total.toFixed(2)}
                </div>
                <div className="text-sm text-gray-500">累计营收（{stats.revenue.currency}）</div>
              </div>
            </div>
          </div>
        )}

        {/* API 监控 */}
        {activeTab === 'api' && (
          <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-6 border-b border-gray-800">
              <h3 className="font-bold text-lg text-white">API 调用日志</h3>
              <p className="text-sm text-gray-500 mt-1">最近 100 条 API 请求记录</p>
            </div>
            <table className="w-full text-left">
              <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                <tr>
                  <th className="px-6 py-4">时间</th>
                  <th className="px-6 py-4">用户 ID</th>
                  <th className="px-6 py-4">请求方法</th>
                  <th className="px-6 py-4">接口路径</th>
                  <th className="px-6 py-4">状态码</th>
                  <th className="px-6 py-4">响应时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {apiLogs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-800/30 transition-colors">
                    <td className="px-6 py-4 text-xs text-gray-500">
                      {new Date(log.created_at).toLocaleString('zh-CN')}
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-gray-500">#{log.user_id}</td>
                    <td className="px-6 py-4">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded uppercase ${
                        log.method === 'GET' ? 'bg-blue-500/10 text-blue-500' :
                        log.method === 'POST' ? 'bg-green-500/10 text-green-500' :
                        log.method === 'PUT' ? 'bg-yellow-500/10 text-yellow-500' :
                        'bg-red-500/10 text-red-500'
                      }`}>
                        {log.method}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-sm font-mono text-gray-300">{log.endpoint}</td>
                    <td className="px-6 py-4">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded ${
                        log.status_code < 300 ? 'bg-green-500/10 text-green-500' :
                        log.status_code < 400 ? 'bg-blue-500/10 text-blue-500' :
                        log.status_code < 500 ? 'bg-yellow-500/10 text-yellow-500' :
                        'bg-red-500/10 text-red-500'
                      }`}>
                        {log.status_code}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-2">
                        <Clock size={12} className="text-gray-500" />
                        <span className="text-xs text-gray-400 tabular-nums">{log.response_time}ms</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminPanel;
