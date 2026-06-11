import React, { useState, useEffect } from 'react';
import { User, CreditCard, History, X, Lock } from 'lucide-react';
import { getRechargeHistory } from '../services/rechargeService';
import { getConsumptionHistory, changePassword } from '../services/userService';

interface ProfileCenterProps {
  user: {
    id: string;
    email: string;
    phone: string;
    points: number;
    role: string;
  };
  onClose: () => void;
}

type MenuItem = 'profile' | 'recharge' | 'consumption';

interface RechargeRecord {
  orderId: string;
  time: string;
  amount: number;
  points: number;
  status: '待支付' | '已支付' | '已取消' | '支付失败';
}

interface ConsumptionRecord {
  time: string;
  type: '生成图片' | '生成视频' | string;
  pointsConsumed: number;
  remainingPoints: number;
}

const ProfileCenter: React.FC<ProfileCenterProps> = ({ user, onClose }) => {
  const [activeMenu, setActiveMenu] = useState<MenuItem>('profile');
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rechargeRecords, setRechargeRecords] = useState<RechargeRecord[]>([]);
  const [consumptionRecords, setConsumptionRecords] = useState<ConsumptionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [rechargePage, setRechargePage] = useState(1);
  const [consumptionPage, setConsumptionPage] = useState(1);
  const recordsPerPage = 20;

  // 加载充值记录
  useEffect(() => {
    if (activeMenu === 'recharge') {
      loadRechargeHistory();
    }
  }, [activeMenu, rechargePage]);

  // 加载消耗记录
  useEffect(() => {
    if (activeMenu === 'consumption') {
      loadConsumptionHistory();
    }
  }, [activeMenu, consumptionPage]);

  const loadRechargeHistory = async () => {
    try {
      setLoading(true);
      const offset = (rechargePage - 1) * recordsPerPage;
      const data = await getRechargeHistory(recordsPerPage, offset);
      setRechargeRecords(data.records);
    } catch (error) {
      console.error('Failed to load recharge history:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadConsumptionHistory = async () => {
    try {
      setLoading(true);
      const offset = (consumptionPage - 1) * recordsPerPage;
      const data = await getConsumptionHistory(recordsPerPage, offset);
      setConsumptionRecords(data.records);
    } catch (error) {
      console.error('Failed to load consumption history:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: RechargeRecord['status']) => {
    switch (status) {
      case '待支付':
        return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/30';
      case '已支付':
        return 'bg-green-500/20 text-green-400 border-green-500/30';
      case '已取消':
        return 'bg-gray-500/20 text-gray-400 border-gray-500/30';
      case '支付失败':
        return 'bg-red-500/20 text-red-400 border-red-500/30';
    }
  };

  const handleChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      alert('新密码两次输入不一致');
      return;
    }

    if (newPassword.length < 6) {
      alert('新密码长度至少为6位');
      return;
    }

    try {
      setLoading(true);
      await changePassword({
        oldPassword,
        newPassword,
      });

      alert('密码修改成功');
      setShowChangePassword(false);
      setOldPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      console.error('修改密码失败:', error);
      alert(error.message || '修改密码失败,请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-[#0a0a0a] z-50 flex">
      {/* 左侧菜单 */}
      <div className="w-[200px] bg-[#1a1a1a] border-r border-gray-800 flex flex-col">
        <div className="p-6 border-b border-gray-800">
          <h2 className="text-lg font-black text-white uppercase tracking-wider">个人中心</h2>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          <button
            onClick={() => setActiveMenu('profile')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
              activeMenu === 'profile'
                ? 'bg-[#2a2a2a] text-white border-l-4 border-blue-500'
                : 'text-gray-400 hover:bg-gray-800 hover:text-white'
            }`}
          >
            <User size={18} />
            <span className="text-sm font-bold">个人信息</span>
          </button>

          <button
            onClick={() => setActiveMenu('recharge')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
              activeMenu === 'recharge'
                ? 'bg-[#2a2a2a] text-white border-l-4 border-blue-500'
                : 'text-gray-400 hover:bg-gray-800 hover:text-white'
            }`}
          >
            <CreditCard size={18} />
            <span className="text-sm font-bold">充值记录</span>
          </button>

          <button
            onClick={() => setActiveMenu('consumption')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${
              activeMenu === 'consumption'
                ? 'bg-[#2a2a2a] text-white border-l-4 border-blue-500'
                : 'text-gray-400 hover:bg-gray-800 hover:text-white'
            }`}
          >
            <History size={18} />
            <span className="text-sm font-bold">点数消耗记录</span>
          </button>
        </nav>

        <div className="p-3 border-t border-gray-800">
          <button
            onClick={onClose}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gray-800 hover:bg-gray-700 text-gray-300 hover:text-white rounded-lg transition-all"
          >
            <X size={18} />
            <span className="text-sm font-bold">返回工作台</span>
          </button>
        </div>
      </div>

      {/* 右侧内容区 */}
      <div className="flex-1 overflow-y-auto p-8">
        {/* 个人信息 */}
        {activeMenu === 'profile' && (
          <div className="max-w-3xl">
            <h3 className="text-2xl font-black text-white mb-6">个人信息</h3>

            <div className="bg-[#1a1a1a] border border-gray-800 rounded-2xl p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">邮箱</label>
                <div className="text-sm text-gray-500">{user.email}</div>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">手机号</label>
                <div className="text-sm text-gray-500">{user.phone || '未绑定'}</div>
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">注册时间</label>
                <div className="text-sm text-gray-500">2025-12-01 10:00:00</div>
              </div>

              <div className="border-t border-gray-800 pt-4 mt-4">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">当前点数余额</label>
                <div className="text-4xl font-black text-blue-400 mt-2">{user.points}</div>
              </div>

              <div className="border-t border-gray-800 pt-4 mt-4">
                <button
                  onClick={() => setShowChangePassword(true)}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg transition-all font-bold"
                >
                  <Lock size={16} />
                  修改密码
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 充值记录 */}
        {activeMenu === 'recharge' && (
          <div className="max-w-6xl">
            <h3 className="text-2xl font-black text-white mb-6">充值记录</h3>

            {rechargeRecords.length === 0 ? (
              <div className="bg-[#1a1a1a] border border-gray-800 rounded-2xl p-12 text-center">
                <CreditCard size={48} className="mx-auto text-gray-700 mb-4" strokeWidth={1} />
                <p className="text-gray-500">暂无充值记录</p>
              </div>
            ) : (
              <>
                <div className="bg-[#1a1a1a] border border-gray-800 rounded-2xl overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-900/50 border-b border-gray-800">
                      <tr>
                        <th className="text-left px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          订单号
                        </th>
                        <th className="text-left px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          充值时间
                        </th>
                        <th className="text-right px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          充值金额
                        </th>
                        <th className="text-right px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          获得点数
                        </th>
                        <th className="text-center px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          订单状态
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rechargeRecords.map((record, index) => (
                        <tr
                          key={index}
                          className="border-b border-gray-800 last:border-b-0 hover:bg-gray-900/30 transition-colors"
                        >
                          <td className="px-6 py-4 text-sm text-gray-300 font-mono">{record.orderId}</td>
                          <td className="px-6 py-4 text-sm text-gray-400">{record.time}</td>
                          <td className="px-6 py-4 text-sm text-orange-400 text-right font-bold">
                            ¥{record.amount}
                          </td>
                          <td className="px-6 py-4 text-sm text-blue-400 text-right font-bold">
                            +{record.points}
                          </td>
                          <td className="px-6 py-4 text-center">
                            <span
                              className={`inline-block px-3 py-1 rounded-full text-xs font-bold border ${getStatusColor(
                                record.status
                              )}`}
                            >
                              {record.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 分页器 */}
                <div className="mt-6 flex items-center justify-between">
                  <div className="text-sm text-gray-500">
                    共 {rechargeRecords.length} 条记录，第 {rechargePage} 页
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={rechargePage === 1}
                      onClick={() => setRechargePage(p => p - 1)}
                      className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-900 disabled:text-gray-600 text-gray-300 rounded-lg transition-all text-sm font-bold"
                    >
                      上一页
                    </button>
                    <button
                      disabled={rechargeRecords.length < recordsPerPage}
                      onClick={() => setRechargePage(p => p + 1)}
                      className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-900 disabled:text-gray-600 text-gray-300 rounded-lg transition-all text-sm font-bold"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 点数消耗记录 */}
        {activeMenu === 'consumption' && (
          <div className="max-w-6xl">
            <h3 className="text-2xl font-black text-white mb-6">点数消耗记录</h3>

            {consumptionRecords.length === 0 ? (
              <div className="bg-[#1a1a1a] border border-gray-800 rounded-2xl p-12 text-center">
                <History size={48} className="mx-auto text-gray-700 mb-4" strokeWidth={1} />
                <p className="text-gray-500">暂无消费记录</p>
              </div>
            ) : (
              <>
                <div className="bg-[#1a1a1a] border border-gray-800 rounded-2xl overflow-hidden">
                  <table className="w-full">
                    <thead className="bg-gray-900/50 border-b border-gray-800">
                      <tr>
                        <th className="text-left px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          消费时间
                        </th>
                        <th className="text-left px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          消费类型
                        </th>
                        <th className="text-right px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          消耗点数
                        </th>
                        <th className="text-right px-6 py-4 text-xs font-bold text-gray-400 uppercase tracking-wider">
                          剩余点数
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {consumptionRecords.map((record, index) => (
                        <tr
                          key={index}
                          className="border-b border-gray-800 last:border-b-0 hover:bg-gray-900/30 transition-colors"
                        >
                          <td className="px-6 py-4 text-sm text-gray-400">{record.time}</td>
                          <td className="px-6 py-4">
                            <span className="inline-flex items-center gap-2 text-sm text-gray-300">
                              {record.type === '生成图片' ? '🖼️' :
                               record.type === '生成视频' ? '🎬' :
                               record.type === '导演分析' ? '🎬' :
                               record.type === '服化道设计' ? '👗' :
                               record.type === '分镜编写' ? '📋' :
                               record.type === '图片编辑' ? '✂️' :
                               record.type === '图片超分' ? '🔍' :
                               record.type === '局部重绘' ? '🖌️' :
                               record.type === '上传下载' ? '📤' : '💫'}
                              {record.type}
                            </span>
                          </td>
                          <td className="px-6 py-4 text-sm text-red-400 text-right font-bold">
                            -{record.pointsConsumed}
                          </td>
                          <td className="px-6 py-4 text-sm text-blue-400 text-right font-bold">
                            {record.remainingPoints}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 分页器 */}
                <div className="mt-6 flex items-center justify-between">
                  <div className="text-sm text-gray-500">
                    共 {consumptionRecords.length} 条记录，第 {consumptionPage} 页
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={consumptionPage === 1}
                      onClick={() => setConsumptionPage(p => p - 1)}
                      className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-900 disabled:text-gray-600 text-gray-300 rounded-lg transition-all text-sm font-bold"
                    >
                      上一页
                    </button>
                    <button
                      disabled={consumptionRecords.length < recordsPerPage}
                      onClick={() => setConsumptionPage(p => p + 1)}
                      className="px-4 py-2 bg-gray-800 hover:bg-gray-700 disabled:bg-gray-900 disabled:text-gray-600 text-gray-300 rounded-lg transition-all text-sm font-bold"
                    >
                      下一页
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* 修改密码弹窗 */}
      {showChangePassword && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center"
          onClick={() => setShowChangePassword(false)}
        >
          <div
            className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl w-[500px] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-black text-white uppercase tracking-wider">修改密码</h3>
              <button
                onClick={() => setShowChangePassword(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">旧密码</label>
                <input
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="请输入旧密码"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">新密码</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="请输入新密码"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs text-gray-400 font-bold uppercase tracking-wider">确认新密码</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="请再次输入新密码"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={handleChangePassword}
                  disabled={!oldPassword || !newPassword || !confirmPassword}
                  className={`flex-1 py-3 rounded-lg font-bold text-white transition-all ${
                    oldPassword && newPassword && confirmPassword
                      ? 'bg-blue-600 hover:bg-blue-700'
                      : 'bg-gray-800 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  确认修改
                </button>
                <button
                  onClick={() => setShowChangePassword(false)}
                  className="flex-1 py-3 rounded-lg font-bold bg-gray-800 hover:bg-gray-700 text-gray-300 transition-all"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProfileCenter;
