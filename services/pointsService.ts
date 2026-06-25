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
  // P0-2: 后端按 modelId×quantity 用真实计费系统重算并校验，防止前端篒改 amount
  modelId?: string;
  quantity?: number;
  expectedAmount?: number;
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

/**
 * 标记消费流水「已成功结算」（生成成功后调用）
 *
 * 配合后端 OrphanConsumeRefundChecker 兜底退点：
 *   - 图片生成成功后调用本接口，把对应 consume 流水 settled_at 置 NOW()。
 *   - 兜底扫描器只退「settled_at IS NULL（未成功结算）且超时未退点」的孤儿扣点，
 *     因此成功结算的扣点不会被误退。
 *
 * 失败不应影响用户主流程，调用方应静默处理（catch 后忽略）。
 */
export async function settlePoints(consumeRecordId: number): Promise<void> {
  if (DEV_MODE_SKIP_BACKEND) {
    return;
  }
  if (!consumeRecordId || consumeRecordId <= 0) {
    return;
  }

  try {
    await request<{ message: string; settled: boolean; consumeRecordId: number }>(
      '/api/points/settle',
      {
        method: 'POST',
        body: JSON.stringify({ consumeRecordId }),
      }
    );
  } catch (e) {
    // 静默：结算标记失败不影响主流程，后端兜底扫描器仅在超时(15分钟)后才退，
    // 期间通常已重试成功；即便偶发漏标，最坏情况只是被兜底误退，不会丢钱。
    console.warn('[settlePoints] 结算标记失败（已静默）:', e);
  }
}
