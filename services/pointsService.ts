/**
 * 点数服务 - 处理点数查询、消费、记录
 */
import { request, DEV_MODE_SKIP_BACKEND } from './backendApi';

export interface PointsBalance {
  balance: number;
  totalRecharged: number;
  totalConsumed: number;
  updatedAt: string;
}

export interface PointsRecord {
  id: number;
  type: 'recharge' | 'bonus' | 'adjust' | 'consume';
  amount: number;
  balanceAfter: number;
  description?: string;
  relatedId?: string;
  createdAt: string;
}

export interface PointsRecordsResponse {
  records: PointsRecord[];
  pagination: {
    limit: number;
    offset: number;
    count: number;
  };
}

export interface ConsumePointsData {
  amount: number;
  description?: string;
  relatedId?: string;
}

export interface ConsumePointsResponse {
  message: string;
  consumed: number;
  balanceAfter: number;
  recordId: number;
}

export interface RefundPointsData {
  amount: number;
  description?: string;
  relatedId?: string;
  taskId?: string;
}

export interface RefundPointsResponse {
  message: string;
  refunded: number;
  balanceAfter: number;
  recordId: number;
}

/**
 * 获取点数余额
 */
export async function getBalance(): Promise<PointsBalance> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，返回 mock 点数余额'); // 关闭日志输出
    return {
      balance: 999999,
      totalRecharged: 1000000,
      totalConsumed: 1,
      updatedAt: new Date().toISOString()
    };
  }

  return await request<PointsBalance>('/api/points/balance', {
    method: 'GET',
  });
}

/**
 * 获取点数记录
 */
export async function getRecords(limit: number = 50, offset: number = 0): Promise<PointsRecordsResponse> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，返回 mock 点数记录');
    return {
      records: [
        {
          id: 1,
          type: 'recharge',
          amount: 1000000,
          balanceAfter: 1000000,
          description: '初始充值（开发模式）',
          createdAt: new Date().toISOString()
        }
      ],
      pagination: {
        limit,
        offset,
        count: 1
      }
    };
  }

  return await request<PointsRecordsResponse>(
    `/api/points/records?limit=${limit}&offset=${offset}`,
    {
      method: 'GET',
    }
  );
}

/**
 * 消费点数
 */
export async function consumePoints(data: ConsumePointsData): Promise<ConsumePointsResponse> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，模拟消费点数:', data);
    return {
      message: '点数消费成功（开发模式）',
      consumed: data.amount,
      balanceAfter: 999999 - data.amount,
      recordId: Math.floor(Math.random() * 10000)
    };
  }

  return await request<ConsumePointsResponse>('/api/points/consume', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

/**
 * 退回点数（生成失败时补偿）
 */
export async function refundPoints(data: RefundPointsData): Promise<RefundPointsResponse> {
  if (DEV_MODE_SKIP_BACKEND) {
    return {
      message: '点数退回成功（开发模式）',
      refunded: data.amount,
      balanceAfter: 999999 + data.amount,
      recordId: Math.floor(Math.random() * 10000)
    };
  }

  return await request<RefundPointsResponse>('/api/points/refund', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}
