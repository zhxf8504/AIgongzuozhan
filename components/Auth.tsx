
import React, { useState } from 'react';
import { User } from '../types';
import { PlaySquare, Mail, Phone, Lock, ArrowRight, AlertCircle } from 'lucide-react';
import { login, register, sendVerifyCode } from '../services/authService';

interface AuthProps {
  onLogin: (user: User) => void;
}

const Auth: React.FC<AuthProps> = ({ onLogin }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [password, setPassword] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [sendCodeLoading, setSendCodeLoading] = useState(false);
  const [sendCodeCountdown, setSendCodeCountdown] = useState(0);

  // 全局倒计时效果
  React.useEffect(() => {
    if (retryCountdown > 0) {
      const timer = setTimeout(() => {
        setRetryCountdown(retryCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [retryCountdown]);

  // 发送验证码倒计时
  React.useEffect(() => {
    if (sendCodeCountdown > 0) {
      const timer = setTimeout(() => {
        setSendCodeCountdown(sendCodeCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [sendCodeCountdown]);

  // 发送验证码
  const handleSendVerifyCode = async () => {
    if (!phone) {
      setError('请先输入手机号');
      return;
    }
    if (sendCodeCountdown > 0) return;

    setSendCodeLoading(true);
    setError('');

    try {
      await sendVerifyCode(phone);
      setSendCodeCountdown(60);
    } catch (err: any) {
      setError(err.message || '发送验证码失败，请重试');
    } finally {
      setSendCodeLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      if (mode === 'login') {
        // 登录
        const response = await login({ email, password });

        // 转换为前端的 User 类型
        const user: User = {
          id: response.user.id.toString(),
          email: response.user.email,
          phone: response.user.phone,
          points: response.user.points,
          role: response.user.role,
          premiumFeatures: response.user.premiumFeatures,
        };

        onLogin(user);
      } else {
        // 注册
        if (!verifyCode) {
          setError('请输入验证码');
          setLoading(false);
          return;
        }

        const response = await register({
          email,
          phone,
          password,
          verifyCode,
          invitationCode: invitationCode || undefined
        });

        // 转换为前端的 User 类型
        const user: User = {
          id: response.user.id.toString(),
          email: response.user.email,
          phone: response.user.phone,
          points: response.user.points,
          role: response.user.role,
          premiumFeatures: response.user.premiumFeatures,
        };

        onLogin(user);
      }
    } catch (err: any) {
      const errorMessage = err.message || '操作失败，请重试';

      // 特殊处理429错误
      if (errorMessage.includes('请求频率过高') || errorMessage.includes('请等待')) {
        setError('🚫 请求过于频繁，请稍后再试');
        setRetryCountdown(30); // 30秒倒计时
      } else {
        setError(errorMessage);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#1a1a1a] rounded-3xl border border-gray-800 p-8 shadow-2xl">
        <div className="flex flex-col items-center mb-10">
          <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center shadow-2xl shadow-blue-600/20 mb-6">
            <PlaySquare className="text-white w-10 h-10" />
          </div>
          <h2 className="text-3xl font-bold text-white mb-2">
            {mode === 'login' ? '欢迎回来' : '开启创作之旅'}
          </h2>
          <p className="text-gray-500 text-center text-sm">
            {mode === 'login' ? '微影物语AI短剧工作站 - 智领短剧生产力' : '加入微影物语，轻松实现短剧人物场景一致性'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="bg-red-500/10 border border-red-500/20 rounded-xl p-3 flex items-start gap-2">
              <AlertCircle className="text-red-400 w-5 h-5 mt-0.5 flex-shrink-0" />
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          <div className="relative">
            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
            <input
              type="email"
              placeholder="电子邮箱"
              required
              className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          {mode === 'register' && (
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
                <input
                  type="tel"
                  placeholder="手机号码"
                  required
                  className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={handleSendVerifyCode}
                disabled={sendCodeLoading || sendCodeCountdown > 0 || !phone}
                className="px-4 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white text-sm font-bold rounded-xl whitespace-nowrap transition-all active:scale-95"
              >
                {sendCodeLoading ? '发送中...' : sendCodeCountdown > 0 ? `${sendCodeCountdown}s` : '获取验证码'}
              </button>
            </div>
          )}

          {mode === 'register' && (
            <div className="relative">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5 flex items-center justify-center text-xs font-bold">🔑</div>
              <input
                type="text"
                placeholder="短信验证码"
                required
                maxLength={6}
                className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
              />
            </div>
          )}

          {mode === 'register' && (
            <div className="relative">
              <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5 flex items-center justify-center text-xs font-bold">🎟️</div>
              <input
                type="text"
                placeholder="邀请码（可选）"
                className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                value={invitationCode}
                onChange={(e) => setInvitationCode(e.target.value)}
              />
              <p className="text-xs text-gray-500 mt-1 ml-4">使用邀请码可额外获得奖励点数</p>
            </div>
          )}

          <div className="relative">
            <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
            <input
              type="password"
              placeholder="密码"
              required
              className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={loading || retryCountdown > 0}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:cursor-not-allowed text-white font-bold py-4 rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-600/20 transition-all active:scale-95 group"
          >
            {loading ? (
              <>
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                {mode === 'login' ? '登录中...' : '注册中...'}
              </>
            ) : retryCountdown > 0 ? (
              <>
                ⏱️ 请等待 {retryCountdown} 秒后重试
              </>
            ) : (
              <>
                {mode === 'login' ? '立即登录' : '提交注册'}
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </>
            )}
          </button>
        </form>

        <div className="mt-8 text-center">
          <button
            onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
            className="text-gray-500 hover:text-blue-400 text-sm font-medium transition-colors"
          >
            {mode === 'login' ? '没有账号? 去注册' : '已有账号? 去登录'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default Auth;
