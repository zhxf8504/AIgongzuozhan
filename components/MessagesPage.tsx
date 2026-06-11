import React, { useState, useEffect } from 'react';
import { X, Bell, Mail, MailOpen, Trash2, CheckCheck, MessageSquare, Crown } from 'lucide-react';
import { Message, getMessages, markAsRead, markAllAsRead, deleteMessage } from '../services/messageService';

interface MessagesPageProps {
  onClose: () => void;
  onUnreadCountChange?: (count: number) => void;
}

const MessagesPage: React.FC<MessagesPageProps> = ({ onClose }) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread' | 'announcement' | 'notification' | 'system'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const loadMessages = async (unreadOnly: boolean = false) => {
    try {
      setLoading(true);
      const data = await getMessages(unreadOnly);
      setMessages(data.messages);
      setUnreadCount(data.unreadCount);
    } catch (error) {
      console.error('Failed to load messages:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMessages(filter === 'unread');
  }, [filter]);

  const handleMarkAsRead = async (messageId: number) => {
    try {
      await markAsRead(messageId);
      setMessages(prev => prev.map(m => m.id === messageId ? { ...m, is_read: true } : m));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Failed to mark as read:', error);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await markAllAsRead();
      setMessages(prev => prev.map(m => ({ ...m, is_read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  const handleDelete = async (messageId: number) => {
    try {
      await deleteMessage(messageId);
      setMessages(prev => prev.filter(m => m.id !== messageId));
    } catch (error) {
      console.error('Failed to delete message:', error);
    }
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return '刚刚';
    if (diffMins < 60) return `${diffMins}分钟前`;
    if (diffHours < 24) return `${diffHours}小时前`;
    if (diffDays < 7) return `${diffDays}天前`;
    return date.toLocaleDateString('zh-CN');
  };

  const getTypeBadge = (type: string) => {
    const map: Record<string, { bg: string; text: string; icon: React.ReactNode; label: string }> = {
      announcement: { bg: 'bg-purple-500/10', text: 'text-purple-400', icon: <Crown size={12} />, label: '公告' },
      notification: { bg: 'bg-blue-500/10', text: 'text-blue-400', icon: <Mail size={12} />, label: '通知' },
      system: { bg: 'bg-yellow-500/10', text: 'text-yellow-400', icon: <Bell size={12} />, label: '系统' },
    };
    const cfg = map[type] || map.notification;
    return (
      <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${cfg.bg} ${cfg.text}`}>
        {cfg.icon}{cfg.label}
      </span>
    );
  };

  const filteredMessages = messages.filter(m => {
    if (filter === 'all') return true;
    if (filter === 'unread') return !m.is_read;
    return m.type === filter;
  });

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center" onClick={onClose}>
      <div className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl w-[700px] max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-800 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-600/20 rounded-xl flex items-center justify-center">
              <MessageSquare className="text-blue-400" size={20} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">消息中心</h3>
              {unreadCount > 0 && (
                <p className="text-xs text-blue-400">{unreadCount} 条未读消息</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="flex items-center gap-1 px-3 py-1.5 text-xs text-blue-400 hover:bg-blue-500/10 rounded-lg transition-colors"
                title="全部标记为已读"
              >
                <CheckCheck size={14} /> 全部已读
              </button>
            )}
            <button onClick={onClose} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-gray-800 flex-shrink-0">
          {[
            { id: 'all' as const, label: '全部', count: messages.length },
            { id: 'unread' as const, label: '未读', count: unreadCount },
            { id: 'announcement' as const, label: '公告' },
            { id: 'notification' as const, label: '通知' },
            { id: 'system' as const, label: '系统' },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                filter === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-gray-500 hover:bg-gray-800 hover:text-gray-300'
              }`}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span className={`ml-1 px-1.5 py-0.5 text-[10px] rounded-full ${
                  filter === tab.id ? 'bg-blue-500/30' : 'bg-gray-800'
                }`}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-12 text-center text-gray-500">
              <div className="w-8 h-8 border-2 border-blue-600/30 border-t-blue-600 rounded-full animate-spin mx-auto mb-3"></div>
              <p className="text-sm">加载中...</p>
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="p-16 text-center text-gray-500">
              <Bell size={40} className="mx-auto mb-4 opacity-30" />
              <p className="text-sm">暂无消息</p>
              <p className="text-xs mt-1 opacity-60">当管理员发送消息时，您将在这里收到</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-800/50">
              {filteredMessages.map(msg => (
                <div
                  key={msg.id}
                  className={`group px-6 py-4 transition-all ${
                    !msg.is_read ? 'bg-blue-500/5 hover:bg-blue-500/10' : 'hover:bg-gray-800/30'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {/* Unread indicator */}
                    {!msg.is_read && (
                      <div className="w-2 h-2 bg-blue-500 rounded-full mt-2 flex-shrink-0" />
                    )}

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h4 className={`text-sm font-bold truncate ${!msg.is_read ? 'text-white' : 'text-gray-300'}`}>
                          {msg.title}
                        </h4>
                        {getTypeBadge(msg.type)}
                      </div>
                      <p className={`text-xs ${!msg.is_read ? 'text-gray-300' : 'text-gray-500'} line-clamp-1 mb-1`}>
                        {msg.content}
                      </p>
                      <div className="flex items-center gap-3 text-[10px] text-gray-600">
                        {msg.sender_email && <span>来自: {msg.sender_email}</span>}
                        <span>{formatDate(msg.created_at)}</span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {!msg.is_read && (
                        <button
                          onClick={() => handleMarkAsRead(msg.id)}
                          className="p-1.5 hover:bg-blue-500/10 rounded text-blue-400 transition-colors"
                          title="标记为已读"
                        >
                          <MailOpen size={14} />
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(msg.id)}
                        className="p-1.5 hover:bg-red-500/10 rounded text-red-400 transition-colors"
                        title="删除"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Content */}
                  {expandedId === msg.id && (
                    <div className="mt-3 p-3 bg-gray-900/50 rounded-lg text-xs text-gray-300 whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </div>
                  )}

                  {/* Expand button for long content */}
                  {msg.content.length > 80 && expandedId !== msg.id && (
                    <button
                      onClick={() => setExpandedId(msg.id)}
                      className="mt-1 text-[10px] text-blue-400 hover:text-blue-300 transition-colors"
                    >
                      展开全文 ↓
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MessagesPage;
