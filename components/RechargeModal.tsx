import React, { useState } from 'react';
import { X, CreditCard, Smartphone } from 'lucide-react';
import { createRechargeOrder, pollOrderStatus } from '../services/rechargeService';

interface RechargeModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// 固定套餐配置
const PACKAGES = [
  { amount: 100, points: 20000, bonus: 0 },
  { amount: 200, points: 40000, bonus: 2000 },
  { amount: 500, points: 100000, bonus: 5000 },
  { amount: 1000, points: 200000, bonus: 10000 },
];

type PaymentMethod = 'wechat' | 'alipay' | null;

const RechargeModal: React.FC<RechargeModalProps> = ({ visible, onClose, onSuccess }) => {
  const [selectedPackage, setSelectedPackage] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(null);
  const [loading, setLoading] = useState(false);

  if (!visible) return null;

  // 计算自定义金额可获得的点数
  const getCustomPoints = (amount: number): number => {
    return Math.floor(amount * 200); // 100元=20000点，即1元=200点(0.005元/点)
  };

  // 获取当前选中的金额和点数
  const getCurrentSelection = (): { amount: number; points: number } | null => {
    if (selectedPackage !== null) {
      const pkg = PACKAGES.find(p => p.amount === selectedPackage);
      if (pkg) {
        return {
          amount: pkg.amount,
          points: pkg.points + pkg.bonus,
        };
      }
    }

    const amount = parseFloat(customAmount);
    if (!isNaN(amount) && amount >= 50 && amount <= 10000) {
      return {
        amount,
        points: getCustomPoints(amount),
      };
    }

    return null;
  };

  // 检查是否可以提交
  const canSubmit = (): boolean => {
    const selection = getCurrentSelection();
    return selection !== null && paymentMethod !== null;
  };

  // 处理充值
  const handleRecharge = async () => {
    if (!canSubmit()) return;

    const selection = getCurrentSelection();
    if (!selection) return;

    setLoading(true);

    try {
      // 调用后端API创建订单
      const order = await createRechargeOrder({
        amount: selection.amount,
        points: selection.points,
        paymentMethod: paymentMethod!,
      });

      console.log('充值订单创建成功:', order);

      // TODO: 在生产环境中,这里应该显示支付二维码或跳转支付页面
      // 目前是Mock模式,订单会在3秒后自动支付成功

      // 启动轮询机制检测支付状态
      const result = await pollOrderStatus(
        order.orderId,
        (status) => {
          console.log('订单状态更新:', status);
        },
        120, // 最多轮询120次
        3000 // 每3秒查询一次
      );

      if (result === 'paid') {
        alert('充值成功!');
        onSuccess();
        onClose();
      } else if (result === 'failed') {
        alert('支付失败,请重试');
      } else if (result === 'cancelled') {
        alert('订单已取消');
      } else if (result === 'timeout') {
        alert('支付超时,请稍后在充值记录中查看订单状态');
      }
    } catch (error: any) {
      console.error('充值失败:', error);
      alert(error.message || '充值失败,请重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl w-[600px] max-h-[80vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 */}
        <div className="flex items-center justify-between p-6 border-b border-gray-800">
          <h3 className="text-xl font-black text-white uppercase tracking-wider">充值点数</h3>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* 固定套餐区域 */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">充值套餐</h4>
            <div className="grid grid-cols-2 gap-3">
              {PACKAGES.map((pkg) => (
                <button
                  key={pkg.amount}
                  onClick={() => {
                    setSelectedPackage(pkg.amount);
                    setCustomAmount(''); // 清空自定义金额
                  }}
                  className={`relative p-4 rounded-xl border-2 transition-all ${
                    selectedPackage === pkg.amount
                      ? 'border-blue-500 bg-blue-500/10'
                      : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                  }`}
                >
                  <div className="text-center">
                    <div className="text-2xl font-black text-white mb-1">{pkg.amount}元</div>
                    <div className="text-sm text-gray-400">
                      获得 <span className="text-blue-400 font-bold">{pkg.points + pkg.bonus}</span> 点
                    </div>
                    {pkg.bonus > 0 && (
                      <div
                        className={`absolute top-2 right-2 px-2 py-0.5 rounded text-xs font-bold ${
                          pkg.amount === 1000
                            ? 'bg-red-500 text-white'
                            : 'bg-orange-500 text-white'
                        }`}
                      >
                        送{pkg.bonus}点
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* 自定义金额区域 */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">自定义金额</h4>
            <div className="space-y-2">
              <input
                type="number"
                value={customAmount}
                onChange={(e) => {
                  setCustomAmount(e.target.value);
                  setSelectedPackage(null); // 清空套餐选择
                }}
                min="50"
                max="10000"
                step="1"
                className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="请输入充值金额(50-10000元，1元=200点)"
              />
              {customAmount && (
                <div className="text-sm text-gray-400">
                  可获得{' '}
                  <span className="text-blue-400 font-bold">
                    {getCustomPoints(parseFloat(customAmount) || 0)}
                  </span>{' '}
                  点
                </div>
              )}
              <div className="text-xs text-gray-500">最低50元(10000点)，最高10000元(200万点)</div>
            </div>
          </div>

          {/* 支付方式选择 */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">支付方式</h4>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setPaymentMethod('wechat')}
                className={`flex items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all ${
                  paymentMethod === 'wechat'
                    ? 'border-green-500 bg-green-500/10'
                    : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                }`}
              >
                <Smartphone size={20} className="text-green-500" />
                <span className="font-bold text-white">微信支付</span>
              </button>
              <button
                onClick={() => setPaymentMethod('alipay')}
                className={`flex items-center justify-center gap-2 p-4 rounded-xl border-2 transition-all ${
                  paymentMethod === 'alipay'
                    ? 'border-blue-500 bg-blue-500/10'
                    : 'border-gray-800 bg-gray-900/50 hover:border-gray-700'
                }`}
              >
                <CreditCard size={20} className="text-blue-500" />
                <span className="font-bold text-white">支付宝</span>
              </button>
            </div>
          </div>

          {/* 确认充值按钮 */}
          <button
            onClick={handleRecharge}
            disabled={!canSubmit() || loading}
            className={`w-full py-3 rounded-lg font-bold text-white transition-all ${
              canSubmit() && !loading
                ? 'bg-blue-600 hover:bg-blue-700'
                : 'bg-gray-800 text-gray-500 cursor-not-allowed'
            }`}
          >
            {loading ? '处理中...' : '确认充值'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RechargeModal;
