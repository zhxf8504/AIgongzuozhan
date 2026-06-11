// 支持 @ 提及图片的 textarea
// 输入 @ 触发弹出菜单 → 选择上游图片 → 插入 @图片名（如 "@站位图"、"@角色1"）
// 内部维护 PromptImageMention[]，供 resolvePromptBindings 使用

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { ImageAsset, PromptImageMention } from '../../types/imageAsset';

interface MentionInputProps {
  value: string;
  mentions: PromptImageMention[];
  availableAssets: ImageAsset[];
  placeholder?: string;
  className?: string;
  onChange: (value: string, mentions: PromptImageMention[]) => void;
  onInteraction?: () => void;
}

// 生成 mention id
function genMentionId(): string {
  return `mention_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
}

// 获取图片的预览 URL
function getAssetPreviewUrl(asset: ImageAsset): string | undefined {
  if (asset.image.kind === 'base64') {
    return `data:${asset.image.mimeType};base64,${asset.image.data}`;
  }
  if (asset.image.kind === 'url') {
    return asset.image.url;
  }
  return asset.thumbnailUrl;
}

// kind 中文标签
const KIND_LABELS: Record<ImageAsset['kind'], string> = {
  character: '角色',
  scene: '场景',
  position_view: '站位',
  depth_map: '深度',
  prop: '道具',
  reference: '参考',
  style: '风格',
};

const KIND_COLORS: Record<ImageAsset['kind'], string> = {
  character: 'bg-purple-500/20 text-purple-300',
  scene: 'bg-green-500/20 text-green-300',
  position_view: 'bg-blue-500/20 text-blue-300',
  depth_map: 'bg-cyan-500/20 text-cyan-300',
  prop: 'bg-yellow-500/20 text-yellow-300',
  reference: 'bg-gray-500/20 text-gray-300',
  style: 'bg-pink-500/20 text-pink-300',
};

export const MentionInput: React.FC<MentionInputProps> = ({
  value,
  mentions,
  availableAssets,
  placeholder,
  className = '',
  onChange,
  onInteraction,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showMenu, setShowMenu] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [filterKeyword, setFilterKeyword] = useState('');
  const [atTriggerIndex, setAtTriggerIndex] = useState<number | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  // 过滤资产
  const filteredAssets = availableAssets.filter(a =>
    !filterKeyword || a.label.toLowerCase().includes(filterKeyword.toLowerCase())
  );

  // 检测光标处的 @ 触发
  // 关键修复：接受显式 text 与 cursor 参数，避免从 ref 读取受控组件的异步值
  const checkAtTrigger = useCallback((textArg?: string, cursorArg?: number) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const cursor = cursorArg !== undefined ? cursorArg : ta.selectionStart;
    const text = textArg !== undefined ? textArg : ta.value;

    // 从光标向前找最近的 @
    let i = cursor - 1;
    while (i >= 0 && text[i] !== '@' && text[i] !== ' ' && text[i] !== '\n') {
      i--;
    }

    if (i >= 0 && text[i] === '@') {
      const keyword = text.substring(i + 1, cursor);
      // 不要把已存在的 @图N 当成触发（如果 keyword 已经匹配某个 mention.displayText，跳过）
      const isInsideMention = mentions.some(m =>
        m.start !== undefined && m.end !== undefined && cursor >= m.start && cursor <= m.end
      );
      if (isInsideMention) {
        setShowMenu(false);
        setAtTriggerIndex(null);
        return;
      }
      setAtTriggerIndex(i);
      setFilterKeyword(keyword);
      setHighlightedIdx(0);
      // 计算菜单位置（基于 textarea 的位置）
      const rect = ta.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + 4,
        left: rect.left,
      });
      setShowMenu(true);
    } else {
      setShowMenu(false);
      setAtTriggerIndex(null);
    }
  }, [mentions]);

  // 插入选中的图片为 @label
  const insertMention = useCallback((asset: ImageAsset) => {
    const ta = textareaRef.current;
    if (!ta || atTriggerIndex === null) return;

    const cursor = ta.selectionStart;
    const before = value.substring(0, atTriggerIndex);
    const after = value.substring(cursor);
    const insertText = `@${asset.label}`;
    const newValue = before + insertText + after;

    // 计算新 mention
    const newMention: PromptImageMention = {
      id: genMentionId(),
      type: 'image_mention',
      displayText: insertText,
      imageAssetId: asset.id,
      sourceNodeId: asset.sourceNodeId,
      start: atTriggerIndex,
      end: atTriggerIndex + insertText.length,
      role: asset.kind,
      status: 'valid',
      snapshotLabel: asset.label,
      snapshotKind: asset.kind,
      snapshotHash: asset.image.hash,
    };

    // 旧 mentions 中位置在 atTriggerIndex 之后的，整体后移 (insertText.length - keyword.length - 1)
    const lengthDelta = insertText.length - (cursor - atTriggerIndex);
    const adjustedMentions = mentions.map(m => {
      if (m.start !== undefined && m.start >= cursor) {
        return { ...m, start: m.start + lengthDelta, end: (m.end ?? 0) + lengthDelta };
      }
      return m;
    });

    onChange(newValue, [...adjustedMentions, newMention]);
    setShowMenu(false);
    setAtTriggerIndex(null);

    // 光标移到插入文本之后
    setTimeout(() => {
      if (textareaRef.current) {
        const newCursor = atTriggerIndex + insertText.length;
        textareaRef.current.setSelectionRange(newCursor, newCursor);
        textareaRef.current.focus();
      }
    }, 0);
  }, [atTriggerIndex, value, mentions, onChange]);

  // 文本变更
  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newText = e.target.value;
    const newCursor = e.target.selectionStart;
    // 清理掉文本中已经被删除的 mention（displayText 不再存在）
    const cleanedMentions = mentions.filter(m => newText.includes(m.displayText));
    onChange(newText, cleanedMentions);
    onInteraction?.();
    // 关键修复：直接用事件中的 newText/newCursor，不从 ref 读取（受控组件异步问题）
    checkAtTrigger(newText, newCursor);
  };

  // 键盘事件
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (showMenu) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx(i => Math.min(i + 1, filteredAssets.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx(i => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filteredAssets[highlightedIdx]) {
          insertMention(filteredAssets[highlightedIdx]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setShowMenu(false);
        setAtTriggerIndex(null);
      }
    }
  };

  // 关闭菜单的点击外部检测
  useEffect(() => {
    if (!showMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      const ta = textareaRef.current;
      if (ta && !ta.contains(e.target as Node)) {
        // 但允许点击菜单本身（菜单上有自己的 onClick handler）
        const target = e.target as HTMLElement;
        if (!target.closest('[data-mention-menu]')) {
          setShowMenu(false);
          setAtTriggerIndex(null);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showMenu]);

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        className={className}
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onClick={(e) => {
          e.stopPropagation();
          setTimeout(checkAtTrigger, 0);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      />

      {/* @ 弹出菜单 */}
      {showMenu && (
        <div
          data-mention-menu
          className="fixed z-[10000] bg-gray-900 border border-gray-700 rounded-lg shadow-2xl py-1 min-w-[200px] max-h-[280px] overflow-y-auto"
          style={{ top: menuPos.top, left: menuPos.left }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {filteredAssets.length === 0 ? (
            <div className="px-3 py-2 text-[11px] text-gray-500">
              {availableAssets.length === 0 ? '上游无可用图片，请先连接节点' : '无匹配项'}
            </div>
          ) : (
            filteredAssets.map((asset, idx) => {
              const previewUrl = getAssetPreviewUrl(asset);
              return (
                <div
                  key={asset.id}
                  className={`flex items-center gap-2 px-2 py-1.5 cursor-pointer transition-colors ${
                    idx === highlightedIdx ? 'bg-blue-500/20' : 'hover:bg-gray-800'
                  }`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    insertMention(asset);
                  }}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                >
                  {previewUrl ? (
                    <img
                      src={previewUrl}
                      alt={asset.label}
                      className="w-8 h-8 rounded object-cover flex-shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded bg-gray-700 flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] text-white font-bold truncate">@{asset.label}</div>
                    <div className="flex items-center gap-1">
                      <span className={`text-[9px] px-1 py-px rounded ${KIND_COLORS[asset.kind]}`}>
                        {KIND_LABELS[asset.kind]}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
