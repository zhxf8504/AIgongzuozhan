/**
 * 灵感 - 流式对话组件
 * v3.10.1: 支持最多 2 张图片同时发送（pendingImages + imageUrls API）
 * v3.10.0: 新增文件与图片上传功能
 * v3.9.0: AI 创意对话，支持 Gemini thinking 模式
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Send, X, Paperclip, ImagePlus, FileText, Loader2 } from 'lucide-react';
import { getToken } from '../services/backendApi';

// 处理外部图片 URL（通过后端代理解决 CORS）
const getOptimizedImageUrl = (url: string): string => {
  if (!url) return '';
  // 外部 HTTP(S) 图片：使用后端代理解决 CORS 问题
  if (url.startsWith('http://') || url.startsWith('https://')) {
    // 本地部署的图片不需要代理
    if (typeof window !== 'undefined' && (url.includes(window.location.hostname) || url.includes('localhost'))) {
      return url;
    }
    // 其他外部图片都通过代理
    return `/api/proxy/image?url=${encodeURIComponent(url)}`;
  }
  // Base64 或其他格式直接返回
  return url;
};

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  /** 单图（旧版 localStorage 兼容） */
  imageUrl?: string;
  /** 多图（当前最多 2 张） */
  imageUrls?: string[];
  fileContent?: string;
  fileName?: string;
}

interface PendingFile {
  name: string;
  content: string;
}

interface InspirationChatProps {
  onClose: () => void;
}

const STORAGE_KEY = 'inspiration_chat_messages';
const MAX_IMAGE_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILE_SIZE = 1 * 1024 * 1024; // 1MB
const MAX_PENDING_IMAGES = 2;

