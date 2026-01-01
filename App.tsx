
import React, { useState, useEffect } from 'react';
import { User, NodeType, NodeData, Connection } from './types';
import Workspace from './components/Workspace';
import Auth from './components/Auth';
import AdminPanel from './components/AdminPanel';
import RechargeModal from './components/RechargeModal';
import ProfileCenter from './components/ProfileCenter';
import {
  Plus,
  Layout,
  Settings,
  User as UserIcon,
  LogOut,
  ChevronRight,
  Database,
  PlaySquare,
  X
} from 'lucide-react';
import { getCurrentUser, logout as authLogout } from './services/authService';
import { getBalance } from './services/pointsService';
import { getToken, getStoredUser } from './services/backendApi';

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'workspace' | 'admin'>('workspace');
  const [points, setPoints] = useState(10000);
  const [loading, setLoading] = useState(true);
  const [showAPISettings, setShowAPISettings] = useState(false);
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [showProfileCenter, setShowProfileCenter] = useState(false);

  // 初始化认证检查
  useEffect(() => {
    const initAuth = async () => {
      const token = getToken();
      const storedUser = getStoredUser();

      if (token && storedUser) {
        try {
          // 验证 token 并获取最新用户信息
          const userInfo = await getCurrentUser();

          // 转换为前端 User 类型
          const u: User = {
            id: userInfo.id.toString(),
            email: userInfo.email,
            phone: userInfo.phone,
            points: userInfo.points,
            role: userInfo.role,
          };

          setUser(u);
          setPoints(userInfo.points);
        } catch (error) {
          // Token 失效或网络错误，清除本地存储
          console.error('Authentication failed:', error);
          authLogout();
        }
      }

      setLoading(false);
    };

    initAuth();
  }, []);

  // 定期刷新点数余额
  useEffect(() => {
    if (!user) return;

    const fetchBalance = async () => {
      try {
        const balance = await getBalance();
        setPoints(balance.balance);
      } catch (error) {
        console.error('Failed to fetch balance:', error);
      }
    };

    // 立即获取一次
    fetchBalance();

    // 每30秒刷新一次点数
    const interval = setInterval(fetchBalance, 30000);

    return () => clearInterval(interval);
  }, [user]);

  const handleLogin = (u: User) => {
    setUser(u);
    setPoints(u.points);
  };

  const handleLogout = () => {
    authLogout();
    setUser(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 border-4 border-blue-600/30 border-t-blue-600 rounded-full animate-spin"></div>
          <p className="text-gray-400">加载中...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Auth onLogin={handleLogin} />;
  }

  return (
    <div className="flex flex-col h-screen bg-[#0f0f0f] text-gray-200 overflow-hidden">
      {/* Top Header */}
      <header className="h-16 bg-[#1a1a1a] border-b border-gray-800 flex items-center justify-between px-6 z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-900/20">
            <PlaySquare className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-300">
              炫彩智星AI短剧工作站
            </h1>
            <p className="text-[10px] text-gray-500 uppercase tracking-widest font-semibold">Pro Content Workflow</p>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 bg-gray-900/50 px-4 py-2 rounded-full border border-gray-800">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400 font-medium">剩余点数:</span>
              <span className="text-blue-400 font-bold tabular-nums">{points}</span>
            </div>
            <div className="w-px h-4 bg-gray-700" />
            <button
              onClick={() => setShowRechargeModal(true)}
              className="text-xs text-blue-400 hover:text-blue-300 font-semibold transition-colors"
            >
              充值
            </button>
            <div className="w-px h-4 bg-gray-700" />
            <button
              onClick={() => setShowProfileCenter(true)}
              className="text-xs text-gray-400 hover:text-white font-semibold transition-colors flex items-center gap-1"
            >
              <UserIcon size={12} />
              个人中心
            </button>
          </div>

          <div className="flex items-center gap-2">
            {user.role === 'admin' && (
              <button
                onClick={() => setView(view === 'workspace' ? 'admin' : 'workspace')}
                className={`p-2 rounded-lg transition-all ${view === 'admin' ? 'bg-blue-600 text-white' : 'hover:bg-gray-800 text-gray-400'}`}
                title="后台管理"
              >
                <Settings size={20} />
              </button>
            )}
            <button
              onClick={() => setShowAPISettings(true)}
              className="p-2 rounded-lg hover:bg-gray-800 text-gray-400 hover:text-blue-400 transition-all"
              title="API配置"
            >
              <Database size={20} />
            </button>
            <div className="group relative">
              <button className="flex items-center gap-3 p-1 pl-3 bg-gray-800/50 hover:bg-gray-800 rounded-full border border-gray-700 transition-all">
                <span className="text-sm font-medium">{user.email.split('@')[0]}</span>
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-500 flex items-center justify-center text-xs font-bold shadow-lg">
                  {user.email[0].toUpperCase()}
                </div>
              </button>
              <div className="absolute right-0 top-full mt-2 w-48 bg-[#1a1a1a] border border-gray-800 rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all p-2 z-[60]">
                <button 
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-3 py-2 text-sm text-red-400 hover:bg-red-900/20 rounded-lg transition-colors"
                >
                  <LogOut size={16} /> 退出登录
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 relative overflow-hidden">
        {view === 'workspace' ? (
          <Workspace initialPoints={points} onUpdatePoints={setPoints} />
        ) : (
          <AdminPanel />
        )}
      </main>

      {/* API配置设置窗口 */}
      {showAPISettings && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center"
          onClick={() => setShowAPISettings(false)}
        >
          <div
            className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl p-6 w-[800px] max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-600/20 rounded-lg flex items-center justify-center">
                  <Database size={20} className="text-blue-500" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white uppercase tracking-wider">API配置</h3>
                  <p className="text-xs text-gray-500">管理AI引擎API密钥和配置</p>
                </div>
              </div>
              <button
                onClick={() => setShowAPISettings(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-6">
              {/* KegeAI配置 */}
              <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                  <h4 className="text-sm font-bold text-blue-400 uppercase tracking-wider">KegeAI</h4>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">Base URL</label>
                  <input
                    type="text"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    defaultValue="https://api.kegeai.top"
                    placeholder="https://api.kegeai.top"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">API Key</label>
                  <input
                    type="password"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono"
                    defaultValue="sk-RnYoDZpPopwxt4WQZparR2X8IcAcyAgxIxcMo0m9Xss6R7nR"
                    placeholder="sk-xxx..."
                  />
                </div>
              </div>

              {/* Volcano配置 */}
              <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-orange-500"></div>
                  <h4 className="text-sm font-bold text-orange-400 uppercase tracking-wider">Volcano (火山引擎)</h4>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">Base URL</label>
                  <input
                    type="text"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500"
                    defaultValue="https://ark.cn-beijing.volces.com/api/v3"
                    placeholder="https://ark.cn-beijing.volces.com/api/v3"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">API Key</label>
                  <input
                    type="password"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 font-mono"
                    defaultValue="50201278-fa96-48bf-91ef-b6b01a541ccc"
                    placeholder="xxx-xxx-xxx..."
                  />
                </div>
              </div>

              {/* MiniMax配置 */}
              <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-green-500"></div>
                  <h4 className="text-sm font-bold text-green-400 uppercase tracking-wider">MiniMax (海螺AI)</h4>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">Base URL</label>
                  <input
                    type="text"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-green-500"
                    defaultValue="https://api.minimaxi.com/v1"
                    placeholder="https://api.minimaxi.com/v1"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">API Key (JWT Token)</label>
                  <textarea
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-green-500 font-mono resize-none h-24"
                    defaultValue="eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..."
                    placeholder="eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..."
                  />
                </div>
              </div>

              {/* Pollo配置 */}
              <div className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 rounded-full bg-purple-500"></div>
                  <h4 className="text-sm font-bold text-purple-400 uppercase tracking-wider">Pollo</h4>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">Base URL</label>
                  <input
                    type="text"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    defaultValue="https://pollo.ai/api/platform"
                    placeholder="https://pollo.ai/api/platform"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-gray-400 font-bold">API Key</label>
                  <input
                    type="password"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                    defaultValue="pollo_zPUcCUldWQEnr2uDmFDSqwtbpn0Z4peczSzXbWbrnqI8"
                    placeholder="pollo_xxx..."
                  />
                </div>
              </div>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setShowAPISettings(false)}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
              >
                保存配置
              </button>
              <button
                onClick={() => setShowAPISettings(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>

            <div className="mt-4 bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3">
              <p className="text-xs text-yellow-400">
                <strong>注意:</strong> API配置仅在当前浏览器会话中生效，页面刷新后需重新配置。建议将配置保存到代码中的 <code className="bg-gray-900 px-1 py-0.5 rounded">services/apiConfig.ts</code> 文件。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 充值窗口 */}
      <RechargeModal
        visible={showRechargeModal}
        onClose={() => setShowRechargeModal(false)}
        onSuccess={async () => {
          // 充值成功后刷新点数余额
          try {
            const balance = await getBalance();
            setPoints(balance.balance);
          } catch (error) {
            console.error('Failed to refresh balance:', error);
          }
        }}
      />

      {/* 个人中心 */}
      {showProfileCenter && user && (
        <ProfileCenter
          user={user}
          onClose={() => setShowProfileCenter(false)}
        />
      )}
    </div>
  );
};

export default App;
