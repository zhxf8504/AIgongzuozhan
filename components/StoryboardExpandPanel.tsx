import React, { useState, useCallback, useEffect } from 'react';
import { Check, X, AlertCircle } from 'lucide-react';

interface StoryboardExpandPanelProps {
  id: string;
  sourceNodeId: string;
  sourceGridIndex: number; // 1-9
  gridCount: 4 | 9; // 生成的宫格数量
  imageUrl: string; // 新生成的宫格图URL
  prompt: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  scale: number;
  offset: { x: number; y: number };
  onUpdatePosition: (position: { x: number; y: number }) => void;
  onUpdateSize: (size: { width: number; height: number }) => void;
  onDelete: () => void;
  onImageClick: (imageUrl: string) => void; // 点击放大图片
  onGridCellClick: (cellIndex: number) => void; // 递归展开回调（右键触发）
  onStartConnection: (position: { x: number; y: number }) => void; // 开始连线
  onEndConnection: (targetNodeId?: string) => void; // 结束连线
  // v3.2.0 失败处理
  failedCells?: Set<number>; // 可选：外部管理的失败格子集合
  onMarkCellFailed?: (cellIndex: number, prompt: string) => void; // 可选：标记失败回调
}

const StoryboardExpandPanel: React.FC<StoryboardExpandPanelProps> = ({
  id,
  sourceNodeId,
  sourceGridIndex,
  gridCount,
  imageUrl,
  prompt,
  position,
  size,
  scale,
  offset,
  onUpdatePosition,
  onUpdateSize,
  onDelete,
  onImageClick,
  onGridCellClick,
  onStartConnection,
  onEndConnection,
  failedCells: externalFailedCells,
  onMarkCellFailed,
}) => {
  // ===== useRef 保存 scale 和回调,避免闭包问题 =====
  const scaleRef = React.useRef(scale);
  const onUpdatePositionRef = React.useRef(onUpdatePosition);
  const onUpdateSizeRef = React.useRef(onUpdateSize);

  // ===== v3.2.0 失败处理机制 =====
  const [internalFailedCells, setInternalFailedCells] = useState<Set<number>>(new Set());

  // 使用外部传入的 failedCells，如果没有则使用内部状态
  const failedCells = externalFailedCells || internalFailedCells;

  // localStorage 键名生成
  const getFailedPromptKey = (cellIndex: number) => `storyboard-expand-failed-${id}-${cellIndex}`;

  // 保存失败提示词到 localStorage
  const saveFailedPrompt = (cellIndex: number, prompt: string) => {
    localStorage.setItem(getFailedPromptKey(cellIndex), prompt);
  };

  // 读取失败提示词
  const getFailedPrompt = (cellIndex: number): string | null => {
    return localStorage.getItem(getFailedPromptKey(cellIndex));
  };

  // 标记格子为失败
  const markCellAsFailed = (cellIndex: number, prompt: string) => {
    if (onMarkCellFailed) {
      // 如果有外部回调，使用外部回调
      onMarkCellFailed(cellIndex, prompt);
    } else {
      // 否则使用内部状态
      setInternalFailedCells(prev => new Set(prev).add(cellIndex));
    }
    saveFailedPrompt(cellIndex, prompt);
  };

  // 清除格子失败状态
  const clearCellFailure = (cellIndex: number) => {
    if (!externalFailedCells) {
      // 只有在使用内部状态时才清除
      setInternalFailedCells(prev => {
        const newSet = new Set(prev);
        newSet.delete(cellIndex);
        return newSet;
      });
    }
    localStorage.removeItem(getFailedPromptKey(cellIndex));
  };

  // 调试信息：检查imageUrl
  useEffect(() => {
    console.log('🔍 [StoryboardExpandPanel] 组件渲染');
    console.log('   面板ID:', id);
    console.log('   imageUrl长度:', imageUrl?.length || 0);
    console.log('   imageUrl前100字符:', imageUrl?.substring(0, 100) || '(空)');
    console.log('   position:', position, 'size:', size);
    console.log('   scale:', scale, 'offset:', offset);
    console.log('   计算后的位置:', { finalX: position.x * scale + offset.x, finalY: position.y * scale + offset.y });
  }, []);

  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  useEffect(() => {
    onUpdatePositionRef.current = onUpdatePosition;
  }, [onUpdatePosition]);

  useEffect(() => {
    onUpdateSizeRef.current = onUpdateSize;
  }, [onUpdateSize]);

  // ===== 拖拽移动 =====
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = React.useRef({ x: 0, y: 0 });

  const handleTitleMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return; // 只响应左键

    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    };

    const handlePanelMouseMove = (e: MouseEvent) => {
      const newX = e.clientX - dragStartRef.current.x;
      const newY = e.clientY - dragStartRef.current.y;
      onUpdatePositionRef.current({ x: newX, y: newY });
    };

    const handlePanelMouseUp = () => {
      setIsDragging(false);
      window.removeEventListener('mousemove', handlePanelMouseMove);
      window.removeEventListener('mouseup', handlePanelMouseUp);
    };

    window.addEventListener('mousemove', handlePanelMouseMove);
    window.addEventListener('mouseup', handlePanelMouseUp);
  }, [position]);

  // ===== 缩放手柄 =====
  const [isResizing, setIsResizing] = useState(false);
  const resizeStartRef = React.useRef({ x: 0, y: 0, width: 0, height: 0 });

  const handleResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.button !== 0) return;

    setIsResizing(true);
    resizeStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      width: size.width,
      height: size.height,
    };

    const handleResizeMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - resizeStartRef.current.x;
      const deltaY = e.clientY - resizeStartRef.current.y;

      const newWidth = Math.max(200, resizeStartRef.current.width + deltaX); // 与普通节点一致
      const newHeight = Math.max(150, resizeStartRef.current.height + deltaY); // 与普通节点一致

      onUpdateSizeRef.current({ width: newWidth, height: newHeight });
    };

    const handleResizeMouseUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', handleResizeMouseMove);
      window.removeEventListener('mouseup', handleResizeMouseUp);
    };

    window.addEventListener('mousemove', handleResizeMouseMove);
    window.addEventListener('mouseup', handleResizeMouseUp);
  }, [size]);

  // ===== 右键删除 =====
  const handleContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.confirm('确定要删除这个分镜展开面板吗？')) {
      onDelete();
    }
  }, [onDelete]);

  // ===== 宫格图片切割 =====
  const gridCols = gridCount === 4 ? 2 : 3;
  const gridRows = gridCount === 4 ? 2 : 3;

  const renderGridCells = () => {
    // 如果imageUrl为空，显示loading状态
    if (!imageUrl) {
      return (
        <div className="col-span-full flex flex-col items-center justify-center h-full">
          <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-purple-500"></div>
          <div className="mt-4 text-purple-400 text-sm font-bold">图片生成中...</div>
          <div className="mt-2 text-gray-500 text-xs">这可能需要几秒钟</div>
        </div>
      );
    }

    const cells = [];
    for (let row = 0; row < gridRows; row++) {
      for (let col = 0; col < gridCols; col++) {
        const cellIndex = row * gridCols + col + 1; // 1-based index
        cells.push(
          <div
            key={cellIndex}
            className="relative aspect-video rounded overflow-hidden border border-gray-700 hover:ring-2 hover:ring-blue-400 cursor-pointer transition-all group"
            onClick={(e) => {
              e.stopPropagation();
              // 点击放大显示完整图片
              onImageClick(imageUrl);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              // 右键打开递归展开窗口
              onGridCellClick(cellIndex);
            }}
            style={{
              backgroundImage: `url(${imageUrl})`,
              backgroundSize: `${gridCols * 100}% ${gridRows * 100}%`,
              backgroundPosition: `${(col / (gridCols - 1)) * 100}% ${(row / (gridRows - 1)) * 100}%`,
            }}
          >
            {/* 悬停提示 */}
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-all flex items-center justify-center">
              <div className="text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity text-center">
                <div>左键放大</div>
                <div className="text-[10px] text-gray-400 mt-1">右键展开</div>
              </div>
            </div>
            {/* 格子编号 */}
            <div className="absolute bottom-1 left-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
              #{cellIndex}
            </div>

            {/* v3.2.0 失败标记 */}
            {failedCells.has(cellIndex) && (
              <div
                className="absolute inset-0 bg-red-500/80 flex items-center justify-center cursor-pointer"
                title="生成失败，点击重试"
                onClick={(e) => {
                  e.stopPropagation();
                  // 读取失败提示词并触发重试
                  const failedPrompt = getFailedPrompt(cellIndex);
                  console.log(`🔄 重试格子 ${cellIndex}，提示词:`, failedPrompt);
                  // 清除失败状态
                  clearCellFailure(cellIndex);
                  // 触发递归展开（重试）
                  onGridCellClick(cellIndex);
                }}
              >
                <AlertCircle size={24} className="text-white" />
              </div>
            )}
          </div>
        );
      }
    }
    return cells;
  };

  // ===== 使用简单的屏幕绝对坐标（与MaterialPanel相同）=====
  return (
    <div
      className={`absolute bg-gray-900 border-2 border-purple-500/50 rounded-xl shadow-2xl ${
        isDragging || isResizing ? 'pointer-events-auto' : ''
      }`}
      style={{
        position: 'absolute',
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        zIndex: 50,
      }}
      onContextMenu={handleContextMenu}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()} // 阻止滚轮缩放画布
    >
      {/* 左侧输入点 - 蓝色 */}
      <div
        className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-blue-500 hover:bg-blue-400 hover:scale-150 transition-all cursor-crosshair z-10 border-2 border-blue-300"
        title="输入连接点"
        onMouseUp={(e) => {
          e.stopPropagation();
          onEndConnection(id);
        }}
      />

      {/* 右侧输出点 - 绿色 */}
      <div
        className="absolute right-0 top-1/2 translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-green-500 hover:bg-green-400 hover:scale-150 transition-all cursor-crosshair z-10 border-2 border-green-300"
        title="输出连接点"
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          // 计算输出点的屏幕位置
          const connectionPosition = {
            x: position.x + size.width,
            y: position.y + size.height / 2
          };
          onStartConnection(connectionPosition);
        }}
      />

      {/* 标题栏 */}
      <div
        className="h-10 bg-gray-800/80 border-b border-gray-700 flex items-center justify-between px-3 cursor-move"
        onMouseDown={handleTitleMouseDown}
      >
        <div className="flex items-center gap-2">
          <span className="text-purple-400 font-bold text-sm">
            分镜展开 - 第{sourceGridIndex}格
          </span>
        </div>
        <button
          className="text-gray-400 hover:text-white transition-colors"
          onClick={(e) => {
            e.stopPropagation();
            if (window.confirm('确定要删除这个展开面板吗？')) {
              onDelete();
            }
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* 宫格图显示区 */}
      <div
        className="p-3 overflow-auto"
        style={{ height: 'calc(100% - 40px)' }}
        onWheel={(e) => e.stopPropagation()}
      >
        <div
          className={`grid gap-2 ${
            gridCount === 4 ? 'grid-cols-2' : 'grid-cols-3'
          }`}
        >
          {renderGridCells()}
        </div>
      </div>

      {/* 缩放手柄 */}
      <div
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
        onMouseDown={handleResizeMouseDown}
      >
        <div className="absolute bottom-1 right-1 w-2 h-2 bg-purple-500/50 rounded" />
      </div>
    </div>
  );
};

export default StoryboardExpandPanel;
