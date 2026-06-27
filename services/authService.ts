/**
 * 认证服务 - 处理用户注册、登录、获取用户信息
 */
import { request, setToken, clearToken, setStoredUser, DEV_MODE_SKIP_BACKEND } from './backendApi';

export interface RegisterData {
  email: string;
  phone: string;
  password: string;
  verifyCode: string;
  invitationCode?: string;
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
  premiumFeatures?: { seedance?: boolean };
}

export interface AuthResponse {
  message: string;
  token: string;
  user: UserInfo;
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
 * 发送注册短信验证码
 */
export async function sendVerifyCode(phone: string): Promise<{ message: string }> {
  // 开发模式：跳过后端，直接返回成功
  if (DEV_MODE_SKIP_BACKEND) {
    return { message: '验证码已发送（开发模式）' };
  }

  return await request<{ message: string }>('/api/auth/send-verify-code', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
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
 * 权限检查：是否拥有“地表最强”(seedance) 高级功能权限
 */
export function hasSeedancePermission(user?: UserInfo | null): boolean {
  return user ? user.premiumFeatures?.seedance === true : false;
}

/**
 * 退出登录
 */
export function logout(): void {
  clearToken();
}
