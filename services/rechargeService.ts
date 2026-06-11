/**
 * 充值服务 - API调用
 */
import { getToken } from './backendApi';

// 使用空字符串表示相对路径，生产环境和开发环境都可用
const API_BASE_URL = '';

export interface RechargeOrderRequest {
  amount: number;
  points: number;
  paymentMethod: 'wechat' | 'alipay';
}

export interface RechargeOrderResponse {
  orderId: string;
  amount: number;
  points: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
  qrCodeUrl: string;
  payUrl?: string;
}

export interface RechargeQueryResponse {
  orderId: string;
  amount: number;
  points: number;
  paymentMethod: string;
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

export interface RechargeHistoryRecord {
  orderId: string;
  time: string;
  amount: number;
  points: number;
  status: '待支付' | '已支付' | '已取消' | '支付失败';
}

export interface RechargeHistoryResponse {
  records: RechargeHistoryRecord[];
  pagination: {
    limit: number;
    offset: number;
    count: number;
  };
}

/**
 * 创建充值订单
 */
export async function createRechargeOrder(data: RechargeOrderRequest): Promise<RechargeOrderResponse> {
  const token = getToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const response = await fetch(`${API_BASE_URL}/api/recharge/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to create recharge order');
  }

  return await response.json();
}

/**
 * 查询订单状态
 */
export async function queryRechargeOrder(orderId: string): Promise<RechargeQueryResponse> {
  const token = getToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const response = await fetch(`${API_BASE_URL}/api/recharge/query?orderId=${orderId}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to query order status');
  }

  return await response.json();
}

/**
 * 获取充值记录
 */
export async function getRechargeHistory(limit: number = 20, offset: number = 0): Promise<RechargeHistoryResponse> {
  const token = getToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const response = await fetch(`${API_BASE_URL}/api/points/records?limit=${limit}&offset=${offset}`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to get recharge history');
  }

  const data = await response.json();

  // 过滤出充值类型的记录并转换格式
  const records: RechargeHistoryRecord[] = data.records
    .filter((r: any) => r.type === 'recharge')
    .map((r: any) => ({
      orderId: r.relatedId || `RECHARGE-${r.id}`,
      time: new Date(r.createdAt).toLocaleString('zh-CN'),
      amount: r.amount / 100, // 假设点数和金额比例为100:1
      points: r.amount,
      status: '已支付' as const,
    }));

  return {
    records,
    pagination: data.pagination,
  };
}

/**
 * 轮询订单状态直到支付成功或失败
 * @param orderId 订单号
 * @param onStatusChange 状态变化回调
 * @param maxAttempts 最大轮询次数(默认120次)
 * @param interval 轮询间隔(毫秒,默认3000ms)
 * @returns Promise<'paid' | 'failed' | 'cancelled' | 'timeout'>
 */
export async function pollOrderStatus(
  orderId: string,
  onStatusChange?: (status: string) => void,
  maxAttempts: number = 120,
  interval: number = 3000
): Promise<'paid' | 'failed' | 'cancelled' | 'timeout'> {
  let attempts = 0;

  return new Promise((resolve, reject) => {
    const poll = async () => {
      try {
        attempts++;

        const result = await queryRechargeOrder(orderId);

        if (onStatusChange) {
          onStatusChange(result.status);
        }

        if (result.status === 'paid') {
          resolve('paid');
          return;
        }

        if (result.status === 'failed') {
          resolve('failed');
          return;
        }

        if (result.status === 'cancelled') {
          resolve('cancelled');
          return;
        }

        // 如果达到最大尝试次数,返回超时
        if (attempts >= maxAttempts) {
          resolve('timeout');
          return;
        }

        // 继续轮询
        setTimeout(poll, interval);
      } catch (error: any) {
        // 429 频率限制：静默跳过，等待2倍间隔后继续轮询
        if (
          error.message?.includes('频率过高') ||
          error.message?.includes('Too Many') ||
          error.message?.includes('429')
        ) {
          if (attempts < maxAttempts) {
            setTimeout(poll, interval * 2);
            return;
          }
          resolve('timeout');
          return;
        }
        reject(error);
      }
    };

    poll();
  });
}
