import React, { useState } from 'react';
import { X, CreditCard, Smartphone, ExternalLink, Copy, CheckCircle } from 'lucide-react';
import { createRechargeOrder, pollOrderStatus } from '../services/rechargeService';

interface RechargeModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// 固定套餐配置
const PACKAGES = [
  { amount: 100, points: 20000, bonus: 2000 },
  { amount: 198, points: 39600, bonus: 3960 },
  { amount: 498, points: 99600, bonus: 12000 },
  { amount: 998, points: 199600, bonus: 25000 },
];

type PaymentMethod = 'wechat' | 'alipay' | null;

const RechargeModal: React.FC<RechargeModalProps> = ({ visible, onClose, onSuccess }) => {
  const [selectedPackage, setSelectedPackage] = useState<number | null>(null);
  const [customAmount, setCustomAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(null);
  const [loading, setLoading] = useState(false);
  // 支付中状态
  const [qrCodeUrl, setQrCodeUrl] = useState<string | null>(null);   // 二维码图片（PC端）
  const [payUrl, setPayUrl] = useState<string | null>(null);          // H5跳转链接（手机端）
  const [currentOrderId, setCurrentOrderId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<number | null>(null);
  const [urlCopied, setUrlCopied] = useState(false);

  if (!visible) return null;

  // 计算自定义金额可获得的点数
  const getCustomPoints = (amount: number): number => {
    return Math.floor(amount * 200); // 1元=200点
  };

  // 获取当前选中的金额和点数
  const getCurrentSelection = (): { amount: number; points: number } | null => {
    if (selectedPackage !== null) {
      const pkg = PACKAGES.find(p => p.amount === selectedPackage);
      if (pkg) return { amount: pkg.amount, points: pkg.points + pkg.bonus };
    }
    const amount = parseFloat(customAmount);
    if (!isNaN(amount) && amount >= 1 && amount <= 10000) {
      return { amount, points: getCustomPoints(amount) };
    }
    return null;
  };

  const canSubmit = (): boolean => getCurrentSelection() !== null && paymentMethod !== null;

  // 重置支付状态
  const resetPay = () => {
    setQrCodeUrl(null);
    setPayUrl(null);
    setCurrentOrderId(null);
    setPayAmount(null);
    setLoading(false);
  };

  // 处理充值
  const handleRecharge = async () => {
    if (!canSubmit()) return;
    const selection = getCurrentSelection();
    if (!selection) return;

    setLoading(true);
    setPayUrl(null);

    try {
      const order = await createRechargeOrder({
        amount: selection.amount,
        points: selection.points,
        paymentMethod: paymentMethod!,
      });

      console.log('充值订单创建成功:', order);

      // 展示支付二维码
      if (order.qrCodeUrl || order.payUrl) {
        setQrCodeUrl(order.qrCodeUrl || null);
        setPayUrl(order.payUrl || null);
        setCurrentOrderId(order.orderId);
        setPayAmount(selection.amount);
        setLoading(false);

        // 开始轮询订单状态
        pollOrderStatus(
          order.orderId,
          (status) => console.log('订单状态更新:', status),
          120,
          3000
        ).then((result) => {
          if (result === 'paid') {
            resetPay();
            alert('充值成功！');
            onSuccess();
            onClose();
          } else if (result === 'failed') {
            resetPay();
            alert('支付失败，请重试');
          } else if (result === 'timeout') {
            resetPay();
            alert('支付超时，请稍后在充值记录中查看订单状态');
          }
        });
      } else {
        // 无支付链接（兜底）
        setLoading(false);
        alert('获取支付链接失败，请重试');
      }
    } catch (error: any) {
      console.error('充值失败:', error);
      setLoading(false);
      alert(error.message || '充值失败，请重试');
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
          {/* 支付中：展示二维码 */}
          {qrCodeUrl || payUrl ? (
            <div className="space-y-4">
              <div className="text-center">
                <div className="text-white font-bold text-lg mb-1">
                  {paymentMethod === 'alipay' ? '支付宝' : '微信'}支付
                </div>
                <div className="text-gray-400 text-sm">
                  {paymentMethod === 'alipay'
                    ? '请点击下方按钮跳转支付宝完成付款'
                    : '请用手机相机扫描下方二维码，或点击下方链接'}
                </div>
              </div>

              {/* 聚合支付二维码：支付宝/微信均可扫 */}
              <div className="flex flex-col items-center gap-3">
                <div className="text-center">
                  <div className="text-sm text-gray-400">
                    {paymentMethod === 'alipay'
                      ? '请用支付宝 App 扫描下方二维码'
                      : '请用微信扫一扫扫描下方二维码'}
                  </div>
                  <div className="text-xs text-gray-600 mt-0.5">支付宝 / 微信均可扫码</div>
                </div>

                <div className="flex justify-center">
                  <div className="bg-white p-3 rounded-xl">
                    {qrCodeUrl ? (
                      <img
                        src={qrCodeUrl}
                        alt="支付二维码"
                        className="w-48 h-48 object-contain"
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div className="w-48 h-48 flex items-center justify-center text-gray-400 text-sm">
                        加载二维码中...
                      </div>
                    )}
                  </div>
                </div>

                {payUrl && (
                  <div className="flex flex-col items-center gap-2 w-full">
                    <a
                      href={payUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-center gap-2 w-full py-2 text-sm text-blue-400 hover:text-blue-300 transition-colors"
                    >
                      <ExternalLink size={14} />
                      手机端点此跳转支付
                    </a>
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(payUrl).then(() => {
                          setUrlCopied(true);
                          setTimeout(() => setUrlCopied(false), 3000);
                        });
                      }}
                      className="flex items-center justify-center gap-2 w-full py-2 text-xs text-gray-600 hover:text-gray-400 transition-colors"
                    >
                      {urlCopied ? (
                        <><CheckCircle size={12} className="text-green-400" /><span className="text-green-400">链接已复制</span></>
                      ) : (
                        <><Copy size={12} /><span>复制支付链接</span></>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <div className="text-center">
                <div className="text-2xl font-black text-white">¥ {payAmount}</div>
                <div className="text-xs text-gray-500 mt-1">订单号：{currentOrderId}</div>
              </div>

              <div className="text-center text-xs text-gray-500">
                支付成功后将自动到账，请勿关闭此窗口
              </div>

              <button
                onClick={resetPay}
                className="w-full py-2 text-sm text-gray-600 hover:text-gray-400 transition-colors"
              >
                取消，重新选择
              </button>
            </div>
          ) : (
            <>
              {/* 固定套餐区域 */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-gray-400 uppercase tracking-wider">充值套餐</h4>
                <div className="grid grid-cols-2 gap-3">
                  {PACKAGES.map((pkg) => (
                    <button
                      key={pkg.amount}
                      onClick={() => {
                        setSelectedPackage(pkg.amount);
                        setCustomAmount('');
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
                              pkg.amount === 998 ? 'bg-red-500 text-white' : 'bg-orange-500 text-white'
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
                      setSelectedPackage(null);
                    }}
                    min="1"
                    max="10000"
                    step="1"
                    className="w-full bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="请输入充值金额（1-10000元）"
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
                  <div className="text-xs text-gray-500">最低1元（200点），最高10000元</div>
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
                {loading ? '正在创建订单...' : '确认充值'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default RechargeModal;
