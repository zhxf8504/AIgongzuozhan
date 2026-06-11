/**
 * 认证服务 - 处理用户注册、登录、获取用户信息
 */
import { request, setToken, clearToken, setStoredUser, DEV_MODE_SKIP_BACKEND } from './backendApi';

export interface RegisterData {
  email: string;
  phone: string;
  password: string;
  invitationCode?: string;
  verifyCode: string;
}

export interface LoginData {
  email: string;
  password: string;
}

export interface UserInfo {
  id: number;
  email: string;
  phone: string;
  role: 'user' | 'admin';
  status: 'reviewing' | 'active' | 'disabled';
  points: number;
  createdAt: string;
  premiumFeatures?: {
    seedance?: boolean;
    [key: string]: boolean | undefined;
  };
}

export interface AuthResponse {
  message: string;
  token: string;
  user: UserInfo;
}

/**
 * 发送短信验证码
 */
export async function sendVerifyCode(phone: string): Promise<{ message: string }> {
  const response = await request<{ message: string }>('/api/auth/send-verify-code', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
  return response;
}

/**
 * 用户注册
 */
export async function register(data: RegisterData): Promise<AuthResponse> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，模拟用户注册:', { email: data.email, phone: data.phone });
    const mockToken = 'dev_token_' + Date.now();
    const mockUser: UserInfo = {
      id: 1,
      email: data.email,
      phone: data.phone,
      role: 'user',
      status: 'active',
      points: 999999,
      createdAt: new Date().toISOString()
    };

    // 保存 token 和用户信息
    setToken(mockToken);
    setStoredUser(mockUser);

    return {
      message: '注册成功（开发模式）',
      token: mockToken,
      user: mockUser
    };
  }

  const response = await request<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });

  // 保存 token 和用户信息
  setToken(response.token);
  setStoredUser(response.user);

  return response;
}

/**
 * 用户登录
 */
export async function login(data: LoginData): Promise<AuthResponse> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，模拟用户登录:', { email: data.email });
    const mockToken = 'dev_token_' + Date.now();
    const mockUser: UserInfo = {
      id: 1,
      email: data.email,
      phone: '13800138000',
      role: 'user',
      status: 'active',
      points: 999999,
      createdAt: new Date().toISOString()
    };

    // 保存 token 和用户信息
    setToken(mockToken);
    setStoredUser(mockUser);

    return {
      message: '登录成功（开发模式）',
      token: mockToken,
      user: mockUser
    };
  }

  const response = await request<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(data),
  });

  // 保存 token 和用户信息
  setToken(response.token);
  setStoredUser(response.user);

  return response;
}

/**
 * 获取当前用户信息
 */
export async function getCurrentUser(): Promise<UserInfo> {
  // 开发模式：返回 mock 数据
  if (DEV_MODE_SKIP_BACKEND) {
    // console.log('[DEV] 跳过后端API，返回 mock 用户信息'); // 关闭日志输出
    const mockUser: UserInfo = {
      id: 1,
      email: 'dev@example.com',
      phone: '13800138000',
      role: 'user',
      status: 'active',
      points: 999999,
      createdAt: new Date().toISOString()
    };

    // 更新存储的用户信息
    setStoredUser(mockUser);

    return mockUser;
  }

  const response = await request<{ user: UserInfo }>('/api/auth/me', {
    method: 'GET',
  });

  // 更新存储的用户信息
  setStoredUser(response.user);

  return response.user;
}

/**
 * 退出登录
 */
export function logout(): void {
  clearToken();
}

/**
 * 检查用户是否有SEEDANCE权限
 */
export function hasSeedancePermission(user: UserInfo | null): boolean {
  if (!user) return false;
  return user.premiumFeatures?.seedance === true;
}

/**
 * 获取用户权限信息
 */
export async function getUserPermissions(): Promise<{ seedance_enabled: boolean }> {
  if (DEV_MODE_SKIP_BACKEND) {
    return { seedance_enabled: true };
  }

  try {
    const response = await request<{ permissions: { seedance_enabled: boolean } }>('/api/auth/permissions', {
      method: 'GET',
    });
    return response.permissions;
  } catch (error) {
    console.error('Failed to fetch user permissions:', error);
    return { seedance_enabled: false };
  }
}
