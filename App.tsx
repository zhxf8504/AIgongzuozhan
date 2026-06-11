
import React, { useState, useEffect, Suspense } from 'react';
import { User, NodeType, NodeData, Connection } from './types';
import RechargeModal from './components/RechargeModal';

const Workspace = React.lazy(() => import('./components/Workspace'));
const Auth = React.lazy(() => import('./components/Auth'));
const AdminPanel = React.lazy(() => import('./components/AdminPanel'));
const ProfileCenter = React.lazy(() => import('./components/ProfileCenter'));
import StoryboardChatWindowV2 from './components/StoryboardChatWindowV2';
import { TaskManagementDrawer } from './components/TaskManagementDrawer';
import ErrorBoundary from './components/ErrorBoundary';
import {
  Plus,
  Layout,
  Settings,
  User as UserIcon,
  LogOut,
  ChevronRight,
  PlaySquare,
  X,
  List,
  Bell
} from 'lucide-react';
import { getCurrentUser, logout as authLogout } from './services/authService';
import { getBalance } from './services/pointsService';
import { getToken, getStoredUser } from './services/backendApi';
import { getUnreadCount } from './services/messageService';
import MessagesPage from './components/MessagesPage';

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<'workspace' | 'admin'>('workspace');
  const [points, setPoints] = useState(10000);
  const [loading, setLoading] = useState(true);
  const [showRechargeModal, setShowRechargeModal] = useState(false);
  const [showProfileCenter, setShowProfileCenter] = useState(false);
  const [showTaskManagement, setShowTaskManagement] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);

  // 全局错误捕获
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      console.error('[全局错误] 捕获到未处理的错误:', event.error);
      console.error('[全局错误] 错误消息:', event.message);
      console.error('[全局错误] 错误位置:', event.filename, event.lineno, event.colno);
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      console.error('[全局Promise错误] 捕获到未处理的Promise拒绝:', event.reason);
    };

    window.addEventListener('error', handleError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);

    return () => {
      window.removeEventListener('error', handleError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, []);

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
            premiumFeatures: userInfo.premiumFeatures || {},
          };

          setUser(u);
          setPoints(userInfo.points);
        } catch (error: any) {
          // 特殊处理429错误：使用本地存储的用户信息
          if (error.message && error.message.includes('请求频率过高')) {
            console.warn('[Auth] 请求频率过高，使用本地缓存的用户信息');
            const u: User = {
              id: storedUser.id.toString(),
              email: storedUser.email,
              phone: storedUser.phone,
              points: storedUser.points,
              role: storedUser.role || 'user',
            };
            setUser(u);
            setPoints(storedUser.points);
          } else {
            // 其他错误：Token 失效或网络错误，清除本地存储
            console.error('Authentication failed:', error);
            authLogout();
          }
        }
      }

      setLoading(false);
    };

    initAuth();
  }, []);

  // 定期刷新点数余额
  useEffect(() => {
    if (!user) return;

    let retryCount = 0;
    const MAX_RETRY = 3;
    const BASE_INTERVAL = 120000; // 2分钟（避免频繁请求）

    const fetchBalance = async () => {
      try {
        const balance = await getBalance();
        setPoints(balance.balance);
        retryCount = 0; // 成功后重置重试计数
      } catch (error) {
        console.error('Failed to fetch balance:', error);

        // 如果是频率限制错误，增加重试计数
        if (error instanceof Error && error.message.includes('请求频率过高')) {
          retryCount++;
          if (retryCount < MAX_RETRY) {
            console.log(`[积分余额] 将在 ${BASE_INTERVAL * Math.pow(2, retryCount) / 1000}s 后重试...`);
          }
        }
      }
    };

    // 立即获取一次
    fetchBalance();

    // 每2分钟刷新一次点数（降低请求频率）
    const interval = setInterval(fetchBalance, BASE_INTERVAL);

    return () => clearInterval(interval);
  }, [user]);

  // 定期获取未读消息数
  useEffect(() => {
    if (!user) return;

    const fetchUnreadCount = async () => {
      try {
        const count = await getUnreadCount();
        setUnreadMessageCount(count);
      } catch (error) {
        // 静默失败
      }
    };

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 60000); // 每分钟刷新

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

  // 处理点数消费（用于 StoryboardChatWindow）
  const handleConsumePoints = async (amount: number, description?: string): Promise<boolean> => {
    try {
      if (points < amount) {
        alert(`点数不足！需要 ${amount} 点，当前剩余 ${points} 点`);
        return false;
      }

      // 这里应该调用后端 API 来扣除点数
      // 暂时先本地更新
      setPoints(prev => prev - amount);

      console.log(`消费点数: ${amount} 点 - ${description || '未说明'}`);
      return true;
    } catch (error) {
      console.error('消费点数失败:', error);
      return false;
    }
  };

  const fallback = (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <div className="w-16 h-16 border-4 border-blue-600/30 border-t-blue-600 rounded-full animate-spin"></div>
        <p className="text-gray-400">加载中...</p>
      </div>
    </div>
  );

  if (loading) {
    return fallback;
  }

  if (!user) {
    return (
      <Suspense fallback={fallback}>
        <Auth onLogin={handleLogin} />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={fallback}>
      <div className="flex flex-col h-screen bg-[#0f0f0f] text-gray-200 overflow-hidden">
        {/* Top Header */}
        <header className="relative h-16 bg-[#1a1a1a] border-b border-gray-800 flex items-center justify-between px-6 z-50">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-900/20">
            <PlaySquare className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-cyan-300">
              微影物语AI短剧工作站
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

          {/* 消息按钮 */}
          <button
            onClick={() => setShowMessages(true)}
            className="relative p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
            title="消息中心"
          >
            <Bell size={18} />
            {unreadMessageCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 rounded-full text-[10px] text-white font-bold flex items-center justify-center">
                {unreadMessageCount > 9 ? '9+' : unreadMessageCount}
              </span>
            )}
          </button>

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
          <ErrorBoundary componentName="Workspace">
            <Workspace initialPoints={points} onUpdatePoints={setPoints} user={user} />
          </ErrorBoundary>
        ) : (
          <ErrorBoundary componentName="AdminPanel">
            <AdminPanel />
          </ErrorBoundary>
        )}
      </main>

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

      {/* Seedance 2.0 分镜系统 (v4.0.0) */}
      {view === 'workspace' && (
        <ErrorBoundary componentName="StoryboardChatWindowV2">
          <StoryboardChatWindowV2 onConsumePoints={handleConsumePoints} />
        </ErrorBoundary>
      )}

      {/* 任务管理抽屉面板 (v3.4.1) */}
      <TaskManagementDrawer
        isOpen={showTaskManagement}
        onClose={() => setShowTaskManagement(false)}
      />

      {/* 消息中心 */}
      {showMessages && (
        <MessagesPage
          onClose={() => setShowMessages(false)}
        />
      )}
      </div>
    </Suspense>
  );
};

export default App;
