/**
 * 用户服务 - API调用
 */
import { getToken } from './backendApi';

// 使用空字符串表示相对路径，生产环境和开发环境都可用
const API_BASE_URL = '';

export interface UserProfile {
  id: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  createdAt: string;
}

export interface ChangePasswordRequest {
  oldPassword: string;
  newPassword: string;
}

export interface ConsumptionRecord {
  time: string;
  type: '生成图片' | '生成视频' | string;
  pointsConsumed: number;
  remainingPoints: number;
}

export interface ConsumptionHistoryResponse {
  records: ConsumptionRecord[];
  pagination: {
    limit: number;
    offset: number;
    count: number;
  };
}

/**
 * 获取用户个人信息
 */
export async function getUserProfile(): Promise<UserProfile> {
  const token = getToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const response = await fetch(`${API_BASE_URL}/api/user/profile`, {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to get user profile');
  }

  return await response.json();
}

/**
 * 修改密码
 */
export async function changePassword(data: ChangePasswordRequest): Promise<void> {
  const token = getToken();
  if (!token) {
    throw new Error('Not authenticated');
  }

  const response = await fetch(`${API_BASE_URL}/api/user/change-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Failed to change password');
  }

  const result = await response.json();
  return result;
}

/**
 * 获取点数消耗记录
 */
export async function getConsumptionHistory(limit: number = 20, offset: number = 0): Promise<ConsumptionHistoryResponse> {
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
    throw new Error(error.error || 'Failed to get consumption history');
  }

  const data = await response.json();

  // 根据 description 映射消费类型
  const getConsumptionType = (description: string = ''): string => {
    if (description.includes('导演分析')) return '导演分析';
    if (description.includes('服化道设计')) return '服化道设计';
    if (description.includes('分镜编写')) return '分镜编写';
    if (description.includes('图片编辑')) return '图片编辑';
    if (description.includes('清晰度提升')) return '图片超分';
    if (description.includes('细节重绘')) return '局部重绘';
    if (description.includes('上传下载')) return '上传下载';
    if (description.includes('图片')) return '生成图片';
    return '生成视频';
  };

  // 转换数据格式以匹配前端期望
  const records: ConsumptionRecord[] = data.records
    .filter((r: any) => r.type === 'consume')
    .map((r: any) => ({
      time: new Date(r.createdAt).toLocaleString('zh-CN'),
      type: getConsumptionType(r.description),
      pointsConsumed: Math.abs(r.amount),
      remainingPoints: r.balanceAfter,
    }));

  return {
    records,
    pagination: data.pagination,
  };
}
