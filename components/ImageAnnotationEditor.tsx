import React, { useState, useRef, useEffect, useCallback } from 'react';

// 颜色循环
const BOX_COLORS = ['#FF0000', '#00FF00', '#0088FF', '#FFD700', '#FF00FF', '#FF6600', '#00FFFF', '#FF69B4'];
const PATH_COLORS = ['#FF4444', '#44AA44', '#4488FF', '#FFAA00', '#AA00FF', '#FF8800', '#00DDFF', '#FF0088'];

interface PositionBox {
  id: number;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

interface PositionPath {
  startLetter: string; // A, C, E...
  endLetter: string;   // B, D, F...
  points: { x: number; y: number }[]; // start, control, end
  color: string;
}

interface ImageAnnotationEditorProps {
  imageUrl: string;
  existingBoxes?: PositionBox[];
  existingPaths?: PositionPath[];
  onSave: (annotatedImageUrl: string, boxes: PositionBox[], paths: PositionPath[]) => void;
  onClose: () => void;
}

export const ImageAnnotationEditor: React.FC<ImageAnnotationEditorProps> = ({
  imageUrl,
  existingBoxes = [],
  existingPaths = [],
  onSave,
  onClose
}) => {
  const [mode, setMode] = useState<'position' | 'path' | null>(null);
  const [boxes, setBoxes] = useState<PositionBox[]>(existingBoxes);
  const [paths, setPaths] = useState<PositionPath[]>(existingPaths);

  // 定位绘制状态
  const [isDrawingBox, setIsDrawingBox] = useState(false);
  const [boxStart, setBoxStart] = useState<{ x: number; y: number } | null>(null);
  const [boxEnd, setBoxEnd] = useState<{ x: number; y: number } | null>(null);

  // 走位绘制状态
  const [pathStep, setPathStep] = useState<'start' | 'control' | 'end' | null>(null);
  const [pathStart, setPathStart] = useState<{ x: number; y: number } | null>(null);
  const [pathControl, setPathControl] = useState<{ x: number; y: number } | null>(null);
  const [tempPathEnd, setTempPathEnd] = useState<{ x: number; y: number } | null>(null);

  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const [isResizing, setIsResizing] = useState(false);
  const [windowSize, setWindowSize] = useState({ width: 1200, height: 800 });
  const [windowPos, setWindowPos] = useState({ x: 0, y: 0 });
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const dragWinStartRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const centerX = Math.max(0, (window.innerWidth - 1200) / 2);
    const centerY = Math.max(0, (window.innerHeight - 800) / 2);
    setWindowPos({ x: centerX, y: centerY });
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizing) {
        setWindowSize(prev => ({
          width: Math.max(800, prev.width + e.movementX),
          height: Math.max(500, prev.height + e.movementY)
        }));
      }
      if (isDragging) {
        setWindowPos(prev => ({
          x: Math.max(0, dragWinStartRef.current.x + (e.clientX - dragStartRef.current.x)),
          y: Math.max(0, dragWinStartRef.current.y + (e.clientY - dragStartRef.current.y))
        }));
      }
    };
    const handleMouseUp = () => {
      setIsResizing(false);
      setIsDragging(false);
    };
    if (isResizing || isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isResizing, isDragging]);

  const handleDragStart = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    dragWinStartRef.current = { ...windowPos };
  };

  // 将相对坐标转换为原图坐标
  const getRelativeCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = imageSize.width / rect.width;
    const scaleY = imageSize.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  };

  // 绘制全部标注到 Canvas
  const drawAll = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || imageSize.width === 0) return;

    canvas.width = imageSize.width;
    canvas.height = imageSize.height;
    const ctx = canvas.getContext('2d')!;

    // 清空并绘制原图
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, imageSize.width, imageSize.height);

    const fontSize = Math.max(16, Math.min(imageSize.width, imageSize.height) * 0.03);

    // 绘制定位框
    boxes.forEach((box, idx) => {
      ctx.strokeStyle = box.color;
      ctx.lineWidth = Math.max(2, fontSize * 0.25);
      ctx.setLineDash([]);
      ctx.strokeRect(box.x, box.y, box.width, box.height);

      // 绘制标签背景
      const labelText = String(box.id);
      ctx.font = `bold ${fontSize}px Arial`;
      const textMetrics = ctx.measureText(labelText);
      const labelX = box.x - fontSize * 0.3;
      const labelY = box.y - fontSize * 0.2;

      ctx.fillStyle = box.color;
      ctx.fillRect(labelX - 4, labelY - fontSize + 2, textMetrics.width + 8, fontSize + 4);

      // 绘制标签文字
      ctx.fillStyle = '#000000';
      ctx.fillText(labelText, labelX, labelY);
    });

    // 绘制走位路径
    paths.forEach((path) => {
      if (path.points.length < 2) return;

      ctx.strokeStyle = path.color;
      ctx.lineWidth = Math.max(3, fontSize * 0.2);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(path.points[0].x, path.points[0].y);

      if (path.points.length === 3) {
        // 贝塞尔曲线
        ctx.quadraticCurveTo(path.points[1].x, path.points[1].y, path.points[2].x, path.points[2].y);
      } else {
        // 直线
        ctx.lineTo(path.points[1].x, path.points[1].y);
      }
      ctx.stroke();

      ctx.font = `bold ${fontSize}px Arial`;
      const radius = fontSize * 0.8;

      // 起点标记 (A, C, E...)
      ctx.fillStyle = path.color;
      ctx.beginPath();
      ctx.arc(path.points[0].x, path.points[0].y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(path.startLetter, path.points[0].x, path.points[0].y);

      // 终点标记 (B, D, F...)
      ctx.fillStyle = path.color;
      ctx.beginPath();
      ctx.arc(path.points[path.points.length - 1].x, path.points[path.points.length - 1].y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(path.endLetter, path.points[path.points.length - 1].x, path.points[path.points.length - 1].y);

      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
    });
  }, [boxes, paths, imageSize]);

  // 图片加载完成后记录尺寸
  useEffect(() => {
    const img = imageRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
    }
  }, [imageUrl]);

  // 尺寸变化后重绘
  useEffect(() => {
    drawAll();
  }, [drawAll, imageSize]);

  // Canvas 鼠标事件 - 定位模式
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== 'position' && mode !== 'path') return;
    e.preventDefault();
    const coords = getRelativeCoords(e);

    if (mode === 'position') {
      setIsDrawingBox(true);
      setBoxStart(coords);
      setBoxEnd(coords);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode === 'position' && isDrawingBox && boxStart) {
      setBoxEnd(getRelativeCoords(e));
    }
  };

  const handleCanvasMouseUp = () => {
    if (mode === 'position' && isDrawingBox && boxStart && boxEnd) {
      // 计算框的位置和大小
      const x = Math.min(boxStart.x, boxEnd.x);
      const y = Math.min(boxStart.y, boxEnd.y);
      const width = Math.abs(boxEnd.x - boxStart.x);
      const height = Math.abs(boxEnd.y - boxStart.y);

      // 忽略太小的框
      if (width > 10 && height > 10) {
        const newBox: PositionBox = {
          id: boxes.length + 1,
          x, y, width, height,
          color: BOX_COLORS[boxes.length % BOX_COLORS.length]
        };
        setBoxes(prev => [...prev, newBox]);
      }

      setIsDrawingBox(false);
      setBoxStart(null);
      setBoxEnd(null);
    }
  };

  // Canvas 鼠标事件 - 走位模式
  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (mode !== 'path') return;
    const coords = getRelativeCoords(e);

    if (pathStep === 'start' || !pathStep) {
      setPathStart(coords);
      setPathStep('control');
    } else if (pathStep === 'control') {
      setPathControl(coords);
      setPathStep('end');
    } else if (pathStep === 'end') {
      if (pathStart) {
        const points = pathControl
          ? [pathStart, pathControl, coords]
          : [pathStart, coords];

        const pathIndex = paths.length;
        const startLetter = String.fromCharCode(65 + pathIndex * 2); // A, C, E...
        const endLetter = String.fromCharCode(65 + pathIndex * 2 + 1); // B, D, F...

        const newPath: PositionPath = {
          startLetter,
          endLetter,
          points,
          color: PATH_COLORS[pathIndex % PATH_COLORS.length]
        };
        setPaths(prev => [...prev, newPath]);
      }

      setPathStart(null);
      setPathControl(null);
      setPathStep('start');
    }
  };

  // 保存标注
  const handleSave = async () => {
    setIsUploading(true);
    setUploadProgress('正在生成标注图片...');

    try {
      const canvas = document.createElement('canvas');

      // 限制导出尺寸，最大 1920px 宽度，加快上传速度
      const MAX_EXPORT_SIZE = 1920;
      let exportWidth = imageSize.width;
      let exportHeight = imageSize.height;

      if (exportWidth > MAX_EXPORT_SIZE) {
        const scale = MAX_EXPORT_SIZE / exportWidth;
        exportWidth = MAX_EXPORT_SIZE;
        exportHeight = Math.round(exportHeight * scale);
      }

      canvas.width = exportWidth;
      canvas.height = exportHeight;
      const ctx = canvas.getContext('2d')!;

      // 绘制原图（缩放）
      const img = imageRef.current!;
      ctx.drawImage(img, 0, 0, exportWidth, exportHeight);

      // 缩放标注绘制参数
      const scaleRatio = exportWidth / imageSize.width;
      const fontSize = Math.max(12, Math.min(exportWidth, exportHeight) * 0.03);

      // 绘制定位框
      boxes.forEach(box => {
        ctx.strokeStyle = box.color;
        ctx.lineWidth = Math.max(2, fontSize * 0.25);
        ctx.setLineDash([]);
        ctx.strokeRect(box.x * scaleRatio, box.y * scaleRatio, box.width * scaleRatio, box.height * scaleRatio);

        const labelText = String(box.id);
        ctx.font = `bold ${fontSize}px Arial`;
        const textMetrics = ctx.measureText(labelText);
        const labelX = box.x * scaleRatio - fontSize * 0.3;
        const labelY = box.y * scaleRatio - fontSize * 0.2;

        ctx.fillStyle = box.color;
        ctx.fillRect(labelX - 4, labelY - fontSize + 2, textMetrics.width + 8, fontSize + 4);

        ctx.fillStyle = '#000000';
        ctx.fillText(labelText, labelX, labelY);
      });

      // 绘制走位路径
      paths.forEach(path => {
        if (path.points.length < 2) return;

        ctx.strokeStyle = path.color;
        ctx.lineWidth = Math.max(3, fontSize * 0.2);
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(path.points[0].x * scaleRatio, path.points[0].y * scaleRatio);

        if (path.points.length === 3) {
          ctx.quadraticCurveTo(path.points[1].x * scaleRatio, path.points[1].y * scaleRatio, path.points[2].x * scaleRatio, path.points[2].y * scaleRatio);
        } else {
          ctx.lineTo(path.points[1].x * scaleRatio, path.points[1].y * scaleRatio);
        }
        ctx.stroke();

        ctx.font = `bold ${fontSize}px Arial`;
        const radius = fontSize * 0.8;

        // 起点标记
        ctx.fillStyle = path.color;
        ctx.beginPath();
        ctx.arc(path.points[0].x * scaleRatio, path.points[0].y * scaleRatio, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(path.startLetter, path.points[0].x * scaleRatio, path.points[0].y * scaleRatio);

        // 终点标记
        ctx.fillStyle = path.color;
        ctx.beginPath();
        ctx.arc(path.points[path.points.length - 1].x * scaleRatio, path.points[path.points.length - 1].y * scaleRatio, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(path.endLetter, path.points[path.points.length - 1].x * scaleRatio, path.points[path.points.length - 1].y * scaleRatio);

        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      });

      // 导出 JPEG（质量 0.8），大幅减小文件大小
      const base64 = canvas.toDataURL('image/jpeg', 0.8);
      setUploadProgress('正在上传到服务器...');

      // 上传到服务器
      const response = await fetch('/api/upload/base64', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64 })
      });

      if (!response.ok) {
        throw new Error('上传失败');
      }

      const data = await response.json();
      const uploadedUrl = data.data?.url || data.url || data.path;

      if (!uploadedUrl) {
        throw new Error('服务器未返回图片地址');
      }

      onSave(uploadedUrl, boxes, paths);
    } catch (error) {
      console.error('保存标注失败:', error);
      setUploadProgress('上传失败，请重试');
      setTimeout(() => setUploadProgress(''), 3000);
    } finally {
      setIsUploading(false);
    }
  };

  // 删除最后一个标注
  const handleUndo = () => {
    if (mode === 'position' && boxes.length > 0) {
      setBoxes(prev => prev.slice(0, -1));
    } else if (mode === 'path' && paths.length > 0) {
      setPaths(prev => prev.slice(0, -1));
      setPathStep('start');
    }
  };

  // 清除所有标注
  const handleClear = () => {
    if (mode === 'position') {
      setBoxes([]);
    } else if (mode === 'path') {
      setPaths([]);
      setPathStep('start');
    }
  };

  return (
    <>
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/50 z-[20000]"
        onClick={onClose}
      />
      {/* 可拖拽可调整大小的窗口 */}
      <div
        className="fixed z-[20001] bg-gray-900/98 backdrop-blur-md rounded-xl shadow-2xl border border-gray-700 flex flex-col overflow-hidden"
        style={{
          left: windowPos.x,
          top: windowPos.y,
          width: windowSize.width,
          height: windowSize.height,
          minWidth: 800,
          minHeight: 500
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶部标题栏（可拖拽） */}
        <div
          className="flex items-center justify-between px-4 py-3 bg-gray-800/90 border-b border-gray-700 cursor-move select-none"
          onMouseDown={handleDragStart}
        >
          <div className="flex items-center gap-3">
            <h2 className="text-white text-base font-bold">图片标注编辑器</h2>
            <span className="text-gray-500 text-xs">拖拽标题栏移动窗口</span>
          </div>
          <div className="flex items-center gap-2">
            {isUploading ? (
              <span className="text-yellow-400 text-sm">{uploadProgress}</span>
            ) : (
              <>
                <button onClick={handleUndo} className="px-2 py-1.5 bg-gray-700 text-gray-400 rounded text-xs hover:bg-gray-600 transition-all" disabled={boxes.length === 0 && paths.length === 0}>撤销</button>
                <button onClick={handleClear} className="px-2 py-1.5 bg-gray-700 text-gray-400 rounded text-xs hover:bg-gray-600 transition-all" disabled={boxes.length === 0 && paths.length === 0}>清除</button>
                <button onClick={handleSave} className="px-3 py-1.5 bg-green-500 text-white rounded text-xs font-bold hover:bg-green-600 transition-all">保存</button>
                <button onClick={onClose} className="px-2 py-1.5 bg-gray-700 text-gray-400 rounded text-xs hover:bg-gray-600 transition-all">✕</button>
              </>
            )}
          </div>
        </div>

        {/* 工具栏 */}
        <div className="flex items-center gap-2 px-4 py-2 bg-gray-800/60 border-b border-gray-700">
          <button
            onClick={() => { setMode('position'); setPathStep('start'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'position' ? 'bg-red-500 text-white shadow-lg shadow-red-500/30' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
          >
            定位模式
          </button>
          <button
            onClick={() => { setMode('path'); setPathStep('start'); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'path' ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/30' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
          >
            走位模式
          </button>
        </div>

        {/* 主编辑区域 */}
        <div className="flex-1 flex overflow-hidden">
          {/* 图片画布区域 */}
          <div className="flex-1 flex items-center justify-center p-3 overflow-hidden" ref={containerRef}>
            <div className="relative max-w-full max-h-full">
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Annotate"
                className="max-w-full max-h-[calc(100vh-300px)] object-contain select-none"
                draggable={false}
                crossOrigin="anonymous"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  setImageSize({ width: img.naturalWidth, height: img.naturalHeight });
                }}
              />
              <canvas
                ref={canvasRef}
                className={`absolute inset-0 w-full h-full ${mode ? 'cursor-crosshair' : ''}`}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onClick={handleCanvasClick}
              />
            </div>
          </div>

          {/* 右侧标注列表面板 */}
          <div className="w-56 bg-gray-800/80 border-l border-gray-700 overflow-y-auto p-3">
            <div className="mb-3">
              <h3 className="text-red-400 text-xs font-bold mb-1.5">定位框 ({boxes.length})</h3>
              {boxes.map(box => (
                <div key={box.id} className="flex items-center gap-1.5 mb-1 bg-gray-700/50 rounded px-2 py-1">
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: box.color }}>{box.id}</span>
                  <span className="text-gray-400 text-[10px]">({Math.round(box.x)}, {Math.round(box.y)})</span>
                </div>
              ))}
              {boxes.length === 0 && <p className="text-gray-600 text-[10px]">点击"定位模式"后在图片上拖拽画框</p>}
            </div>
            <div>
              <h3 className="text-blue-400 text-xs font-bold mb-1.5">走位路径 ({paths.length})</h3>
              {paths.map(path => (
                <div key={`${path.startLetter}-${path.endLetter}`} className="flex items-center gap-1.5 mb-1 bg-gray-700/50 rounded px-2 py-1">
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: path.color }}>{path.startLetter}</span>
                  <span className="text-gray-500 text-[10px]">→</span>
                  <span className="w-5 h-5 rounded-full flex items-center justify-center text-white text-[10px] font-bold" style={{ backgroundColor: path.color }}>{path.endLetter}</span>
                  <span className="text-gray-400 text-[10px]">{path.points.length === 3 ? '曲线' : '直线'}</span>
                </div>
              ))}
              {paths.length === 0 && <p className="text-gray-600 text-[10px]">点击"走位模式"后三次点击创建路径</p>}
            </div>
          </div>
        </div>

        {/* 底部操作提示 */}
        {mode && (
          <div className="px-4 py-2 bg-gray-800/80 border-t border-gray-700">
            <p className="text-gray-400 text-xs">
              {mode === 'position' && <>定位模式：<span className="text-red-400">拖拽鼠标绘制矩形框</span>，每个框自动编号和着色</>}
              {mode === 'path' && (<>走位模式：{pathStep === 'start' && <span className="text-blue-400">点击确定起点</span>}{pathStep === 'control' && <span className="text-blue-400">点击确定曲线控制点</span>}{pathStep === 'end' && <span className="text-blue-400">点击确定终点</span>}</>)}
            </p>
          </div>
        )}

        {/* 右下角调整大小手柄 */}
        <div
          className="absolute bottom-0 right-0 w-5 h-5 cursor-se-resize z-10"
          onMouseDown={() => setIsResizing(true)}
          style={{
            background: 'linear-gradient(135deg, transparent 50%, #666 50%, #666 60%, transparent 60%, transparent 70%, #666 70%, #666 80%, transparent 80%)'
          }}
        />
      </div>
    </>
  );
};
