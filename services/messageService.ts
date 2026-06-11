import { request } from './backendApi';

export interface Message {
  id: number;
  sender_id: number | null;
  sender_email?: string;
  target_user_id: number | null;
  title: string;
  content: string;
  type: 'announcement' | 'notification' | 'system';
  is_read: boolean;
  created_at: string;
  read_at: string | null;
  expires_at: string | null;
}

export interface MessagesResponse {
  messages: Message[];
  unreadCount: number;
}

/**
 * 获取用户的消息列表
 */
export async function getMessages(unreadOnly: boolean = false): Promise<MessagesResponse> {
  const qs = unreadOnly ? '?unreadOnly=true' : '';
  return await request<MessagesResponse>(`/api/messages${qs}`, { method: 'GET' });
}

/**
 * 获取未读消息数量
 */
export async function getUnreadCount(): Promise<number> {
  const data = await request<MessagesResponse>('/api/messages?unreadOnly=true', { method: 'GET' });
  return data.unreadCount;
}

/**
 * 标记单条消息为已读
 */
export async function markAsRead(messageId: number): Promise<void> {
  await request(`/api/messages/${messageId}/read`, { method: 'POST' });
}

/**
 * 标记所有消息为已读
 */
export async function markAllAsRead(): Promise<void> {
  await request('/api/messages/read-all', { method: 'POST' });
}

/**
 * 删除消息
 */
export async function deleteMessage(messageId: number): Promise<void> {
  await request(`/api/messages/${messageId}`, { method: 'DELETE' });
}

/**
 * 管理员发送消息
 */
export async function sendMessage(
  title: string,
  content: string,
  targetUserId: number | null,
  type: 'announcement' | 'notification' | 'system' = 'notification'
): Promise<any> {
  return await request('/api/messages/admin/send', {
    method: 'POST',
    body: JSON.stringify({ title, content, targetUserId, type }),
  });
}

/**
 * 管理员获取所有消息
 */
export async function getAllAdminMessages(limit: number = 50, offset: number = 0): Promise<{ messages: Message[] }> {
  return await request(`/api/messages/admin/list?limit=${limit}&offset=${offset}`, { method: 'GET' });
}
