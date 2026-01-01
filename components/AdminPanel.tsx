
import React, { useState } from 'react';
import { 
  Users, 
  Coins, 
  BarChart3, 
  Activity, 
  Search, 
  MoreVertical,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck
} from 'lucide-react';

const AdminPanel: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'users' | 'points' | 'stats' | 'api'>('users');

  const stats = [
    { label: '总用户数', value: '1,284', change: '+12%', positive: true },
    { label: '今日生成图片', value: '42,891', change: '+18%', positive: true },
    { label: '今日生成视频', value: '3,102', change: '-2%', positive: false },
    { label: '预计营收', value: '¥24,800', change: '+5%', positive: true },
  ];

  const mockUsers = [
    { id: '1', email: 'director@production.com', phone: '138****0001', points: 42000, status: 'active', joined: '2023-12-01' },
    { id: '2', email: 'animator@studio.com', phone: '139****1234', points: 1500, status: 'active', joined: '2023-12-15' },
    { id: '3', email: 'writer@series.com', phone: '150****8888', points: 8900, status: 'reviewing', joined: '2024-01-05' },
  ];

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
        <div className="grid grid-cols-4 gap-6 mb-10">
          {stats.map(s => (
            <div key={s.label} className="bg-[#1a1a1a] p-6 rounded-2xl border border-gray-800 shadow-xl">
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs text-gray-500 font-bold uppercase tracking-wider">{s.label}</span>
                <div className={`flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${s.positive ? 'text-green-400 bg-green-400/10' : 'text-red-400 bg-red-400/10'}`}>
                  {s.positive ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />}
                  {s.change}
                </div>
              </div>
              <p className="text-3xl font-bold text-white tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>

        {activeTab === 'users' && (
          <div className="bg-[#1a1a1a] rounded-2xl border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-6 border-b border-gray-800 flex items-center justify-between">
              <h3 className="font-bold text-lg">用户列表</h3>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 w-4 h-4" />
                <input 
                  type="text" 
                  placeholder="搜索邮箱或手机号..."
                  className="bg-gray-900 border border-gray-800 rounded-lg pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 w-64"
                />
              </div>
            </div>
            
            <table className="w-full text-left">
              <thead className="bg-gray-900/50 text-[10px] text-gray-500 uppercase font-bold tracking-widest">
                <tr>
                  <th className="px-6 py-4">用户 ID</th>
                  <th className="px-6 py-4">账号信息</th>
                  <th className="px-6 py-4">当前点数</th>
                  <th className="px-6 py-4">状态</th>
                  <th className="px-6 py-4">加入日期</th>
                  <th className="px-6 py-4">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {mockUsers.map(u => (
                  <tr key={u.id} className="hover:bg-gray-800/30 transition-colors">
                    <td className="px-6 py-4 text-xs font-mono text-gray-500">{u.id}</td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-gray-200">{u.email}</span>
                        <span className="text-xs text-gray-500">{u.phone}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-blue-400 tabular-nums">{u.points.toLocaleString()}</td>
                    <td className="px-6 py-4">
                      <span className={`text-[10px] font-bold px-2 py-1 rounded-full uppercase ${
                        u.status === 'active' ? 'bg-green-500/10 text-green-500' : 'bg-yellow-500/10 text-yellow-500'
                      }`}>
                        {u.status === 'active' ? '正常' : '审核中'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs text-gray-500">{u.joined}</td>
                    <td className="px-6 py-4">
                      <button className="p-1 hover:bg-gray-700 rounded text-gray-400">
                        <MoreVertical size={16} />
                      </button>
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