const InspirationChat: React.FC<InspirationChatProps> = ({ onClose }) => {
  const [messages, setMessages] = useState<Message[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return JSON.parse(saved).map((m: Message) => {
          const imageUrls =
            m.imageUrls?.length
              ? m.imageUrls
              : m.imageUrl
                ? [m.imageUrl]
                : undefined;
          const { imageUrl, ...rest } = m;
          return { ...rest, ...(imageUrls?.length ? { imageUrls } : {}) };
        });
      }
    } catch {}
    return [];
  });
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [pendingImages, setPendingImages] = useState<string[]>([]); // COS URLs，最多 MAX_PENDING_IMAGES 张
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [expandedFile, setExpandedFile] = useState<string | null>(null); // msg id for expanded file
  const [previewImage, setPreviewImage] = useState<string | null>(null); // fullscreen preview

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Persist messages to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {}
  }, [messages]);

  // Auto resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px';
    }
  }, [input]);

  const clearChat = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setMessages([]);
    setPendingImages([]);
    setPendingFile(null);
    localStorage.removeItem(STORAGE_KEY);
  }, []);

  // Image selection → upload to COS（最多 MAX_PENDING_IMAGES 张，支持一次多选）
  const handleImageSelect = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    // 先将 FileList 转为普通数组，再重置 input
    // 必须在 e.target.value = '' 之前完成，否则部分浏览器会清空 FileList
    const allFiles = Array.from(e.target.files || []);
    e.target.value = ''; // reset input

    if (allFiles.length === 0) return;

    const remaining = MAX_PENDING_IMAGES - pendingImages.length;
    if (remaining <= 0) {
      alert(`最多同时选择 ${MAX_PENDING_IMAGES} 张图片`);
      return;
    }

    // 截取可接收的张数
    const files = allFiles.slice(0, remaining);
    if (allFiles.length > remaining) {
      alert(`当前还可添加 ${remaining} 张，已自动取前 ${remaining} 张`);
    }

    // 逐一校验格式与大小
    for (const file of files) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        alert(`「${file.name}」格式不支持，仅支持 PNG、JPG、WebP`);
        return;
      }
      if (file.size > MAX_IMAGE_SIZE) {
        alert(`「${file.name}」超过 10MB 限制`);
        return;
      }
    }

    setIsUploading(true);
    try {
      const urls: string[] = [];
      for (const file of files) {
        const base64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = () => reject(new Error(`读取文件失败: ${file.name}`));
          reader.readAsDataURL(file);
        });

        const resp = await fetch('/api/upload/base64', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: base64 })
        });
        if (!resp.ok) {
          const errText = await resp.text().catch(() => '');
          throw new Error(`「${file.name}」上传失败 (${resp.status})${errText ? ': ' + errText.slice(0, 100) : ''}`);
        }
        const result = await resp.json();
        const url = result.data?.url || result.url;
        if (!url) throw new Error(`「${file.name}」未获取到图片地址`);
        urls.push(url);
      }

      setPendingImages(prev => [...prev, ...urls].slice(0, MAX_PENDING_IMAGES));
    } catch (err: any) {
      alert('图片上传失败: ' + (err.message || '未知错误'));
    } finally {
      setIsUploading(false);
    }
  }, [pendingImages.length]);

  // Txt file selection → read content
  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    if (!file.name.endsWith('.txt')) {
      alert('仅支持 .txt 文件');
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      alert('文件大小不能超过 1MB');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setPendingFile({ name: file.name, content: reader.result as string });
    };
    reader.onerror = () => alert('文件读取失败');
    reader.readAsText(file);
  }, []);

  const sendMessage = useCallback(async () => {
    const hasContent = input.trim() || pendingImages.length > 0 || pendingFile;
    if (!hasContent || isStreaming || isUploading) return;

    // Build text with file content appended
    let fullText = input.trim();
    if (pendingFile) {
      const fileSection = `\n\n[附件: ${pendingFile.name}]\n${pendingFile.content}`;
      fullText = fullText ? fullText + fileSection : fileSection;
    }

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: fullText,
      timestamp: Date.now(),
      ...(pendingImages.length ? { imageUrls: [...pendingImages] } : {}),
      fileContent: pendingFile?.content,
      fileName: pendingFile?.name
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setPendingImages([]);
    setPendingFile(null);
    setIsStreaming(true);

    // Create streaming message placeholder
    const assistantId = `assistant-${Date.now()}`;
    const assistantMessage: Message = {
      id: assistantId,
      role: 'assistant',
      text: '',
      timestamp: Date.now()
    };
    setMessages([...updatedMessages, assistantMessage]);

    // Build messages for API（多图用 imageUrls，兼容历史单图 imageUrl）
    const apiMessages = updatedMessages.map(msg => {
      const urls =
        msg.imageUrls?.length
          ? msg.imageUrls
          : msg.imageUrl
            ? [msg.imageUrl]
            : undefined;
      return {
        role: msg.role === 'user' ? 'user' : 'assistant',
        content: msg.text,
        ...(urls?.length ? { imageUrls: urls } : {})
      };
    });

    abortControllerRef.current = new AbortController();

    try {
      const token = getToken();
      const response = await fetch('/api/proxy/inspiration/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ messages: apiMessages }),
        signal: abortControllerRef.current.signal
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: '请求失败' }));
        throw new Error(errorData.error || `HTTP ${response.status}`);
      }

      const reader = response.body?.getReader();
      if (!reader) throw new Error('无响应数据');

      const decoder = new TextDecoder();
      let buffer = '';
      let currentText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') continue;

            try {
              const json = JSON.parse(data);
              const candidates = json?.candidates;
              if (!candidates || candidates.length === 0) continue;

              const parts = candidates[0]?.content?.parts;
              if (!parts) continue;

              for (const part of parts) {
                if (part.text && part.thought !== true) {
                  currentText += part.text;
                }
              }

              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantId
                    ? { ...m, text: currentText }
                    : m
                )
              );
            } catch {
              // ignore incomplete chunks
            }
          }
        }
      }

      setMessages(prev =>
        prev.map(m =>
          m.id === assistantId
            ? { ...m, text: currentText }
            : m
        )
      );
    } catch (error: any) {
      if (error.name === 'AbortError') {
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantId
              ? { ...m, text: m.text || '(已停止)' }
              : m
          )
        );
      } else {
        const errorMsg = error.message || '对话请求失败';
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantId
              ? { ...m, text: `❌ ${errorMsg}` }
              : m
          )
        );
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  }, [input, isStreaming, isUploading, messages, pendingImages, pendingFile]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }, [sendMessage]);

  const handleStop = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  const truncateFileName = (name: string, max: number = 20) =>
    name.length > max ? name.slice(0, max - 3) + '...' : name;

  return (
    <div className="flex flex-col h-full bg-gray-900">
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        className="hidden"
        onChange={handleImageSelect}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt"
        className="hidden"
        onChange={handleFileSelect}
      />

      {/* Fullscreen image preview */}
      {previewImage && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center cursor-pointer"
          onClick={() => setPreviewImage(null)}
        >
          <img src={previewImage} alt="preview" className="max-w-[90vw] max-h-[90vh] object-contain rounded-lg" />
        </div>
      )}

      {/* Title bar */}
      <div className="flex-shrink-0 flex items-center justify-between px-4 py-3 border-b border-gray-800 bg-gray-900/95">
        <div className="flex items-center gap-2">
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-800 transition-colors text-gray-400 hover:text-gray-200"
            title="返回"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>
          <h3 className="text-lg font-semibold text-gray-100">灵感对话</h3>
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              className="px-3 py-1 text-xs text-gray-400 hover:text-red-400 hover:bg-red-900/20 rounded transition-colors"
              title="清空对话"
            >
              清空
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-gray-800 transition-colors text-gray-400 hover:text-gray-200"
            title="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-gray-500">
            <svg className="w-12 h-12 mb-4 text-purple-400/30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" />
            </svg>
            <p className="text-sm">和 AI 聊聊你的创意吧</p>
            <p className="text-xs mt-1 text-gray-600">运镜灵感 · 叙事创意 · 提示词优化 · 支持最多 2 张图片与 txt 附件</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 ${
                msg.role === 'user'
                  ? 'bg-blue-600/30 text-gray-100 rounded-br-md'
                  : 'bg-gray-800 text-gray-200 rounded-bl-md'
              }`}
            >
              <div className="text-sm whitespace-pre-wrap leading-relaxed">
                {msg.text || (isStreaming && msg.role === 'assistant' && !msg.text && <span className="inline-block w-2 h-4 bg-blue-400 animate-pulse ml-0.5" />)}
              </div>

              {/* User message image attachments（兼容旧数据单图 imageUrl） */}
              {msg.role === 'user' &&
                (msg.imageUrls?.length || msg.imageUrl) &&
                (msg.imageUrls?.length
                  ? msg.imageUrls
                  : msg.imageUrl
                    ? [msg.imageUrl]
                    : []
                ).map((url, idx) => (
                  <img
                    key={`${msg.id}-img-${idx}`}
                    src={getOptimizedImageUrl(url)}
                    alt="attachment"
                    className="mt-2 max-w-full max-h-[200px] rounded-lg cursor-pointer object-contain border border-gray-600/30"
                    onClick={() => setPreviewImage(url)}
                  />
                ))}

              {/* User message file attachment */}
              {msg.role === 'user' && msg.fileName && msg.fileContent && (
                <div className="mt-2">
                  <button
                    onClick={() => setExpandedFile(expandedFile === msg.id ? null : msg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-gray-700 rounded-full text-xs text-gray-300 hover:bg-gray-600 transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{truncateFileName(msg.fileName)}</span>
                  </button>
                  {expandedFile === msg.id && (
                    <div className="mt-2 p-2 bg-gray-900/50 rounded-lg max-h-[150px] overflow-y-auto text-xs font-mono text-gray-400 whitespace-pre-wrap">
                      {msg.fileContent}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="flex-shrink-0 p-3 border-t border-gray-800 bg-gray-900/95">
        {/* Attachment preview */}
        {(pendingImages.length > 0 || pendingFile) && (
          <div className="flex items-center gap-2 mb-2 px-1 flex-wrap">
            {pendingImages.map((url, idx) => (
              <div key={`${url}-${idx}`} className="relative">
                <img
                  src={url}
                  alt="pending"
                  className="w-[60px] h-[60px] object-cover rounded-lg border border-gray-600"
                />
                <button
                  type="button"
                  onClick={() => setPendingImages(prev => prev.filter((_, j) => j !== idx))}
                  className="absolute -top-1.5 -right-1.5 w-4 h-4 bg-red-500/80 rounded-full flex items-center justify-center hover:bg-red-500 transition-colors"
                >
                  <X className="w-2.5 h-2.5 text-white" />
                </button>
              </div>
            ))}
            {isUploading && (
              <div className="w-[60px] h-[60px] rounded-lg border border-gray-600 bg-gray-800 flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-blue-400 animate-spin" />
              </div>
            )}
            {pendingFile && (
              <div className="relative inline-flex items-center gap-1.5 px-3 py-1 bg-gray-700 rounded-full text-xs text-gray-300">
                <FileText className="w-3.5 h-3.5" />
                <span>{truncateFileName(pendingFile.name)}</span>
                <button
                  onClick={() => setPendingFile(null)}
                  className="ml-1 text-gray-400 hover:text-red-400 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-end gap-2">
          {/* Attachment buttons */}
          <div className="flex items-center gap-1 pb-1">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isStreaming || isUploading || !!pendingFile}
              className="w-8 h-8 rounded-lg bg-gray-700 hover:bg-gray-600 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="上传txt文件"
            >
              <Paperclip className="w-4 h-4 text-gray-300" />
            </button>
            <button
              onClick={() => imageInputRef.current?.click()}
              disabled={isStreaming || isUploading || pendingImages.length >= MAX_PENDING_IMAGES}
              className="w-8 h-8 rounded-lg bg-gray-700 hover:bg-gray-600 flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title={`上传图片（最多 ${MAX_PENDING_IMAGES} 张）`}
            >
              <ImagePlus className="w-4 h-4 text-gray-300" />
            </button>
          </div>

          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入你的想法或问题..."
            rows={1}
            disabled={isStreaming}
            className="flex-1 px-3 py-2 bg-gray-800 border border-gray-700 rounded-xl text-gray-100 text-sm
                       placeholder-gray-500 focus:ring-2 focus:ring-purple-500 focus:border-transparent
                       resize-none disabled:opacity-50"
            style={{ minHeight: '40px', maxHeight: '120px' }}
          />
          {isStreaming ? (
            <button
              onClick={handleStop}
              className="flex-shrink-0 w-10 h-10 bg-red-600 hover:bg-red-700 rounded-xl
                         flex items-center justify-center transition-colors"
              title="停止生成"
            >
              <X className="w-4 h-4 text-white" />
            </button>
          ) : (
            <button
              onClick={sendMessage}
              disabled={!(input.trim() || pendingImages.length > 0 || pendingFile) || isUploading}
              className="flex-shrink-0 w-10 h-10 bg-blue-600 hover:bg-blue-700 rounded-xl
                         flex items-center justify-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              title="发送"
            >
              <Send className="w-4 h-4 text-white" />
            </button>
          )}
        </div>
        <div className="text-xs text-gray-600 mt-1 px-1">
          Enter 发送，Shift+Enter 换行
        </div>
      </div>
    </div>
  );
};

export default InspirationChat;
