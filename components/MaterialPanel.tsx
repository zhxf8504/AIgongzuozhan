import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { MaterialItem } from '../types';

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

interface MaterialPanelProps {
  id: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  materials: MaterialItem[];
  videoNodeId: string;
  onUpdateMaterials: (materials: MaterialItem[]) => void;
  onUpdatePosition: (position: { x: number; y: number }) => void;
  onUpdateSize: (size: { width: number; height: number }) => void;
  onDelete: () => void;
  scale: number;
  offset: { x: number; y: number };
}

export const MaterialPanel: React.FC<MaterialPanelProps> = ({
  id,
  position,
  size,
  materials,
  videoNodeId,
  onUpdateMaterials,
  onUpdatePosition,
  onUpdateSize,
  onDelete,
  scale,
  offset
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [draggedItem, setDraggedItem] = useState<string | null>(null);
  const [dragOverItem, setDragOverItem] = useState<string | null>(null);

  // 🚀 性能优化：使用 ref 保存 scale 和回调，避免闭包问题
  const scaleRef = React.useRef(scale);
  const offsetRef = React.useRef(offset);
  const positionRef = React.useRef(position);   // ← 始终跟踪最新 position
  const dragStartRef = React.useRef({ x: 0, y: 0 });
  const dragStartPosRef = React.useRef({ x: 0, y: 0 });
  const sizeRef = React.useRef(size);
  const onUpdatePositionRef = React.useRef(onUpdatePosition);
  const onUpdateSizeRef = React.useRef(onUpdateSize);

  // 同步更新 ref（render 阶段直接赋值，确保 mousedown 拿到最新值）
  scaleRef.current = scale;
  offsetRef.current = offset;
  positionRef.current = position;
  sizeRef.current = size;
  onUpdatePositionRef.current = onUpdatePosition;
  onUpdateSizeRef.current = onUpdateSize;

  // 处理面板拖拽
  const handlePanelMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('.resize-handle') ||
        (e.target as HTMLElement).closest('.material-item')) {
      return;
    }

    e.stopPropagation();
    setIsDragging(true);
    // 使用 positionRef 获取最新位置，避免闭包陈旧值问题
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    dragStartPosRef.current = { x: positionRef.current.x, y: positionRef.current.y };
  };

  // 🚀 使用 useCallback + ref，确保事件监听器稳定
  const handlePanelMouseMove = React.useCallback((e: MouseEvent) => {
    // 增量拖拽：和 NodeCard 相同的方式，不依赖 pan
    const dx = (e.clientX - dragStartRef.current.x) / scaleRef.current;
    const dy = (e.clientY - dragStartRef.current.y) / scaleRef.current;
    onUpdatePositionRef.current({
      x: dragStartPosRef.current.x + dx,
      y: dragStartPosRef.current.y + dy
    });
  }, []);

  const handlePanelMouseUp = React.useCallback(() => {
    setIsDragging(false);
  }, []);

  React.useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handlePanelMouseMove);
      window.addEventListener('mouseup', handlePanelMouseUp);
      return () => {
        window.removeEventListener('mousemove', handlePanelMouseMove);
        window.removeEventListener('mouseup', handlePanelMouseUp);
      };
    }
  }, [isDragging, handlePanelMouseMove, handlePanelMouseUp]); // ← 移除 dragStart 依赖

  // 处理缩放
  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsResizing(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  };

  // 🚀 使用 useCallback + ref，避免闭包问题
  const handleResizeMouseMove = React.useCallback((e: MouseEvent) => {
    const deltaX = (e.clientX - dragStartRef.current.x) / scaleRef.current;
    const deltaY = (e.clientY - dragStartRef.current.y) / scaleRef.current;

    const newWidth = Math.max(300, sizeRef.current.width + deltaX);
    const newHeight = Math.max(200, sizeRef.current.height + deltaY);

    onUpdateSizeRef.current({ width: newWidth, height: newHeight });
    dragStartRef.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleResizeMouseUp = React.useCallback(() => {
    setIsResizing(false);
  }, []);

  React.useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', handleResizeMouseMove);
      window.addEventListener('mouseup', handleResizeMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleResizeMouseMove);
        window.removeEventListener('mouseup', handleResizeMouseUp);
      };
    }
  }, [isResizing, handleResizeMouseMove, handleResizeMouseUp]); // ← 移除 dragStart 和 size 依赖

  // 处理右键菜单
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.confirm('确认删除素材弹窗？')) {
      onDelete();
    }
  };

  // 切换图片选中状态
  const toggleMaterialSelection = (materialId: string) => {
    const updatedMaterials = materials.map(m =>
      m.id === materialId ? { ...m, selected: !m.selected } : m
    );
    onUpdateMaterials(updatedMaterials);
  };

  // 删除图片
  const deleteMaterial = (e: React.MouseEvent, materialId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const updatedMaterials = materials.filter(m => m.id !== materialId);
    onUpdateMaterials(updatedMaterials);
  };

  // 处理图片拖拽排序
  const handleDragStart = (e: React.DragEvent, materialId: string) => {
    e.stopPropagation(); // 阻止事件冒泡到画布
    setDraggedItem(materialId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent, materialId: string) => {
    e.preventDefault();
    e.stopPropagation(); // 阻止事件冒泡到画布
    setDragOverItem(materialId);
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation(); // 阻止事件冒泡到画布

    if (!draggedItem || draggedItem === targetId) {
      setDraggedItem(null);
      setDragOverItem(null);
      return;
    }

    const draggedIndex = materials.findIndex(m => m.id === draggedItem);
    const targetIndex = materials.findIndex(m => m.id === targetId);

    if (draggedIndex === -1 || targetIndex === -1) return;

    const newMaterials = [...materials];
    const [removed] = newMaterials.splice(draggedIndex, 1);
    newMaterials.splice(targetIndex, 0, removed);

    // 更新 order
    const updatedMaterials = newMaterials.map((m, idx) => ({ ...m, order: idx }));
    onUpdateMaterials(updatedMaterials);

    setDraggedItem(null);
    setDragOverItem(null);
  };

  const selectedCount = materials.filter(m => m.selected).length;

  return (
    <div
      style={{
        position: 'absolute',
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        zIndex: 50
      }}
      onMouseDown={handlePanelMouseDown}
      onContextMenu={handleContextMenu}
      className="bg-gray-900 border-2 border-emerald-500/50 rounded-xl shadow-2xl overflow-hidden"
    >
      {/* 标题栏 */}
      <div className="bg-gray-800/80 px-4 py-2 border-b border-gray-700 flex items-center justify-between cursor-move">
        <div className="flex items-center gap-2">
          <div className="text-sm font-bold text-emerald-400">素材管理</div>
          <div className="text-[10px] text-gray-500">
            {selectedCount}/{materials.length} 已选定
          </div>
        </div>
      </div>

      {/* 素材网格 */}
      <div
        className="p-3 overflow-auto"
        style={{ height: 'calc(100% - 40px)' }}
        onWheel={(e) => e.stopPropagation()}
      >
        {materials.length === 0 ? (
          <div className="h-full flex items-center justify-center text-gray-500 text-sm">
            暂无素材
          </div>
        ) : (
          <div
            className="grid grid-cols-2 gap-2"
            onMouseDown={(e) => e.stopPropagation()} // 阻止网格容器的鼠标事件冒泡
          >
            {materials.map((material, idx) => (
              <div
                key={material.id}
                draggable
                onDragStart={(e) => handleDragStart(e, material.id)}
                onDragOver={(e) => handleDragOver(e, material.id)}
                onDrop={(e) => handleDrop(e, material.id)}
                onClick={(e) => {
                  e.stopPropagation(); // 阻止事件冒泡到画布
                  toggleMaterialSelection(material.id);
                }}
                onContextMenu={(e) => deleteMaterial(e, material.id)}
                onMouseDown={(e) => e.stopPropagation()} // 阻止鼠标按下事件冒泡
                className={`
                  material-item relative aspect-video rounded-lg overflow-hidden cursor-pointer
                  transition-all duration-200
                  ${material.selected ? 'ring-2 ring-emerald-500' : 'border border-gray-700'}
                  ${draggedItem === material.id ? 'opacity-50' : ''}
                  ${dragOverItem === material.id ? 'ring-2 ring-blue-400' : ''}
                  hover:ring-2 hover:ring-emerald-400
                `}
              >
                <img
                  src={getOptimizedImageUrl(material.url)}
                  alt={`素材 ${idx + 1}`}
                  className="w-full h-full object-cover"
                  draggable={false}
                />

                {/* 选中标记 */}
                {material.selected && (
                  <div className="absolute top-1 right-1 bg-emerald-500 rounded-full p-1">
                    <Check size={12} className="text-white" />
                  </div>
                )}

                {/* 序号 */}
                <div className="absolute bottom-1 left-1 bg-black/60 text-white text-[10px] px-1.5 py-0.5 rounded">
                  #{idx + 1}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 缩放手柄 */}
      <div
        className="resize-handle absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize"
        onMouseDown={handleResizeMouseDown}
      >
        <div className="absolute bottom-1 right-1 w-2 h-2 bg-emerald-500/50 rounded-sm"></div>
      </div>
    </div>
  );
};
