
import React, { useState } from 'react';
import { User } from '../types';
import { PlaySquare, Mail, Phone, Lock, ArrowRight, AlertCircle, ShieldCheck, Ticket } from 'lucide-react';
import { login, register, sendVerifyCode } from '../services/authService';

interface AuthProps {
  onLogin: (user: User) => void;
}

const Auth: React.FC<AuthProps> = ({ onLogin }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [codeCountdown, setCodeCountdown] = useState(0);
  const [error, setError] = useState('');
  const [retryCountdown, setRetryCountdown] = useState(0);

  // 注册失败重试倒计时
  React.useEffect(() => {
    if (retryCountdown > 0) {
      const timer = setTimeout(() => {
        setRetryCountdown(retryCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [retryCountdown]);

  // 获取验证码 60 秒倒计时
  React.useEffect(() => {
    if (codeCountdown > 0) {
      const timer = setTimeout(() => {
        setCodeCountdown(codeCountdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [codeCountdown]);

  // 发送短信验证码
  const handleSendCode = async () => {
    setError('');
    if (!/^1\d{10}$/.test(phone)) {
      setError('请输入正确的 11 位手机号');
      return;
    }
    setSendingCode(true);
    try {
      await sendVerifyCode(phone);
      setCodeCountdown(60);
    } catch (err: any) {
      const msg = err.message || '验证码发送失败，请重试';
      if (msg.includes('请求频率过高')) {
        setError('🚫 请求过于频繁，请稍后再试');
      } else {
        setError(msg);
      }
    } finally {
      setSendingCode(false);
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
        };

        onLogin(user);
      } else {
        // 注册
        const response = await register({
          email,
          phone,
          password,
          verifyCode,
          invitationCode: invitationCode.trim() || undefined,
        });

        // 转换为前端的 User 类型
        const user: User = {
          id: response.user.id.toString(),
          email: response.user.email,
          phone: response.user.phone,
          points: response.user.points,
          role: response.user.role,
        };

        onLogin(user);
      }
    } catch (err: any) {
      const errorMessage = err.message || '操作失败，请重试';

      // 特殊处理429错误
      if (errorMessage.includes('请求频率过高')) {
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
            {mode === 'login' ? '炫彩智星AI短剧工作站 - 智领短剧生产力' : '加入炫彩智星，轻松实现短剧人物场景一致性'}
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
            <div className="relative">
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

          {mode === 'register' && (
            <>
              <div className="relative flex gap-2">
                <div className="relative flex-1">
                  <ShieldCheck className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="短信验证码"
                    required
                    className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendCode}
                  disabled={sendingCode || codeCountdown > 0}
                  className="shrink-0 px-4 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-800 disabled:text-gray-600 disabled:cursor-not-allowed text-blue-400 text-sm font-medium rounded-xl border border-gray-700 transition-all whitespace-nowrap"
                >
                  {sendingCode ? '发送中...' : codeCountdown > 0 ? `${codeCountdown}s` : '获取验证码'}
                </button>
              </div>

              <div className="relative">
                <Ticket className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 w-5 h-5" />
                <input
                  type="text"
                  placeholder="邀请码（选填）"
                  className="w-full bg-gray-900 border border-gray-800 rounded-xl py-3 pl-12 pr-4 text-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition-all"
                  value={invitationCode}
                  onChange={(e) => setInvitationCode(e.target.value)}
                />
              </div>
            </>
          )}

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
