import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { NodeData, NodeType, StyleType, EngineType, VideoGenerationMode, MaterialItem, Connection } from '../types';
import {
  X,
  Settings2,
  Zap,
  RefreshCw,
  ChevronRight,
  Maximize2,
  Trash2,
  MoreVertical,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Image as ImageIcon,
  ExternalLink,
  BookmarkPlus,
  Bookmark,
  Upload,
  Film,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Copy
} from 'lucide-react';
import { analyzeScript, generateImagePrompt, generateImage, optimizePrompt, generateBlendPrompt, generateBlendImage, generateDirectorPrompt, generateDirectorImage, generateStoryboardPrompt, generateStoryboardImage, upscaleImage, uploadImage, generateVideoPrompt, generateVideo } from '../services/geminiService';
import { STYLES, ENGINES, CAMERA_ANGLES, SHOT_SIZES, ANGLE_EN_MAP, SHOT_SIZE_EN_MAP, IMAGE_MODELS, VIDEO_MODELS, VIDEO_MODES, MODEL_MODE_SUPPORT, CAMERA_MOVEMENTS } from '../constants';
import { base64ToBlobUrl, revokeBlobUrl, isBase64Image } from '../utils/imageUtils';
import { taskQueue } from '../services/queue/TaskQueueManager';
import { DetailRefineNodeWrapper } from './DetailRefineNodeWrapper';

interface MaterialPanelData {
  id: string;
  videoNodeId: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  materials: MaterialItem[];
}

interface PromptTemplate {
  id: string;
  name: string;
  category: NodeType;
  content: string;
  createdAt: number;
}

interface NodeCardProps {
  node: NodeData;
  isSelected: boolean;
  onSelect: () => void;
  onUpdatePosition: (x: number, y: number) => void;
  onUpdateSize: (width: number, height: number) => void;
  onUpdateContent: (content: any) => void;
  onRemove: () => void;
  onConnect: (targetId: string) => void;
  onStartConnection: (position: { x: number; y: number }) => void;
  onEndConnection: () => void;
  allNodes: NodeData[];
  connections: Connection[]; // ✨ 新增：所有连接数据，用于获取 imageIndex
  onConsumePoints: (amount: number, description?: string) => Promise<boolean>;
  onBatchAddNodes?: (characters: any[], scenes: any[], basePos: {x: number, y: number}) => void;
  onContextMenu: (e: React.MouseEvent, nodeId: string) => void;
  onImageClick: (imageUrl: string) => void;
  onSaveTemplate: (name: string, category: NodeType, content: string) => void;
  templates: PromptTemplate[];
  scale: number;
  materialPanels?: Map<string, MaterialPanelData>;
  // v3.0.5 分镜展开面板创建回调（返回panelId）
  onCreateExpandPanel?: (sourceNodeId: string, sourceGridIndex: number, gridCount: 4 | 9, imageUrl: string, prompt: string) => string;
  // v3.0.5 更新展开面板图片回调（用于异步生成）
  onUpdateExpandPanelImage?: (panelId: string, imageUrl: string) => void;
}

// 防抖 Hook
function useDebounce<T extends (...args: any[]) => any>(callback: T, delay: number) {
  const timeoutRef = useRef<NodeJS.Timeout>();

  return useCallback((...args: Parameters<T>) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => {
      callback(...args);
    }, delay);
  }, [callback, delay]);
}

// 样式常量
const FORM_STYLES = {
  label: "text-[9px] text-gray-500 font-black uppercase tracking-wider",
  input: "bg-gray-900 border border-gray-800 rounded px-2 py-1.5 text-xs text-gray-200 outline-none focus:border-gray-600",
  select: "bg-gray-900 border border-gray-800 rounded px-2 py-1.5 text-xs text-gray-300 outline-none focus:border-gray-600 appearance-none",
  textarea: "w-full bg-gray-900 border border-gray-800 rounded-lg p-2 text-xs leading-relaxed focus:outline-none resize-none",
  fieldWrapper: "flex flex-col gap-1",
} as const;

// 编辑提示词按钮组件（移到外部避免闭包问题）
const EditPromptButton: React.FC<{
  size?: 'normal' | 'small';
  onClick: () => void;
}> = ({ size = 'normal', onClick }) => {
  return (
    <button
      onClick={(e) => {
        console.log('EditPromptButton 被点击');
        e.stopPropagation();
        e.preventDefault();
        onClick();
      }}
      onMouseDown={(e) => {
        console.log('EditPromptButton mousedown');
        // e.stopPropagation(); // 暂时去掉，测试是否影响
      }}
      className={`w-full flex items-center justify-center gap-2 bg-blue-600/20 text-blue-400 border border-blue-500/40 rounded-lg font-bold hover:bg-blue-600/30 hover:border-blue-500 transition-all ${
        size === 'small' ? 'px-3 py-1.5 text-[10px]' : 'px-4 py-2 text-xs'
      }`}
      style={{ pointerEvents: 'auto', cursor: 'pointer', zIndex: 1000 }}
    >
      <svg className={size === 'small' ? 'w-3 h-3' : 'w-4 h-4'} fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
      </svg>
      编辑提示词
    </button>
  );
};

// ========== 子组件定义 ==========

// 模板按钮组件
const TemplateButtons: React.FC<{
  onLoadTemplate: () => void;
  onSaveTemplate: () => void;
}> = ({ onLoadTemplate, onSaveTemplate }) => (
  <div className="flex gap-1">
    <button
      onClick={onLoadTemplate}
      className="p-1 hover:bg-gray-800 rounded text-gray-500 hover:text-blue-400 transition-all"
      title="加载模板"
    >
      <Bookmark size={12} />
    </button>
    <button
      onClick={onSaveTemplate}
      className="p-1 hover:bg-gray-800 rounded text-gray-500 hover:text-green-400 transition-all"
      title="保存为模板"
    >
      <BookmarkPlus size={12} />
    </button>
  </div>
);

// 生成按钮组件
const GenerateButton: React.FC<{
  label: string;
  disabled?: boolean;
  onClick: () => void;
  nodeColor: string;
}> = ({ label, disabled = false, onClick, nodeColor }) => (
  <button
    disabled={disabled}
    onClick={(e) => {
      console.log('GenerateButton 被点击, label:', label, 'disabled:', disabled);
      e.stopPropagation();
      if (!disabled) {
        onClick();
      }
    }}
    className={`w-full flex items-center justify-center gap-2 px-6 py-2 rounded-full text-xs font-black uppercase tracking-widest transition-all active:scale-95 shadow-lg ${
      disabled
        ? 'bg-gray-800 text-gray-500 cursor-not-allowed'
        : `bg-${nodeColor}-600/20 text-${nodeColor}-400 border border-${nodeColor}-500/40 hover:bg-${nodeColor}-600/30 hover:border-${nodeColor}-500`
    }`}
  >
    {disabled ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
    {label}
  </button>
);

// 进度指示器组件（方案B-P1优先级2）
const ProgressIndicator: React.FC<{
  progressInfo?: {
    stage: 'submitting' | 'queued' | 'processing' | 'finalizing';
    progress: number;
    elapsedTime: number;
    estimatedTime?: number;
    stageDescription?: string;
  };
  defaultMessage: string;
  color?: string;
}> = ({ progressInfo, defaultMessage, color = 'blue' }) => {
  // 阶段描述映射
  const stageDescriptions = {
    submitting: '正在提交任务...',
    queued: '任务已进入队列，等待处理...',
    processing: '正在生成中...',
    finalizing: '正在收尾，即将完成...'
  };

  const displayMessage = progressInfo?.stageDescription ||
    (progressInfo ? stageDescriptions[progressInfo.stage] : defaultMessage);

  return (
    <div className="flex flex-col items-center gap-3">
      <Loader2 className={`animate-spin text-${color}-500 w-8 h-8`} />
      <div className="flex flex-col items-center gap-1">
        <span className="text-xs font-bold text-white uppercase tracking-widest">
          {displayMessage}
        </span>

        {progressInfo && (
          <>
            {/* 已等待时间 */}
            <span className="text-[10px] text-gray-400">
              已等待 {progressInfo.elapsedTime} 秒
            </span>

            {/* 预估剩余时间 */}
            {progressInfo.estimatedTime !== undefined && (
              <span className="text-[10px] text-gray-500">
                预计还需 {progressInfo.estimatedTime} 秒
              </span>
            )}

            {/* 进度条 */}
            {progressInfo.progress > 0 && (
              <div className="w-32 h-1.5 bg-gray-800 rounded-full overflow-hidden mt-1">
                <div
                  className={`h-full bg-${color}-500 transition-all duration-300`}
                  style={{ width: `${progressInfo.progress}%` }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

const NodeCard: React.FC<NodeCardProps> = ({
  node,
  isSelected,
  onSelect,
  onUpdatePosition,
  onUpdateSize,
  onUpdateContent,
  onRemove,
  onConnect,
  onStartConnection,
  onEndConnection,
  allNodes,
  connections, // ✨ 新增：连接数据
  onConsumePoints,
  onBatchAddNodes,
  onContextMenu,
  onImageClick,
  onSaveTemplate,
  templates,
  scale,
  materialPanels,
  onCreateExpandPanel, // v3.0.5
  onUpdateExpandPanelImage // v3.0.5 异步更新图片
}) => {
  // 防抖包装 onUpdateContent（300ms延迟）
  const debouncedUpdateContent = useDebounce(onUpdateContent, 300);

  const [isDragging, setIsDragging] = useState(false);
  const [startMousePos, setStartMousePos] = useState({ x: 0, y: 0 });
  const [startNodePos, setStartNodePos] = useState({ x: 0, y: 0 });

  // 缩放相关状态
  const [isResizing, setIsResizing] = useState(false);
  const [startSize, setStartSize] = useState({ width: 320, height: 200 });
  const [nodeSize, setNodeSize] = useState(node.size || { width: 320, height: 200 });

  // 节点容器 ref，用于获取实际高度
  const nodeRef = useRef<HTMLDivElement>(null);
  const paramsRef = useRef<HTMLDivElement>(null);

  // ========== v3.2.0 任务队列统计状态 ==========
  const [taskStats, setTaskStats] = useState<{ queued: number; running: number } | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // ========== 使用 ref 保存回调函数和 scale，防止监听器泄漏 ==========
  const onUpdatePositionRef = useRef(onUpdatePosition);
  const onUpdateSizeRef = useRef(onUpdateSize);
  const scaleRef = useRef(scale);

  // 每次渲染更新 ref，确保闭包内使用的是最新值
  useEffect(() => {
    onUpdatePositionRef.current = onUpdatePosition;
    onUpdateSizeRef.current = onUpdateSize;
    scaleRef.current = scale;
  });

  // 悬停式参数编辑状态 - 改为手动控制
  const [showParams, setShowParams] = useState(false);
  const [hasInteraction, setHasInteraction] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [optimizationTip, setOptimizationTip] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // 进度反馈系统（方案B-P1优先级2）- 自动更新已等待时间
  useEffect(() => {
    if (isProcessing && node.progressInfo?.startTime) {
      const timer = setInterval(() => {
        const elapsedSeconds = Math.floor((Date.now() - (node.progressInfo!.startTime!)) / 1000);

        // 更新已等待时间
        onUpdateContent({
          ...node.content,
          progressInfo: {
            ...node.progressInfo!,
            elapsedTime: elapsedSeconds
          }
        });
      }, 1000); // 每秒更新一次

      return () => clearInterval(timer);
    }
  }, [isProcessing, node.progressInfo?.startTime]);

  // ========== v3.2.0 定期更新任务统计（仅分镜节点）==========
  useEffect(() => {
    if (node.type !== NodeType.STORYBOARD) return;

    const updateTaskStats = () => {
      const stats = taskQueue.getNodeStats(node.id);
      if (stats && (stats.queued > 0 || stats.running > 0)) {
        setTaskStats({ queued: stats.queued, running: stats.running });
      } else {
        setTaskStats(null); // 无任务时隐藏角标
      }
    };

    // 立即更新一次
    updateTaskStats();

    // 每 2 秒更新一次
    const timer = setInterval(updateTaskStats, 2000);

    return () => clearInterval(timer);
  }, [node.id, node.type]);

  // 模板管理状态
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [showLoadTemplate, setShowLoadTemplate] = useState(false);

  // 拖拽排序状态
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Blob URL 管理（用于清理内存 + 缓存）
  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());

  // 优化图片 URL（将 base64 转为 blob URL，带缓存）
  const getOptimizedImageUrl = useCallback((url: string | null | undefined): string => {
    if (!url) return '';

    // 如果已经是 http/https/blob URL，直接返回
    if (!isBase64Image(url)) {
      return url;
    }

    // 检查缓存
    if (blobUrlCacheRef.current.has(url)) {
      return blobUrlCacheRef.current.get(url)!;
    }

    // 转换为 blob URL 并缓存
    const blobUrl = base64ToBlobUrl(url);
    if (blobUrl.startsWith('blob:')) {
      blobUrlCacheRef.current.set(url, blobUrl);
    }

    return blobUrl;
  }, []);

  // 组件卸载时清理所有 blob URL
  useEffect(() => {
    return () => {
      blobUrlCacheRef.current.forEach(blobUrl => {
        revokeBlobUrl(blobUrl);
      });
      blobUrlCacheRef.current.clear();
    };
  }, []);

  // 拖拽排序处理函数
  const handleDragStart = (e: React.DragEvent, index: number) => {
    e.stopPropagation(); // 阻止事件冒泡
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation(); // 阻止事件冒泡
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    e.stopPropagation(); // 阻止事件冒泡

    if (draggedIndex === null || draggedIndex === dropIndex) {
      setDraggedIndex(null);
      return;
    }

    // 获取当前的图片顺序
    const imageOrder = node.content.imageOrder || Array.from({ length: previewImages.length }, (_, i) => i);

    // 重新排列顺序
    const newOrder = [...imageOrder];
    const draggedItem = newOrder[draggedIndex];
    newOrder.splice(draggedIndex, 1);
    newOrder.splice(dropIndex, 0, draggedItem);

    // 保存新的顺序到节点数据
    onUpdateContent({ imageOrder: newOrder });
    setDraggedIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  // ========== v3.2.0 取消节点所有任务 ==========
  const handleCancelTasks = () => {
    setIsCancelling(true);
    const cancelledCount = taskQueue.cancelNodeTasks(node.id);
    console.log(`🗑️ 已取消节点 ${node.id} 的 ${cancelledCount} 个任务`);

    // 1秒后重置取消状态
    setTimeout(() => {
      setIsCancelling(false);
      setTaskStats(null);
    }, 1000);
  };

  // 提示词编辑窗口状态
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState('');
  const [upstreamPrompts, setUpstreamPrompts] = useState<Array<{ nodeName: string; prompt: string }>>([]);

  // v3.0.5 分镜展开模式状态
  const [expandGridCellIndex, setExpandGridCellIndex] = useState<number | null>(null);
  const [expandGridCount, setExpandGridCount] = useState<4 | 9>(9);

  // ESC键关闭提示词编辑窗口
  useEffect(() => {
    const handleEscKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showPromptEditor) {
        setShowPromptEditor(false);
      }
    };

    if (showPromptEditor) {
      window.addEventListener('keydown', handleEscKey);
    }

    return () => {
      window.removeEventListener('keydown', handleEscKey);
    };
  }, [showPromptEditor]);

  // 打开提示词编辑窗口
  const handleOpenPromptEditor = () => {
    console.log('打开提示词编辑窗口, 节点类型:', node.type);

    // 获取上游节点的提示词
    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
    const upstreamPromptsList: Array<{ nodeName: string; prompt: string }> = [];

    upstreamNodes.forEach(upstreamNode => {
      const prompt = upstreamNode.content.prompt || '';
      if (prompt) {
        const nodeName = upstreamNode.content.name ||
                        (upstreamNode.type === NodeType.CHARACTER ? '角色' :
                         upstreamNode.type === NodeType.SCENE ? '场景' :
                         upstreamNode.type === NodeType.BLEND ? '溶图' :
                         upstreamNode.type === NodeType.DIRECTOR ? '导演工作台' :
                         upstreamNode.type === NodeType.STORYBOARD ? '分镜' : '节点');
        upstreamPromptsList.push({
          nodeName: nodeName,
          prompt: prompt
        });
      }
    });

    setUpstreamPrompts(upstreamPromptsList);

    // 根据节点类型获取当前提示词
    let currentPrompt = '';
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.BLEND || node.type === NodeType.DIRECTOR || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
      // 这些节点编辑生成后的完整提示词
      currentPrompt = node.content.prompt || '';
    }
    console.log('当前提示词:', currentPrompt);
    console.log('上游提示词:', upstreamPromptsList);
    setEditingPrompt(currentPrompt);
    setShowPromptEditor(true);
    console.log('提示词编辑窗口应该已打开');
  };

  // 保存提示词编辑
  const handleSavePrompt = async () => {
    console.log('保存提示词, 节点类型:', node.type, '提示词内容:', editingPrompt);

    // v3.0.5 分镜展开模式处理（异步生成模式）
    if (expandGridCellIndex !== null && onCreateExpandPanel && onUpdateExpandPanelImage) {
      console.log('触发分镜展开模式, 格子:', expandGridCellIndex, '宫格数:', expandGridCount);

      try {
        // 扣除点数
        const success = await onConsumePoints(10, `分镜展开第${expandGridCellIndex}格`);
        if (!success) {
          setShowPromptEditor(false);
          setExpandGridCellIndex(null);
          return;
        }

        // 获取当前分镜节点的完整图片
        const fullStoryboardImage = node.content.image;
        if (!fullStoryboardImage) {
          alert('分镜节点还没有生成图片,无法展开');
          setShowPromptEditor(false);
          setExpandGridCellIndex(null);
          return;
        }

        // ✅ 立即创建展开面板（图片URL为空字符串，显示loading）
        const panelId = onCreateExpandPanel(
          node.id,
          expandGridCellIndex,
          expandGridCount,
          '', // ✅ 空字符串表示loading状态
          editingPrompt
        );

        console.log('✅ 展开面板已创建（loading状态）, panelId:', panelId);

        // ✅ 立即关闭编辑窗口
        setExpandGridCellIndex(null);
        setExpandGridCount(9);
        setShowPromptEditor(false);

        // ✅ 异步生成图片
        (async () => {
          try {
            console.log('🔄 开始异步生成图片...');

            // ✂️ 从完整分镜图中切割出单个格子的图片
            const { cropGridCell } = await import('../utils/imageCrop');

            // 原始分镜图默认为9宫格（3x3）
            const gridCols = 3;
            const gridRows = 3;

            console.log('🔍 切割参数:', {
              格子索引: expandGridCellIndex,
              原始宫格: `${gridCols}x${gridRows}`
            });

            // 切割出单个格子的图片
            const singleCellImage = await cropGridCell(
              fullStoryboardImage,
              expandGridCellIndex,
              gridCols,
              gridRows
            );

            console.log('✅ 单格图片已切割, 大小:', singleCellImage.length, '字符');

            // 构建完整的提示词，包含宫格数量信息和一致性要求
            const fullPrompt = `请根据参考图生成${expandGridCount}宫格图片（${expandGridCount === 4 ? '2x2' : '3x3'}），每个格子展示不同的角度或场景。

【重要】人物严格一致性，严格参照参考图进行生成。确保所有格子中的人物外观、服装、特征完全一致。

用户提示词：${editingPrompt}`;

            console.log('🎨 调用AI生成宫格图:', {
              宫格数: expandGridCount,
              提示词长度: fullPrompt.length,
              参考图大小: singleCellImage.length,
              模型: node.content.model || 'gemini-3-pro-image-preview'
            });

            // 使用切割后的单张图片作为参考图生成新的宫格图
            const model = node.content.model || 'gemini-3-pro-image-preview';
            const expandedImage = await generateStoryboardImage(
              fullPrompt, // ✅ 使用完整提示词，明确告知宫格数量
              singleCellImage, // ✅ 使用切割后的单张图片
              node.content.aspectRatio || '16:9',
              model
            );

            console.log('🖼️ AI生成完成:', {
              成功: !!expandedImage,
              图片大小: expandedImage?.length || 0
            });

            if (expandedImage) {
              // ✅ 异步更新展开面板的图片
              onUpdateExpandPanelImage(panelId, expandedImage);
              console.log('✅ 展开面板图片已更新');
            } else {
              console.error('❌ AI生成失败，图片为空');
              alert('图片生成失败，请重试');
            }
          } catch (asyncError) {
            console.error('异步生成图片失败:', asyncError);
            alert('图片生成失败,请重试');
          }
        })(); // 立即执行异步函数

      } catch (error) {
        console.error('分镜展开失败:', error);
        alert('分镜展开失败,请重试');
        setExpandGridCellIndex(null);
      }
      return;
    }

    // 普通模式:保存提示词
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.BLEND || node.type === NodeType.DIRECTOR || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
      onUpdateContent({ prompt: editingPrompt });
    }
    setShowPromptEditor(false);
    console.log('提示词已保存并关闭编辑窗口');
  };

  // 处理文件上传（用于剧本节点）
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 检查文件类型
    if (!file.name.endsWith('.txt')) {
      alert('请上传.txt格式的文本文件');
      return;
    }

    // 读取文件内容
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      onUpdateContent({ text });
    };
    reader.onerror = () => {
      alert('文件读取失败，请重试');
    };
    reader.readAsText(file, 'UTF-8');

    // 重置文件输入，允许重复上传同一文件
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // 保存提示词为模板
  const handleSaveTemplate = () => {
    if (!templateName.trim()) {
      alert('请输入模板名称');
      return;
    }

    // 根据节点类型获取提示词内容
    let content = '';
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE) {
      content = node.content.prompt || '';
    } else if (node.type === NodeType.BLEND || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
      content = node.content.userNote || '';
    } else if (node.type === NodeType.DIRECTOR) {
      content = node.content.prompt || '';
    }

    if (!content.trim()) {
      alert('提示词内容为空，无法保存模板');
      return;
    }

    onSaveTemplate(templateName, node.type, content);
    setTemplateName('');
    setShowSaveTemplate(false);
    alert('模板已保存');
  };

  // 加载模板
  const handleLoadTemplate = (templateId: string) => {
    const template = templates.find(t => t.id === templateId);
    if (!template) return;

    // 根据节点类型设置提示词内容
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE) {
      onUpdateContent({ prompt: template.content });
    } else if (node.type === NodeType.BLEND || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
      onUpdateContent({ userNote: template.content });
    } else if (node.type === NodeType.DIRECTOR) {
      onUpdateContent({ prompt: template.content });
    }

    setShowLoadTemplate(false);
  };

  // 图片裁切函数（支持4宫格、6宫格、9宫格）
  const cropImageGrid = async (
    imageUrl: string,
    selectedCells: number[],
    gridCols: number = 3,
    gridRows: number = 3
  ): Promise<string[]> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve([]);
          return;
        }

        const cellWidth = img.width / gridCols;
        const cellHeight = img.height / gridRows;

        const croppedImages: string[] = [];

        selectedCells.forEach(cellIndex => {
          // cellIndex: 1-N, 转换为行列坐标
          const row = Math.floor((cellIndex - 1) / gridCols);
          const col = (cellIndex - 1) % gridCols;

          canvas.width = cellWidth;
          canvas.height = cellHeight;

          ctx.clearRect(0, 0, cellWidth, cellHeight);
          ctx.drawImage(
            img,
            col * cellWidth,
            row * cellHeight,
            cellWidth,
            cellHeight,
            0,
            0,
            cellWidth,
            cellHeight
          );

          croppedImages.push(canvas.toDataURL('image/png'));
        });

        resolve(croppedImages);
      };
      img.src = imageUrl;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('.drag-handle')) {
      // 检查节点是否被锁定
      if (node.locked) {
        e.stopPropagation();
        e.preventDefault();
        return; // 锁定的节点不允许拖拽
      }
      setIsDragging(true);
      setStartMousePos({ x: e.clientX, y: e.clientY });
      setStartNodePos({ x: node.position.x, y: node.position.y });
      onSelect();
      e.stopPropagation();
      e.preventDefault();
    }
  };

  // 缩放点鼠标按下事件
  const handleResizeMouseDown = (e: React.MouseEvent) => {
    setIsResizing(true);
    setStartMousePos({ x: e.clientX, y: e.clientY });
    setStartSize({ width: nodeSize.width, height: nodeSize.height });
    e.stopPropagation();
    e.preventDefault();
  };

  useEffect(() => {
    let rafId: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (isDragging && !rafId) {
        rafId = requestAnimationFrame(() => {
          const dx = (e.clientX - startMousePos.x) / scaleRef.current;
          const dy = (e.clientY - startMousePos.y) / scaleRef.current;
          onUpdatePositionRef.current(startNodePos.x + dx, startNodePos.y + dy);
          rafId = null;
        });
      }
    };

    const handleMouseUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, startMousePos, startNodePos]); // ← 移除 scale 依赖

  // 缩放逻辑
  useEffect(() => {
    let rafId: number | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (isResizing && !rafId) {
        rafId = requestAnimationFrame(() => {
          const dx = (e.clientX - startMousePos.x) / scaleRef.current;
          const dy = (e.clientY - startMousePos.y) / scaleRef.current;
          const newWidth = Math.max(200, startSize.width + dx); // 最小宽度200px
          const newHeight = Math.max(150, startSize.height + dy); // 最小高度150px
          setNodeSize({ width: newWidth, height: newHeight });
          rafId = null;
        });
      }
    };

    const handleMouseUp = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (isResizing) {
        // 缩放结束时，将新尺寸保存到节点数据
        onUpdateSizeRef.current(nodeSize.width, nodeSize.height);
      }
      setIsResizing(false);
    };

    if (isResizing) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing, startMousePos, startSize, nodeSize]); // ← 移除 scale 依赖

  // 点击三角按钮切换参数区显示
  const handleToggleParams = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowParams(!showParams);
  };

  // 处理参数区内的交互，标记为有交互状态
  const handleParamsInteraction = (e?: React.MouseEvent | React.KeyboardEvent) => {
    e?.stopPropagation(); // 阻止事件冒泡到画布
    setHasInteraction(true);
  };

  // 处理点击外部，隐藏参数区
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;

      // 使用 ref.contains 简化判断逻辑
      if (showParams &&
          !nodeRef.current?.contains(target) &&
          !paramsRef.current?.contains(target)) {
        setShowParams(false);
        setHasInteraction(false);
      }
    };

    if (showParams) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showParams]);

  // 同步节点实际高度到 NodeData（使用 ResizeObserver 避免循环）
  useEffect(() => {
    if (!nodeRef.current) return;

    let updateTimeoutId: NodeJS.Timeout | null = null;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const actualHeight = entry.target.clientHeight;

        // 增加阈值到10px，避免因内容轻微变化导致的频繁更新
        const heightDiff = Math.abs(actualHeight - nodeSize.height);

        if (heightDiff > 10) {
          // 清除之前的待执行更新
          if (updateTimeoutId) {
            clearTimeout(updateTimeoutId);
          }

          // 使用防抖机制，避免短时间内多次更新
          updateTimeoutId = setTimeout(() => {
            // 使用 requestAnimationFrame 延迟更新，避免在渲染过程中修改状态
            requestAnimationFrame(() => {
              onUpdateSize(nodeSize.width, actualHeight);
            });
          }, 100); // 100ms 防抖延迟
        }
      }
    });

    resizeObserver.observe(nodeRef.current);

    return () => {
      if (updateTimeoutId) {
        clearTimeout(updateTimeoutId);
      }
      resizeObserver.disconnect();
    };
  }, [nodeSize.width, onUpdateSize]); // 不依赖 nodeSize.height 避免循环

  // ========== 辅助组件 ==========

  // 模板管理按钮组
  // ========== 主逻辑 ==========


  const handleAction = async () => {
    console.log('handleAction 被调用, 节点类型:', node.type);
    setIsProcessing(true);

    // 初始化进度信息（方案B-P1优先级2）
    onUpdateContent({
      ...node.content,
      progressInfo: {
        stage: 'submitting',
        progress: 0,
        elapsedTime: 0,
        startTime: Date.now(),
        stageDescription: '正在提交任务...'
      }
    });

    try {
      if (node.type === NodeType.SCRIPT) {
        console.log('执行剧本解析, 剧本文本长度:', node.content.text?.length);
        const result = await analyzeScript(node.content.text);
        console.log('剧本解析结果:', result);
        if (onBatchAddNodes && result.characters && result.scenes) {
          onBatchAddNodes(result.characters, result.scenes, node.position);
        }
        onUpdateContent({ ...result, parsed: true });
      } else if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE) {
        console.log('🎬 [NodeCard] ========== 开始生成图片 ==========');
        console.log('📌 [NodeCard] 节点类型:', node.type);
        console.log('📌 [NodeCard] 节点ID:', node.id);

        // 扣除点数
        console.log('💰 [NodeCard] 准备扣除点数...');
        const success = await onConsumePoints(10, `生成${node.type === NodeType.CHARACTER ? '角色' : '场景'}图片`);
        if (!success) {
          console.log('❌ [NodeCard] 点数不足或扣除失败，停止操作');
          return;
        }
        console.log('✅ [NodeCard] 点数扣除成功');

        // 使用编辑提示词中的内容作为主要信息
        const userPrompt = node.content.prompt || '';
        console.log('📝 [NodeCard] 用户提示词:', userPrompt || '(空)');

        const info = node.type === NodeType.CHARACTER
          ? userPrompt || `Character Name: ${node.content.name}. Appearance: ${node.content.appearance}. Clothing: ${node.content.clothing}. Personality: ${node.content.personality}`
          : userPrompt || `Scene Name: ${node.content.name}. Type: ${node.content.type}. Atmosphere: ${node.content.atmosphere}. Elements: ${node.content.elements}`;
        console.log('📋 [NodeCard] 基础信息:', info);

        console.log('🔄 [NodeCard] 调用 generateImagePrompt...');
        const finalPrompt = await generateImagePrompt(info, node.type === NodeType.CHARACTER ? 'character' : 'scene', node.content.style);
        console.log('✅ [NodeCard] 最终提示词生成完成');
        console.log('📝 [NodeCard] 最终提示词:', finalPrompt);

        const model = node.content.model || 'gemini-3-pro-image-preview';
        const aspectRatio = node.content.aspectRatio || '16:9';
        console.log('🎨 [NodeCard] 使用模型:', model);
        console.log('📐 [NodeCard] 画幅比例:', aspectRatio);

        console.log('🔄 [NodeCard] 调用 generateImage...');
        const image = await generateImage(finalPrompt, aspectRatio, model);
        console.log('🔍 [NodeCard] generateImage 返回值类型:', typeof image);
        console.log('🔍 [NodeCard] generateImage 返回值:', image ? (image.startsWith('data:') ? '[Base64 图片数据]' : image) : 'null');

        // 记录生成历史（后台统计）
        if (image) {
          console.log('📊 [NodeCard] 图片生成成功，准备记录生成历史...');
          try {
            const token = localStorage.getItem('dazzling_star_token');
            await fetch('/api/generations/record', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                type: 'image',
                engine: model.includes('kegeai') ? 'kegeai' : model.includes('volcano') ? 'volcano' : model.includes('minimax') ? 'minimax' : 'gemini',
                model: model,
                prompt: finalPrompt,
                result_url: image,
                points_consumed: 10,
                status: 'success'
              })
            });
            console.log('✅ [NodeCard] 生成历史记录成功');
          } catch (err) {
            console.error('❌ [NodeCard] 记录生成历史失败:', err);
          }
        } else {
          console.error('❌ [NodeCard] 图片生成失败，image 为 null');
        }

        // 只更新图片，保留用户在"编辑提示词"中输入的原始内容
        // AI生成的最终提示词保存到 generatedPrompt 字段（用于调试或查看）
        // 🔧 同时清除 progressInfo，避免 finally 块覆盖
        console.log('🔄 [NodeCard] 准备更新节点内容...');
        console.log('🔍 [NodeCard] 当前 node.content:', JSON.stringify(node.content, null, 2));
        console.log('🔍 [NodeCard] 即将设置的 image 值:', image ? (image.startsWith('data:') ? '[Base64 图片数据，长度:' + image.length + ']' : image) : 'null');

        onUpdateContent({ ...node.content, image, generatedPrompt: finalPrompt, progressInfo: undefined });

        console.log('✅ [NodeCard] onUpdateContent 调用完成');
        console.log('🎬 [NodeCard] ========== 图片生成流程结束 ==========');
      } else if (node.type === NodeType.BLEND) {
        // 溶图节点：获取上游节点的数据
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const characterNodes = upstreamNodes.filter(n => n.type === NodeType.CHARACTER && n.content.image);
        const sceneNodes = upstreamNodes.filter(n => n.type === NodeType.SCENE && n.content.image);
        // 支持上传节点的输出
        const uploadNodes = upstreamNodes.filter(n => n.type === NodeType.UPLOAD && n.content.image);

        // 收集所有可用的图片
        const allAvailableImages = [
          ...characterNodes.map(n => n.content.image),
          ...sceneNodes.map(n => n.content.image),
          ...uploadNodes.map(n => n.content.image)
        ];

        if (allAvailableImages.length < 2) {
          alert('溶图需要至少2张图片。请连接：\n1. 至少一个角色节点和一个场景节点，或\n2. 至少一个上传节点（包含2张以上图片），或\n3. 任意组合的已生成图片节点');
          return;
        }

        // 扣除点数
        const success = await onConsumePoints(10, '生成溶图');
        if (!success) return;

        // 使用用户补充说明作为提示词（如果没有补充说明，使用默认提示）
        const blendPrompt = node.content.userNote || 'Blend characters with scene naturally, maintain character appearance and scene atmosphere, create coherent composition, photorealistic style, high quality, 8K resolution';

        // 生成融合图片
        const model = node.content.model || 'gemini-3-pro-image-preview';
        const blendedImage = await generateBlendImage(
          blendPrompt,
          allAvailableImages,
          node.content.aspectRatio || '16:9',
          model
        );

        // 记录生成历史（后台统计）
        if (blendedImage) {
          try {
            const token = localStorage.getItem('dazzling_star_token');
            await fetch('/api/generations/record', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                type: 'image',
                engine: model.includes('kegeai') ? 'kegeai' : model.includes('volcano') ? 'volcano' : model.includes('minimax') ? 'minimax' : 'gemini',
                model: model,
                prompt: blendPrompt,
                result_url: blendedImage,
                points_consumed: 10,
                status: 'success'
              })
            });
          } catch (err) {
            console.error('记录生成历史失败:', err);
          }
        }

        // 🔧 保留其他字段，同时清除 progressInfo 避免 finally 块覆盖
        onUpdateContent({
          ...node.content,
          prompt: blendPrompt,
          image: blendedImage,
          inputImages: allAvailableImages,
          progressInfo: undefined
        });
      } else if (node.type === NodeType.DIRECTOR) {
        // 导演工作台节点：获取上游节点的数据
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamWithImage = upstreamNodes.find(n => n.content.image);

        if (!upstreamWithImage) {
          alert('请先连接一个已生成图片的节点（溶图/角色/场景）');
          return;
        }

        // 扣除点数
        const success = await onConsumePoints(10, '生成导演镜头');
        if (!success) return;

        // 提取上游图片和提示词作为基础描述
        const baseImage = upstreamWithImage.content.image;
        const baseDescription = upstreamWithImage.content.prompt || '场景图片';

        // 构建镜头参数 (v1.18重构 - 只保留角度和景别)
        const cameraAngle = node.content.cameraAngle || '平视角度';
        const shotSize = node.content.shotSize || '中景镜头';
        const userNote = node.content.prompt || ''; // 用户编辑的补充提示词

        // 生成导演工作台提示词 (v1.18重构 - 直接映射模式，同步函数)
        const directorPrompt = generateDirectorPrompt(
          cameraAngle,
          shotSize,
          userNote
        );

        // 生成调整后的镜头图
        const model = node.content.model || 'gemini-3-pro-image-preview';
        const directorImage = await generateDirectorImage(
          directorPrompt,
          baseImage,
          '16:9', // 默认画幅比例
          model
        );

        // 记录生成历史（后台统计）
        if (directorImage) {
          try {
            const token = localStorage.getItem('dazzling_star_token');
            await fetch('/api/generations/record', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                type: 'image',
                engine: model.includes('kegeai') ? 'kegeai' : model.includes('volcano') ? 'volcano' : model.includes('minimax') ? 'minimax' : 'gemini',
                model: model,
                prompt: directorPrompt,
                result_url: directorImage,
                points_consumed: 10,
                status: 'success'
              })
            });
          } catch (err) {
            console.error('记录生成历史失败:', err);
          }
        }

        // 🔧 保留其他字段，同时清除 progressInfo 避免 finally 块覆盖
        onUpdateContent({
          ...node.content,
          image: directorImage,
          inputImage: baseImage,
          prompt: directorPrompt, // 保存生成的提示词
          cameraAngle,
          shotSize,
          progressInfo: undefined
        });
      } else if (node.type === NodeType.STORYBOARD) {
        // 分镜节点：获取上游节点的数据
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamWithImage = upstreamNodes.find(n => n.content.image);

        if (!upstreamWithImage) {
          alert('请先连接一个已生成图片的节点（导演工作台/溶图/角色/场景）');
          return;
        }

        // 扣除点数
        const success = await onConsumePoints(10, '生成分镜');
        if (!success) return;

        // 提取上游图片作为参考图
        const baseImage = upstreamWithImage.content.image;

        // 获取用户补充说明（参数区文本框）
        const userNote = node.content.userNote || '';

        // 获取编辑提示词内容（编辑提示词弹窗）
        const editPrompt = node.content.prompt || '';

        // 生成分镜提示词（固定模板 + userNote + prompt）
        const storyboardPrompt = await generateStoryboardPrompt(
          baseImage,
          userNote,
          editPrompt
        );

        // 生成9宫格分镜图
        const model = node.content.model || 'gemini-3-pro-image-preview';
        const storyboardImage = await generateStoryboardImage(
          storyboardPrompt,
          baseImage,
          node.content.aspectRatio || '16:9',
          model
        );

        // 记录生成历史（后台统计）
        if (storyboardImage) {
          try {
            const token = localStorage.getItem('dazzling_star_token');
            await fetch('/api/generations/record', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
              },
              body: JSON.stringify({
                type: 'image',
                engine: model.includes('kegeai') ? 'kegeai' : model.includes('volcano') ? 'volcano' : model.includes('minimax') ? 'minimax' : 'gemini',
                model: model,
                prompt: storyboardPrompt,
                result_url: storyboardImage,
                points_consumed: 10,
                status: 'success'
              })
            });
          } catch (err) {
            console.error('记录生成历史失败:', err);
          }
        }

        // 🔧 保留其他字段，同时清除 progressInfo 避免 finally 块覆盖
        onUpdateContent({
          ...node.content,
          prompt: storyboardPrompt,
          image: storyboardImage,
          inputImage: baseImage,
          progressInfo: undefined
        });
      } else if (node.type === NodeType.IMAGE_EDIT) {
        // 图片编辑节点：裁切宫格图片（支持4/6/9宫格）
        // 优先使用来自展开面板的图片（node.content.image），其次才是上游节点
        let sourceImage = null;

        if (node.content.image) {
          // 来自展开面板连接的图片
          sourceImage = node.content.image;
          console.log('✅ 使用展开面板连接的图片');
        } else {
          // 自动获取上游节点的图片
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamWithImage = upstreamNodes.find(n => n.content.image);
          if (upstreamWithImage) {
            sourceImage = upstreamWithImage.content.image;
            console.log('✅ 使用上游节点的图片');
          }
        }

        if (!sourceImage) {
          alert('请先连接一个已生成宫格图片的节点（分镜或展开面板）');
          return;
        }

        const selectedCells = node.content.selectedCells || [];
        if (selectedCells.length === 0) {
          alert('请至少选择一个格子');
          return;
        }

        // 获取宫格配置（默认3x3）
        const gridMode = node.content.gridMode || '3x3';
        const [gridCols, gridRows] = gridMode.split('x').map(Number);

        setIsProcessing(true);

        try {
          // 裁切宫格图片
          const croppedImages = await cropImageGrid(
            sourceImage,
            selectedCells,
            gridCols,
            gridRows
          );

          // 🔧 保留其他字段
          onUpdateContent({
            ...node.content,
            inputImage: sourceImage,
            croppedImages: croppedImages,
            selectedCells: selectedCells,
            gridMode: gridMode
          });
        } catch (err) {
          console.error("Image cropping error:", err);
          alert('图片裁切失败');
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.SUPER_RES) {
        // 超分节点：对图片进行超分处理
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamNode = upstreamNodes[0];

        if (!upstreamNode) {
          alert('请先连接一个已生成图片的节点（图片编辑/角色/场景/溶图/导演工作台）');
          return;
        }

        // 获取输入图片（可能是单张或多张）
        let inputImages: string[] = [];
        if (upstreamNode.content.croppedImages && upstreamNode.content.croppedImages.length > 0) {
          // 来自图片编辑节点的多张图片
          inputImages = upstreamNode.content.croppedImages;
        } else if (upstreamNode.content.image) {
          // 单张图片
          inputImages = [upstreamNode.content.image];
        }

        if (inputImages.length === 0) {
          alert('上游节点没有可用的图片');
          return;
        }

        const scale = node.content.scale || 2;
        const userNote = node.content.userNote || '';
        const artStyle = node.content.artStyle || '电影概念艺术';

        // 消耗点数：每张图片10点
        const success = await onConsumePoints(10 * inputImages.length, `超分${inputImages.length}张图片`);
        if (!success) return;

        setIsProcessing(true);

        try {
          // 批量超分处理
          const upscaledImages: string[] = [];
          for (const img of inputImages) {
            const upscaled = await upscaleImage(img, scale, userNote, artStyle);
            if (upscaled) {
              upscaledImages.push(upscaled);
            }
          }

          // 🔧 保留其他字段
          onUpdateContent({
            ...node.content,
            upscaledImages: upscaledImages,
            scale: scale
            // 注意：不保存inputImages以节省内存，输入图片会从上游节点动态获取
          });
        } catch (err) {
          console.error("Upscaling error:", err);
          alert('超分处理失败');
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.UPLOAD) {
        // 上传节点：将Base64图片上传到服务器，转换为HTTPS URL
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamNode = upstreamNodes[0];

        if (!upstreamNode) {
          alert('请先连接一个已生成图片的节点（超分/图片编辑/角色/场景/溶图/导演工作台）');
          return;
        }

        // 获取输入图片（可能是单张或多张）
        let inputImages: string[] = [];
        if (upstreamNode.content.uploadedUrls && upstreamNode.content.uploadedUrls.length > 0) {
          // 🔧 来自另一个上传下载节点的URL
          inputImages = upstreamNode.content.uploadedUrls;
          console.log('📤 上游是上传下载节点，图片数量:', inputImages.length);
        } else if (upstreamNode.content.upscaledImages && upstreamNode.content.upscaledImages.length > 0) {
          // 来自超分节点的多张图片
          inputImages = upstreamNode.content.upscaledImages;
          console.log('🔍 上游是超分节点，图片数量:', inputImages.length);
        } else if (upstreamNode.content.croppedImages && upstreamNode.content.croppedImages.length > 0) {
          // 来自图片编辑节点的多张图片
          inputImages = upstreamNode.content.croppedImages;
          console.log('✂️ 上游是图片编辑节点，图片数量:', inputImages.length);
        } else if (upstreamNode.content.outputImage) {
          // 🆕 来自细节重绘节点的输出图片
          inputImages = [upstreamNode.content.outputImage];
          console.log('🖌️ 上游是细节重绘节点');
        } else if (upstreamNode.content.image) {
          // 单张图片
          inputImages = [upstreamNode.content.image];
          console.log('🖼️ 上游是单图节点');
        }

        if (inputImages.length === 0) {
          alert('上游节点没有可用的图片');
          return;
        }

        setIsProcessing(true);
        setUploadProgress(0);

        try {
          // 批量上传
          const uploadedUrls: string[] = [];
          const totalImages = inputImages.length;

          for (let i = 0; i < inputImages.length; i++) {
            const img = inputImages[i];

            try {
              const url = await uploadImage(img, (progress) => {
                // 计算总体进度
                const overallProgress = Math.round(((i + progress / 100) / totalImages) * 100);
                setUploadProgress(overallProgress);
              });

              uploadedUrls.push(url);
            } catch (uploadErr) {
              console.error(`上传第 ${i + 1} 张图片失败:`, uploadErr);
              // 如果上传失败，可以选择继续或中断
              // 这里选择继续，但记录错误
              uploadedUrls.push(''); // 占位符
            }
          }

          setUploadProgress(100);

          const filteredUrls = uploadedUrls.filter(url => url !== '');

          // 🔧 保留其他字段
          onUpdateContent({
            ...node.content,
            inputImages: inputImages,
            uploadedUrls: filteredUrls, // 过滤失败的上传
            image: filteredUrls[0] || '', // 添加第一张图片的URL，让溶图节点能识别
            totalCount: inputImages.length,
            successCount: filteredUrls.length
          });
        } catch (err) {
          console.error("Upload error:", err);
          alert('图片上传失败');
        } finally {
          setIsProcessing(false);
          setTimeout(() => setUploadProgress(0), 2000); // 2秒后重置进度条
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.DETAIL_REFINE) {
        // 细节重绘节点：调用云端ComfyUI工作流修复图片细节
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamNode = upstreamNodes[0];

        if (!upstreamNode) {
          alert('请先连接一个已生成图片的节点');
          return;
        }

        // 🔧 修复：从连接的 imageIndex 获取正确的图片索引
        const incomingConnection = connections.find(c => c.targetId === node.id && c.sourceId === upstreamNode.id);
        const imageIndex = incomingConnection?.imageIndex ?? 0; // 默认为0（第一张）

        let inputImage: string | null = null;

        if (upstreamNode.content.uploadedUrls && upstreamNode.content.uploadedUrls.length > 0) {
          // 从上传下载节点的多张图片中选择（根据连接的 imageIndex）
          const urls = upstreamNode.content.uploadedUrls;
          const index = Math.min(imageIndex, urls.length - 1);
          inputImage = urls[index];
        } else if (upstreamNode.content.outputImage) {
          // 从细节重绘节点的输出
          inputImage = upstreamNode.content.outputImage;
        } else if (upstreamNode.content.image) {
          // 从通用图片字段
          inputImage = upstreamNode.content.image;
        }

        if (!inputImage) {
          alert('上游节点没有可用的图片');
          return;
        }

        const intensity = node.content.intensity || 'medium';
        const positivePrompt = node.content.positivePrompt || '丰富的细节，8k，细节明确';
        const negativePrompt = node.content.negativePrompt || '丑陋的，残缺的，低质量';

        // 扣除点数
        const success = await onConsumePoints(10, '细节重绘');
        if (!success) return;

        setIsProcessing(true);

        try {
          // 调用云端渲染API
          const token = localStorage.getItem('dazzling_star_token');
          const response = await fetch('/api/render-tasks', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({
              inputKey: inputImage,
              engine: 'runninghub',
              params: {
                intensity: intensity,
                positivePrompt: positivePrompt,  // ✨ 正向提示词
                negativePrompt: negativePrompt   // ✨ 负向提示词
              },
              idempotencyKey: `${node.id}-${Date.now()}`
            })
          });

          if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || '创建渲染任务失败');
          }

          const result = await response.json();
          const taskId = result.id; // ✅ 修复：后端返回的字段名是 id，不是 taskId

          console.log('✅ 细节重绘任务已创建:', taskId);

          // 保存任务ID到节点
          onUpdateContent({
            ...node.content,
            taskId: taskId,
            status: 'processing',
            inputImage: inputImage
          });

          // 轮询任务状态
          const pollInterval = setInterval(async () => {
            try {
              const statusResponse = await fetch(`/api/render-tasks/${taskId}`, {
                headers: {
                  'Authorization': `Bearer ${token}`
                }
              });

              if (!statusResponse.ok) {
                throw new Error('获取任务状态失败');
              }

              const task = await statusResponse.json();

              console.log('📊 任务状态:', task.status, '进度:', task.progress);

              // 更新进度
              onUpdateContent({
                ...node.content,
                status: task.status,
                progress: task.progress || 0,
                taskId: taskId,
                inputImage: inputImage
              });

              // 任务完成
              if (task.status === 'succeeded' && task.outputUrl) {
                clearInterval(pollInterval);
                onUpdateContent({
                  ...node.content,
                  outputImage: task.outputUrl,
                  status: 'completed',
                  taskId: taskId,
                  inputImage: inputImage
                });
                console.log('✅ 细节重绘完成:', task.outputUrl);
                setIsProcessing(false);
              }

              // 任务失败
              if (task.status === 'failed') {
                clearInterval(pollInterval);
                onUpdateContent({
                  ...node.content,
                  status: 'failed',
                  errorMessage: task.errorMessage || '渲染失败',
                  taskId: taskId,
                  inputImage: inputImage
                });
                console.error('❌ 细节重绘失败:', task.errorMessage);
                setIsProcessing(false);
              }

              // 任务取消
              if (task.status === 'cancelled') {
                clearInterval(pollInterval);
                setIsProcessing(false);
              }
            } catch (pollError) {
              console.error('轮询任务状态失败:', pollError);
              // 继续轮询
            }
          }, 10000); // 每10秒轮询一次（避免429错误，3分钟任务仅18次请求）

        } catch (err) {
          console.error('细节重绘失败:', err);
          alert(`细节重绘失败: ${err}`);
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.VIDEO) {
        // 视频节点：根据生成模式和素材弹窗中勾选的图片生成视频
        const currentMode = node.content.mode || VideoGenerationMode.FIRST_FRAME;

        // 调试日志：检查模式值
        console.log('🔍 [视频生成] node.content.mode:', node.content.mode);
        console.log('🔍 [视频生成] currentMode:', currentMode);
        console.log('🔍 [视频生成] VideoGenerationMode.FIRST_LAST_FRAME:', VideoGenerationMode.FIRST_LAST_FRAME);
        console.log('🔍 [视频生成] 是否相等:', currentMode === VideoGenerationMode.FIRST_LAST_FRAME);

        // 从素材弹窗获取勾选的图片
        const materialPanel = materialPanels?.get(node.id);
        const selectedMaterials = materialPanel?.materials.filter(m => m.selected) || [];
        const selectedImageUrls = selectedMaterials.map(m => m.url);

        // 根据生成模式校验图片数量
        let filteredImageUrls: string[] = [];
        let validationError = '';

        switch (currentMode) {
          case VideoGenerationMode.FIRST_FRAME:
            // 必须勾选1张图片
            if (selectedImageUrls.length === 0) {
              validationError = '请在素材弹窗中选定1张图片';
            } else {
              filteredImageUrls = [selectedImageUrls[0]];
            }
            break;

          case VideoGenerationMode.FIRST_LAST_FRAME:
            // 必须勾选至少2张图片
            if (selectedImageUrls.length < 2) {
              validationError = '请在素材弹窗中选定至少2张图片';
            } else {
              filteredImageUrls = [selectedImageUrls[0], selectedImageUrls[1]];
            }
            break;

          case VideoGenerationMode.TEXT_TO_VIDEO:
            // 文本生成视频，不需要图片
            filteredImageUrls = [];
            break;

          case VideoGenerationMode.FRAME_SEQUENCE:
            // 必须勾选至少3张图片
            if (selectedImageUrls.length < 3) {
              validationError = '请在素材弹窗中选定至少3张图片';
            } else {
              filteredImageUrls = selectedImageUrls;
            }
            break;
        }

        // 如果校验失败，显示错误并返回
        if (validationError) {
          alert(validationError);
          return;
        }

        // 消耗点数：
        // - FRAME_SEQUENCE: 固定 200 点（生成 1 个视频，传入多张图片）
        // - FIRST_LAST_FRAME: 固定 200 点（生成 1 个视频，传入首帧+尾帧）
        // - TEXT_TO_VIDEO: 固定 200 点（生成 1 个视频，不传图片）
        // - FIRST_FRAME: 200 × 图片数量（每张图生成 1 个视频）
        let pointsCost = 200; // 默认
        let videoCountDescription = '1个视频';

        if (currentMode === VideoGenerationMode.FRAME_SEQUENCE) {
          // 序列帧模式：一次性发送所有图片，生成 1 个视频
          pointsCost = 200;
          videoCountDescription = `1个视频（序列帧，${filteredImageUrls.length}张图片）`;
        } else if (currentMode === VideoGenerationMode.FIRST_LAST_FRAME) {
          // 首尾帧模式：发送首帧+尾帧，生成 1 个视频
          pointsCost = 200;
          videoCountDescription = `1个视频（首尾帧过渡）`;
        } else if (currentMode === VideoGenerationMode.TEXT_TO_VIDEO) {
          // 文本生成视频：1 个视频
          pointsCost = 200;
          videoCountDescription = '1个视频（文本生成）';
        } else {
          // FIRST_FRAME：每张图生成 1 个视频
          const videoCount = filteredImageUrls.length;
          pointsCost = 200 * videoCount;
          videoCountDescription = `${videoCount}个视频`;
        }

        const success = await onConsumePoints(pointsCost, `生成${videoCountDescription}`);
        if (!success) return;

        setIsProcessing(true);

        try {
          // 批量生成视频
          const videos: Array<{ url: string; prompt: string; imageUrl?: string; mode: string }> = [];

          if (currentMode === VideoGenerationMode.TEXT_TO_VIDEO) {
            console.log('✅ [视频生成] 进入 TEXT_TO_VIDEO 分支');
            // 文本生成视频模式：不使用图片
            const userPrompt = node.content.prompt || '';

            // 生成最终视频提示词（AI优化）
            const finalVideoPrompt = await generateVideoPrompt('', userPrompt, node.content.cameraMovement || '静态');

            const model = node.content.model || 'veo3.1-pro';
            const videoUrl = await generateVideo(
              '', // 不传图片URL
              finalVideoPrompt,
              node.content.aspectRatio || '16:9',
              model
            );

            videos.push({
              url: videoUrl,
              prompt: finalVideoPrompt,
              mode: currentMode
            });
          } else if (currentMode === VideoGenerationMode.FRAME_SEQUENCE) {
            console.log('✅ [视频生成] 进入 FRAME_SEQUENCE 分支');
            // 序列帧模式：一次性发送所有图片到 AI，生成 1 个视频
            const userPrompt = node.content.prompt || '';

            // 生成最终视频提示词（AI优化）
            const finalVideoPrompt = await generateVideoPrompt('勾选的素材图片（序列帧）', userPrompt, node.content.cameraMovement || '静态');

            const model = node.content.model || 'veo3.1-pro';
            console.log(`🎞️ 序列帧模式：一次性发送 ${filteredImageUrls.length} 张图片生成视频`);

            // 传入图片数组，生成 1 个视频
            const videoUrl = await generateVideo(
              filteredImageUrls, // 传入图片数组
              finalVideoPrompt,
              node.content.aspectRatio || '16:9',
              model
            );

            videos.push({
              url: videoUrl,
              prompt: finalVideoPrompt,
              mode: currentMode
            });
          } else if (currentMode === VideoGenerationMode.FIRST_LAST_FRAME) {
            console.log('✅ [视频生成] 进入 FIRST_LAST_FRAME 分支');
            console.log('  - filteredImageUrls.length:', filteredImageUrls.length);
            console.log('  - filteredImageUrls[0]:', filteredImageUrls[0] ? '有值' : 'undefined');
            console.log('  - filteredImageUrls[1]:', filteredImageUrls[1] ? '有值' : 'undefined');
            // 首尾帧模式：传递首帧和尾帧，生成 1 个视频
            const userPrompt = node.content.prompt || '';

            // 生成最终视频提示词（AI优化）
            const finalVideoPrompt = await generateVideoPrompt('首尾帧过渡', userPrompt, node.content.cameraMovement || '静态');

            const model = node.content.model || 'veo3.1-pro';
            console.log(`🎬 首尾帧模式：首帧 + 尾帧 → 生成 1 个过渡视频`);

            // 传入首帧和尾帧，生成 1 个视频
            const videoUrl = await generateVideo(
              filteredImageUrls[0], // 首帧
              finalVideoPrompt,
              node.content.aspectRatio || '16:9',
              model,
              filteredImageUrls[1] // 尾帧
            );

            videos.push({
              url: videoUrl,
              prompt: finalVideoPrompt,
              imageUrl: filteredImageUrls[0],
              mode: currentMode
            });
          } else {
            console.log('✅ [视频生成] 进入 FIRST_FRAME (else) 分支');
            console.log('  - filteredImageUrls.length:', filteredImageUrls.length);
            // FIRST_FRAME 模式：每张图生成 1 个视频
            const userPrompt = node.content.prompt || '';

            // 生成最终视频提示词（AI优化，只生成一次）
            const finalVideoPrompt = await generateVideoPrompt('勾选的素材图片', userPrompt, node.content.cameraMovement || '静态');

            for (let i = 0; i < filteredImageUrls.length; i++) {
              const imageUrl = filteredImageUrls[i];

              // 生成视频
              const model = node.content.model || 'veo3.1-pro';
              const videoUrl = await generateVideo(
                imageUrl,
                finalVideoPrompt,
                node.content.aspectRatio || '16:9',
                model
              );

              videos.push({
                url: videoUrl,
                prompt: finalVideoPrompt,
                imageUrl: imageUrl,
                mode: currentMode
              });
            }
          }

          // 记录生成历史（后台统计 - 批量记录）
          if (videos.length > 0) {
            try {
              const token = localStorage.getItem('dazzling_star_token');
              const model = node.content.model || 'veo3.1-pro';
              const engine = model.includes('volcano') ? 'volcano' : model.includes('pollo') ? 'pollo' : 'gemini';

              // 批量记录所有视频生成
              const generations = videos.map(video => ({
                type: 'video',
                engine: engine,
                model: model,
                prompt: video.prompt,
                result_url: video.url,
                points_consumed: pointsCost / videos.length, // 平均分配点数
                status: 'success'
              }));

              await fetch('/api/generations/record-batch', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ generations })
              });
            } catch (err) {
              console.error('记录生成历史失败:', err);
            }
          }

          // 🔧 保留其他字段
          onUpdateContent({
            ...node.content,
            videos: videos,
            aspectRatio: node.content.aspectRatio || '16:9',
            mode: currentMode,
            generatedPrompt: videos[0]?.prompt // 保存生成的提示词
          });
        } catch (err) {
          console.error("Video generation error:", err);
          alert('视频生成失败');
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      }
    } catch (err) {
      console.error("❌ [NodeCard] handleAction 异常:", err);
    } finally {
      console.log('🔚 [NodeCard] finally 块执行');
      setIsProcessing(false);
      console.log('✅ [NodeCard] finally - 已停止加载状态');
      // 注意：不再调用 onUpdateContent，因为会用旧的 node.content 覆盖已设置的 image
      // progressInfo 已在各节点的图片设置处同时清除
    }
  };

  const handleOptimize = async () => {
    setIsProcessing(true);
    try {
      const currentPrompt = node.content.prompt || node.content.text || "";
      const optimized = await optimizePrompt(currentPrompt, "增加细节, 保持人物风格一致, 纠正语法");
      setOptimizationTip(optimized);
    } catch (err) {
      console.error("Optimization error:", err);
    } finally {
      setIsProcessing(false);
    }
  };

  const nodeColor = {
    [NodeType.SCRIPT]: 'blue',
    [NodeType.CHARACTER]: 'purple',
    [NodeType.SCENE]: 'green',
    [NodeType.BLEND]: 'orange',
    [NodeType.DIRECTOR]: 'red',
    [NodeType.STORYBOARD]: 'indigo',
    [NodeType.IMAGE_EDIT]: 'pink',
    [NodeType.SUPER_RES]: 'yellow',
    [NodeType.DETAIL_REFINE]: 'violet',
    [NodeType.UPLOAD]: 'cyan',
    [NodeType.VIDEO]: 'emerald',
  }[node.type] || 'gray';

  // 获取预览图片列表的辅助函数
  const getPreviewImages = (): Array<{ url: string; label: string; type?: string }> => {
    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

    if (node.type === NodeType.BLEND) {
      // 溶图节点：分成人物、场景和上传
      const characterImages = upstreamNodes
        .filter(n => n.type === NodeType.CHARACTER && n.content.image)
        .map((n, idx) => ({ url: n.content.image, label: `角色${idx + 1}`, type: 'character' }));

      const sceneImages = upstreamNodes
        .filter(n => n.type === NodeType.SCENE && n.content.image)
        .map((n, idx) => ({ url: n.content.image, label: `场景${idx + 1}`, type: 'scene' }));

      const uploadImages = upstreamNodes
        .filter(n => n.type === NodeType.UPLOAD && n.content.image)
        .map((n, idx) => ({ url: n.content.image, label: `上传${idx + 1}`, type: 'upload' }));

      return [...characterImages, ...sceneImages, ...uploadImages];
    } else if (node.type === NodeType.DIRECTOR || node.type === NodeType.STORYBOARD) {
      // 导演和分镜节点：显示上游图片
      return upstreamNodes
        .filter(n => n.content.image)
        .map((n, idx) => ({ url: n.content.image, label: `输入${idx + 1}` }));
    } else if (node.type === NodeType.IMAGE_EDIT) {
      // 图片编辑节点：显示输入的9宫格图片
      const upstreamWithImage = upstreamNodes.find(n => n.content.image);
      if (upstreamWithImage?.content.image) {
        return [{ url: upstreamWithImage.content.image, label: '9宫格' }];
      }
      return [];
    } else if (node.type === NodeType.SUPER_RES) {
      // 超分节点：显示输入图片
      if (node.content.inputImages && node.content.inputImages.length > 0) {
        return node.content.inputImages.map((url: string, idx: number) => ({ url, label: `图${idx + 1}` }));
      }
      return [];
    } else if (node.type === NodeType.UPLOAD) {
      // 上传节点：显示上游节点的图片
      const uploadImages: Array<{ url: string; label: string }> = [];

      upstreamNodes.forEach((n, nodeIdx) => {
        // 检查各种可能的图片源
        if (n.content.upscaledImages && n.content.upscaledImages.length > 0) {
          // 来自超分节点
          n.content.upscaledImages.forEach((url: string, imgIdx: number) => {
            uploadImages.push({ url, label: `超分${nodeIdx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.croppedImages && n.content.croppedImages.length > 0) {
          // 来自图片编辑节点
          n.content.croppedImages.forEach((url: string, imgIdx: number) => {
            uploadImages.push({ url, label: `编辑${nodeIdx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.uploadedUrls && n.content.uploadedUrls.length > 0) {
          // 来自另一个上传节点
          n.content.uploadedUrls.forEach((url: string, imgIdx: number) => {
            uploadImages.push({ url, label: `上传${nodeIdx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.outputImage) {
          // 🆕 来自细节重绘节点
          uploadImages.push({ url: n.content.outputImage, label: `重绘${nodeIdx + 1}` });
        } else if (n.content.image) {
          // 单张图片（角色/场景/溶图/导演工作台/分镜）
          const nodeType = n.type === NodeType.CHARACTER ? '角色' :
                          n.type === NodeType.SCENE ? '场景' :
                          n.type === NodeType.BLEND ? '溶图' :
                          n.type === NodeType.DIRECTOR ? '导演' :
                          n.type === NodeType.STORYBOARD ? '分镜' : '图';
          uploadImages.push({ url: n.content.image, label: `${nodeType}${nodeIdx + 1}` });
        }
      });

      return uploadImages;
    } else if (node.type === NodeType.VIDEO) {
      // 视频节点：显示上传后的图片URL
      if (node.content.mode === VideoGenerationMode.FIRST_LAST_FRAME) {
        // 首尾帧模式：显示首帧和尾帧缩略图
        const upstreamNode = upstreamNodes.find(n => n.content.uploadedUrls);
        const imageUrls = upstreamNode?.content?.uploadedUrls || [];
        if (imageUrls.length >= 2) {
          const frameOrder = node.content.frameOrder || [0, imageUrls.length - 1];
          return [
            { url: imageUrls[frameOrder[0]], label: '首帧' },
            { url: imageUrls[frameOrder[1]], label: '尾帧' }
          ];
        } else if (imageUrls.length === 1) {
          return [{ url: imageUrls[0], label: '单帧' }];
        }
      } else {
        // 其他模式：显示所有图片
        const upstreamNode = upstreamNodes.find(n => n.content.uploadedUrls);
        const imageUrls = upstreamNode?.content?.uploadedUrls || [];
        return imageUrls.map((url: string, idx: number) => ({ url, label: `图${idx + 1}` }));
      }
      return [];
    } else if (node.type === NodeType.DETAIL_REFINE) {
      // 细节重绘节点：显示输入图片
      // 优先使用 inputImage（任务执行后保存的），如果没有则从上游节点获取
      if (node.content.inputImage) {
        return [{ url: node.content.inputImage, label: '输入图', type: 'input' }];
      }

      // 从上游节点获取图片（连接阶段使用）
      const upstreamWithImage = upstreamNodes.find(n =>
        n.content.image ||
        n.content.uploadedUrls?.length > 0 ||
        n.content.outputImage
      );

      if (upstreamWithImage) {
        // 🔧 修复：从连接的 imageIndex 获取正确的图片索引
        const incomingConnection = connections.find(c => c.targetId === node.id && c.sourceId === upstreamWithImage.id);
        const imageIndex = incomingConnection?.imageIndex ?? 0;

        // 优先使用 uploadedUrls（上传下载节点输出）
        if (upstreamWithImage.content.uploadedUrls?.length > 0) {
          const urls = upstreamWithImage.content.uploadedUrls;
          const index = Math.min(imageIndex, urls.length - 1);
          return [{ url: urls[index], label: `输入图 #${index + 1}`, type: 'input' }];
        }
        // 其次使用 outputImage（细节重绘节点输出）
        if (upstreamWithImage.content.outputImage) {
          return [{ url: upstreamWithImage.content.outputImage, label: '输入图', type: 'input' }];
        }
        // 最后使用 image（通用图片字段）
        if (upstreamWithImage.content.image) {
          return [{ url: upstreamWithImage.content.image, label: '输入图', type: 'input' }];
        }
      }

      return [];
    }

    return [];
  };

  const previewImages = getPreviewImages();

  // 根据保存的顺序排列预览图片
  const orderedPreviewImages = (() => {
    const imageOrder = node.content.imageOrder;
    if (!imageOrder || imageOrder.length !== previewImages.length) {
      // 如果没有保存的顺序，或者顺序不匹配，返回原顺序
      return previewImages;
    }
    // 根据保存的顺序重新排列
    return imageOrder.map((orderIndex: number) => previewImages[orderIndex]).filter(Boolean);
  })();

  return (
    <>
      {/* 预览框 - 在节点上方显示 */}
      {orderedPreviewImages.length > 0 && (
        <div
          data-preview-container="true"
          className="absolute flex flex-row gap-2 items-center"
          style={{
            left: node.position.x,
            top: node.position.y - (node.type === NodeType.BLEND ? 120 : 80),
            zIndex: isSelected ? 101 : 2,
          }}
        >
          {node.type === NodeType.BLEND ? (
            // 溶图节点：分成人物、场景和上传三栏
            <>
              {/* 人物预览 */}
              <div className="flex flex-col gap-1">
                <div className="text-[8px] text-purple-400 font-bold">人物</div>
                <div className="flex flex-row gap-1">
                  {orderedPreviewImages
                    .filter(img => img.type === 'character')
                    .map((img, idx) => (
                      <div
                        key={idx}
                        className={`relative w-16 h-16 bg-gray-900 rounded border border-purple-500/50 overflow-hidden cursor-pointer transition-all ${draggedIndex === idx ? 'opacity-50 scale-95' : 'hover:border-purple-400'}`}
                        draggable
                        onDragStart={(e) => handleDragStart(e, idx)}
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, idx)}
                        onDragEnd={handleDragEnd}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (draggedIndex === null) {
                            onImageClick(img.url);
                          }
                        }}
                      >
                        <img src={getOptimizedImageUrl(img.url)} alt={img.label} className="w-full h-full object-cover pointer-events-none" />
                        <div className="absolute bottom-0 left-0 right-0 bg-purple-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                          {img.label}
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* 场景预览 */}
              <div className="flex flex-col gap-1">
                <div className="text-[8px] text-green-400 font-bold">场景</div>
                <div className="flex flex-row gap-1">
                  {orderedPreviewImages
                    .filter(img => img.type === 'scene')
                    .map((img, idx) => {
                      const actualIndex = orderedPreviewImages.findIndex(item => item === img);
                      return (
                        <div
                          key={idx}
                          className={`relative w-16 h-16 bg-gray-900 rounded border border-green-500/50 overflow-hidden cursor-pointer transition-all ${draggedIndex === actualIndex ? 'opacity-50 scale-95' : 'hover:border-green-400'}`}
                          draggable
                          onDragStart={(e) => handleDragStart(e, actualIndex)}
                          onDragOver={handleDragOver}
                          onDrop={(e) => handleDrop(e, actualIndex)}
                          onDragEnd={handleDragEnd}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (draggedIndex === null) {
                              onImageClick(img.url);
                            }
                          }}
                        >
                          <img src={getOptimizedImageUrl(img.url)} alt={img.label} className="w-full h-full object-cover pointer-events-none" />
                          <div className="absolute bottom-0 left-0 right-0 bg-green-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                            {img.label}
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* 上传图片预览 */}
              {orderedPreviewImages.filter(img => img.type === 'upload').length > 0 && (
                <div className="flex flex-col gap-1">
                  <div className="text-[8px] text-cyan-400 font-bold">上传</div>
                  <div className="flex flex-row gap-1">
                    {orderedPreviewImages
                      .filter(img => img.type === 'upload')
                      .map((img, idx) => {
                        const actualIndex = orderedPreviewImages.findIndex(item => item === img);
                        return (
                          <div
                            key={idx}
                            className={`relative w-16 h-16 bg-gray-900 rounded border border-cyan-500/50 overflow-hidden cursor-pointer transition-all ${draggedIndex === actualIndex ? 'opacity-50 scale-95' : 'hover:border-cyan-400'}`}
                            draggable
                            onDragStart={(e) => handleDragStart(e, actualIndex)}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, actualIndex)}
                            onDragEnd={handleDragEnd}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (draggedIndex === null) {
                                onImageClick(img.url);
                              }
                            }}
                          >
                            <img src={getOptimizedImageUrl(img.url)} alt={img.label} className="w-full h-full object-cover pointer-events-none" />
                            <div className="absolute bottom-0 left-0 right-0 bg-cyan-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                              {img.label}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </>
          ) : node.type === NodeType.DETAIL_REFINE ? (
            // 细节重绘节点：紫色边框，输入图标签
            <div className="flex flex-col gap-1">
              <div className="text-[8px] text-violet-400 font-bold">输入</div>
              <div className="flex flex-row gap-1">
                {orderedPreviewImages.map((img, idx) => (
                  <div
                    key={idx}
                    className={`relative w-16 h-16 bg-gray-900 rounded border border-violet-500/50 overflow-hidden cursor-pointer transition-all ${draggedIndex === idx ? 'opacity-50 scale-95' : 'hover:border-violet-400'}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (draggedIndex === null) {
                        onImageClick(img.url);
                      }
                    }}
                  >
                    <img src={getOptimizedImageUrl(img.url)} alt={img.label} className="w-full h-full object-cover pointer-events-none" />
                    <div className="absolute bottom-0 left-0 right-0 bg-violet-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                      {img.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            // 其他节点：一排显示
            orderedPreviewImages.map((img, idx) => (
              <div
                key={idx}
                className={`relative w-16 h-16 bg-gray-900 rounded border border-gray-700 overflow-hidden cursor-pointer transition-all ${draggedIndex === idx ? 'opacity-50 scale-95' : 'hover:border-gray-500'}`}
                draggable
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={handleDragEnd}
                onClick={(e) => {
                  e.stopPropagation();
                  if (draggedIndex === null) {
                    onImageClick(img.url);
                  }
                }}
              >
                <img src={img.url} alt={img.label} className="w-full h-full object-cover pointer-events-none" />
                <div className="absolute bottom-0 left-0 right-0 bg-gray-800/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                  {img.label}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 节点标题 - 外部独立显示 */}
      <div
        className="absolute bg-[#0a0a0a] border border-gray-800 rounded-lg px-3 py-1.5 shadow-lg"
        style={{
          left: node.position.x,
          top: node.position.y - 32,
          zIndex: isSelected ? 101 : 2,
        }}
      >
        <div className="flex flex-row items-center gap-2">
          <div className={`w-2 h-2 rounded-full bg-${nodeColor}-500 shadow-[0_0_8px] shadow-${nodeColor}-500/60`} />
          <span className="text-[10px] font-black uppercase tracking-widest text-gray-300 whitespace-nowrap">
            {node.type === NodeType.SCRIPT ? '剧本解析' :
             node.type === NodeType.CHARACTER ? '角色生成' :
             node.type === NodeType.SCENE ? '场景生成' :
             node.type === NodeType.BLEND ? '溶图融合' :
             node.type === NodeType.DIRECTOR ? '导演工作台' :
             node.type === NodeType.STORYBOARD ? '分镜生成' :
             node.type === NodeType.IMAGE_EDIT ? '图片编辑' :
             node.type === NodeType.SUPER_RES ? '图片超分' :
             node.type === NodeType.DETAIL_REFINE ? '细节重绘' :
             node.type === NodeType.UPLOAD ? '上传下载' : '视频生成'}
          </span>

          {/* v3.2.0 分镜节点任务统计小角标 */}
          {node.type === NodeType.STORYBOARD && taskStats && (
            <div className="flex items-center gap-1 bg-gray-800/80 text-blue-400 rounded-full px-2 py-1 text-[10px] font-bold">
              {isCancelling ? (
                <span>取消中...</span>
              ) : (
                <>
                  <span>运行中:{taskStats.running} 排队:{taskStats.queued}</span>
                  <button
                    className="ml-1 text-gray-400 hover:text-red-400 transition-colors"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleCancelTasks();
                    }}
                    title="取消所有任务"
                  >
                    <X size={12} />
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 节点主体 */}
      <div
        ref={nodeRef}
        data-node-id={node.id}
        className={`absolute bg-[#1a1a1a] rounded-xl border-2 shadow-2xl overflow-hidden ${isSelected ? 'border-blue-500 ring-8 ring-blue-500/10' : 'border-gray-800'} ${!isResizing && !isDragging ? 'transition-all duration-200' : ''}`}
        style={{
          left: node.position.x,
          top: node.position.y,
          width: `${nodeSize.width}px`,
          minHeight: `${nodeSize.height}px`,
          zIndex: isSelected ? 100 : 1,
          cursor: isDragging ? 'grabbing' : isResizing ? 'nwse-resize' : 'default'
        }}
        onMouseDown={() => !isDragging && !isResizing && onSelect()}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onContextMenu(e, node.id);
        }}
      >
      {/* Drag Handle - 改为细条状 */}
      <div
        onMouseDown={handleMouseDown}
        className="drag-handle w-full h-3 bg-[#222] border-b border-gray-800 cursor-grab active:cursor-grabbing select-none flex items-center justify-end px-2"
      >
        <button onClick={onRemove} className="p-0.5 hover:bg-red-900/40 rounded text-gray-600 hover:text-red-400 transition-colors">
          <X size={10} />
        </button>
      </div>

      {/* 连接点 - 左右两个 */}
      {/* 左侧输入点 - 蓝色 */}
      <div
        className="absolute left-0 top-1/2 -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-blue-500 hover:bg-blue-400 hover:scale-150 transition-all cursor-crosshair z-10 border-2 border-blue-300"
        title="输入连接点"
        onMouseUp={(e) => {
          e.stopPropagation();
          onEndConnection();
        }}
      />
      {/* 右侧输出点 - 绿色 */}
      <div
        className="absolute right-0 top-1/2 translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-green-500 hover:bg-green-400 hover:scale-150 transition-all cursor-crosshair z-10 border-2 border-green-300"
        title="输出连接点"
        onMouseDown={(e) => {
          e.stopPropagation();
          e.preventDefault();
          // 计算连接点在画布上的绝对位置 - 使用实际DOM高度
          const actualHeight = nodeRef.current?.offsetHeight || nodeSize.height;
          const position = {
            x: node.position.x + nodeSize.width,
            y: node.position.y + actualHeight / 2
          };
          onStartConnection(position);
        }}
      />

      {/* 缩放点 - 右下角 */}
      <div
        className="absolute bottom-0 right-0 translate-x-1/2 translate-y-1/2 w-2.5 h-2.5 bg-green-500 hover:bg-green-400 hover:scale-150 transition-all cursor-nwse-resize z-10"
        style={{ borderRadius: '2px' }}
        title="缩放"
        onMouseDown={handleResizeMouseDown}
      />

      {/* Node Body */}
      <div className="p-4 space-y-4">
        {node.type === NodeType.SCRIPT && (
          <div className="space-y-3">
            {/* 隐藏的文件输入 */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt"
              className="hidden"
              onChange={handleFileUpload}
            />

            {/* 上传按钮 */}
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-blue-600/20 text-blue-400 border border-blue-500/40 rounded-lg text-xs font-bold hover:bg-blue-600/30 hover:border-blue-500 transition-all"
            >
              <Upload size={14} />
              上传剧本文件 (.txt)
            </button>

            <textarea
              className="w-full bg-gray-900 border border-gray-800 rounded-lg p-3 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all resize-none"
              style={{
                height: `${Math.max(160, nodeSize.height - 120)}px` // 动态高度，最小160px
              }}
              placeholder="输入剧本文本，AI将自动提取角色与场景..."
              value={node.content.text}
              onChange={(e) => onUpdateContent({ text: e.target.value })}
              onWheel={(e) => e.stopPropagation()}
            />
            {node.content.parsed && (
              <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-2 flex items-center gap-2">
                <CheckCircle2 size={14} className="text-blue-500" />
                <span className="text-[10px] text-blue-400 font-bold">已成功提取 {node.content.characters?.length} 角色, {node.content.scenes?.length} 场景</span>
              </div>
            )}
          </div>
        )}

        {(node.type === NodeType.CHARACTER || node.type === NodeType.SCENE) && (
          <div className="space-y-3">
            <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Preview"
                    className="w-full h-full object-cover cursor-pointer"
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      onClick={() => onImageClick(node.content.image)}
                      className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                    >
                      <Maximize2 size={18} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              )}
              {isProcessing && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage="AI 正在绘制"
                    color="blue"
                  />
                  <span className="text-[10px] text-gray-500">正在调用 {node.content.engine} 模型...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {node.type === NodeType.BLEND && (
          <div className="space-y-3">
            {/* 融合后的图片 */}
            <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Blended"
                    className="w-full h-full object-cover cursor-pointer"
                    
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      onClick={() => onImageClick(node.content.image)}
                      className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                    >
                      <Maximize2 size={18} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待溶图</span>
                </div>
              )}
              {isProcessing && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage="AI 正在融合"
                    color="orange"
                  />
                  <span className="text-[10px] text-gray-500">确保人物场景一致性...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {node.type === NodeType.DIRECTOR && (
          <div className="space-y-3">
            {/* 输入图片预览 */}
            {node.content.inputImage && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">原始图片</label>
                <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800">
                  <img src={getOptimizedImageUrl(node.content.inputImage)} alt="Input" className="w-full h-full object-cover" />
                </div>
              </div>
            )}

            {/* 调整后的镜头图 */}
            <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Director"
                    className="w-full h-full object-cover cursor-pointer"
                    
                  />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      onClick={() => onImageClick(node.content.image)}
                      className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                    >
                      <Maximize2 size={18} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              )}
              {isProcessing && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage="AI 正在调整镜头"
                    color="red"
                  />
                  <span className="text-[10px] text-gray-500">电影级专业标准...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {node.type === NodeType.STORYBOARD && (
          <div className="space-y-3">
            {/* 输入图片预览 */}
            {node.content.inputImage && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">原始图片</label>
                <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800">
                  <img src={getOptimizedImageUrl(node.content.inputImage)} alt="Input" className="w-full h-full object-cover" />
                </div>
              </div>
            )}

            {/* 9宫格分镜图 */}
            <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Storyboard"
                    className="w-full h-full object-cover"
                  />

                  {/* 3×3 可点击网格叠加层 - v3.0.5 分镜展开模式 */}
                  <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 gap-[2px] p-[2px]">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(cellIndex => (
                      <div
                        key={cellIndex}
                        className="relative bg-transparent hover:bg-purple-500/20 border border-transparent hover:border-purple-400 transition-all cursor-pointer group/cell"
                        onClick={(e) => {
                          e.stopPropagation();
                          // 打开编辑提示词窗口,并标记是展开模式
                          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                          const upstreamPrompts = upstreamNodes
                            .map(n => ({
                              nodeName: `${n.type}节点`,
                              prompt: n.content.prompt || ''
                            }))
                            .filter(p => p.prompt);

                          setUpstreamPrompts(upstreamPrompts);
                          setEditingPrompt(node.content.prompt || '');
                          setExpandGridCellIndex(cellIndex);
                          setExpandGridCount(9); // 默认9宫格
                          setShowPromptEditor(true);
                        }}
                      >
                        {/* 格子编号悬停提示 */}
                        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover/cell:opacity-100 transition-opacity">
                          <div className="bg-purple-500/90 text-white text-xs font-bold px-2 py-1 rounded">
                            点击展开 #{cellIndex}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* 全图预览按钮 */}
                  <div className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onImageClick(node.content.image);
                      }}
                      className="p-2 bg-black/50 backdrop-blur-md rounded-full text-white hover:bg-black/70 transition-all"
                    >
                      <Maximize2 size={16} />
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              )}
              {isProcessing && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center gap-3">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage="AI 正在生成分镜"
                    color="indigo"
                  />
                  <span className="text-[10px] text-gray-500">生成3x3九宫格布局...</span>
                </div>
              )}
            </div>
          </div>
        )}

        {node.type === NodeType.IMAGE_EDIT && (() => {
          // 优先使用节点自己的image（来自展开面板连接）
          let displayImage = null;
          let imageSource = '';

          if (node.content.image) {
            // 节点自己的图片（来自展开面板或其他来源）
            displayImage = node.content.image;
            imageSource = `展开面板连接`;
            console.log('📷 IMAGE_EDIT显示节点自己的图片:', {
              图片大小: displayImage.length
            });
          } else if (node.content.sourceImages && Array.isArray(node.content.sourceImages) && node.content.sourceImages.length > 0) {
            // 来自展开面板的图片数组，使用第一张（备用）
            displayImage = node.content.sourceImages[0];
            imageSource = `展开面板 (共${node.content.sourceImages.length}张)`;
            console.log('📷 IMAGE_EDIT显示来自展开面板的图片数组:', {
              总数: node.content.sourceImages.length,
              显示第: 1,
              图片大小: displayImage.length
            });
          } else {
            // 自动获取上游节点的9宫格图片
            const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
            const upstreamWithImage = upstreamNodes.find(n => n.content.image);
            displayImage = upstreamWithImage?.content.image;
            imageSource = upstreamWithImage ? `节点: ${upstreamWithImage.type}` : '';
          }

          return (<div className="space-y-3">
            {/* 显示图片来源 */}
            {displayImage && imageSource && (
              <div className="text-[9px] text-purple-400 bg-purple-500/10 px-2 py-1 rounded">
                📷 图片来源: {imageSource}
              </div>
            )}

            {/* 宫格模式选择器 */}
            {displayImage && (
              <div className="bg-gray-900/50 border border-gray-800 rounded-lg p-3">
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">宫格模式</label>
                <select
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500"
                  value={node.content.gridMode || '3x3'}
                  onChange={(e) => {
                    onUpdateContent({ gridMode: e.target.value, selectedCells: [] }); // 切换模式时清空已选格子
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="2x2">4宫格 (2×2)</option>
                  <option value="2x3">6宫格 (2×3)</option>
                  <option value="3x2">6宫格 (3×2)</option>
                  <option value="3x3">9宫格 (3×3)</option>
                </select>
              </div>
            )}

            {/* 宫格图片显示 + 勾选框 */}
            {displayImage && (() => {
              const gridMode = node.content.gridMode || '3x3';
              const [gridCols, gridRows] = gridMode.split('x').map(Number);
              const totalCells = gridCols * gridRows;
              const cellsArray = Array.from({ length: totalCells }, (_, i) => i + 1);

              return (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                    {gridMode === '2x2' ? '4宫格' : gridMode === '2x3' || gridMode === '3x2' ? '6宫格' : '9宫格'}图片（点击选择格子）
                  </label>
                  <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800">
                    <img
                      src={displayImage}
                      alt="Grid"
                      className="w-full h-full object-cover cursor-pointer"
                    />
                    {/* 动态网格叠加层 */}
                    <div className={`absolute inset-0 grid gap-0`} style={{ gridTemplateColumns: `repeat(${gridCols}, 1fr)`, gridTemplateRows: `repeat(${gridRows}, 1fr)` }}>
                      {cellsArray.map(cell => {
                        const selectedCells = node.content.selectedCells || [];
                        const isSelected = selectedCells.includes(cell);
                        return (
                          <div
                            key={cell}
                            className={`border-2 flex items-center justify-center cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-pink-500/40 border-pink-400 shadow-inner'
                                : 'border-gray-600/60 hover:bg-white/20 hover:border-gray-400'
                            }`}
                            onClick={() => {
                              const currentSelected = node.content.selectedCells || [];
                              const newSelected = isSelected
                                ? currentSelected.filter((c: number) => c !== cell)
                                : [...currentSelected, cell].sort((a, b) => a - b);
                              onUpdateContent({ selectedCells: newSelected });
                            }}
                          >
                            {isSelected && (
                              <div className="w-10 h-10 rounded-full bg-pink-500 text-white flex items-center justify-center text-sm font-black shadow-lg">
                                {cell}
                              </div>
                            )}
                            {!isSelected && (
                              <div className="w-8 h-8 rounded-full bg-gray-800/80 text-gray-400 flex items-center justify-center text-xs font-black opacity-60">
                                {cell}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-2 text-[10px] text-gray-500">
                    已选择: {(node.content.selectedCells || []).length > 0 ? (node.content.selectedCells || []).join(', ') + ` (共${(node.content.selectedCells || []).length}个格子)` : '未选择任何格子'}
                  </div>
                </div>
              );
            })()}

            {/* 占位符 - 没有输入图片时显示 */}
            {!displayImage && !node.content.croppedImages && (
              <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center">
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              </div>
            )}

            {/* 裁切后的图片 */}
            {node.content.croppedImages && node.content.croppedImages.length > 0 && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">裁切后的图片 ({node.content.croppedImages.length}张)</label>
                <div className="grid grid-cols-3 gap-2">
                  {node.content.croppedImages.map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Cropped ${idx + 1}`}
                        className="w-full h-full object-cover cursor-pointer"
                        
                      />
                      <div className="absolute top-1 left-1 bg-pink-500 text-white text-[8px] font-black px-1.5 py-0.5 rounded">
                        {(node.content.selectedCells || [])[idx]}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isProcessing && (
              <div className="flex items-center justify-center gap-2 py-4 bg-pink-500/10 border border-pink-500/20 rounded-lg">
                <Loader2 className="animate-spin text-pink-500 w-5 h-5" />
                <span className="text-xs text-pink-400 font-bold">正在裁切图片...</span>
              </div>
            )}
          </div>);
        })()}

        {node.type === NodeType.SUPER_RES && (() => {
          // 自动获取上游节点的图片
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamNode = upstreamNodes[0];

          // 获取输入图片（可能是单张或多张）
          let displayImages: string[] = [];
          if (upstreamNode) {
            if (upstreamNode.content.croppedImages && upstreamNode.content.croppedImages.length > 0) {
              // 来自图片编辑节点的多张图片
              displayImages = upstreamNode.content.croppedImages;
            } else if (upstreamNode.content.image) {
              // 单张图片
              displayImages = [upstreamNode.content.image];
            }
          }

          return (
          <div className="space-y-3">
            {/* 占位符 - 没有输入图片时显示 */}
            {displayImages.length === 0 && !node.content.upscaledImages && !isProcessing && (
              <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center">
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              </div>
            )}

            {/* 输入图片 */}
            {displayImages.length > 0 && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">输入图片 ({displayImages.length}张)</label>
                <div className="grid grid-cols-3 gap-2">
                  {displayImages.slice(0, 6).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Input ${idx + 1}`}
                        className="w-full h-full object-cover cursor-pointer"
                        
                      />
                      <div className="absolute top-1 left-1 bg-gray-800 text-white text-[8px] font-black px-1.5 py-0.5 rounded">
                        原图 {idx + 1}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {displayImages.length > 6 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {displayImages.length - 6} 张...
                  </div>
                )}
              </div>
            )}

            {/* 超分后的图片 */}
            {node.content.upscaledImages && node.content.upscaledImages.length > 0 && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">超分后的图片 ({node.content.upscaledImages.length}张)</label>
                <div className="grid grid-cols-3 gap-2">
                  {node.content.upscaledImages.slice(0, 6).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-yellow-500/50 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Upscaled ${idx + 1}`}
                        className="w-full h-full object-cover cursor-pointer"
                        
                      />
                      <div className="absolute top-1 left-1 bg-yellow-500 text-black text-[8px] font-black px-1.5 py-0.5 rounded">
                        {node.content.scale}x HD
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.upscaledImages.length > 6 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {node.content.upscaledImages.length - 6} 张...
                  </div>
                )}
              </div>
            )}

            {isProcessing && (
              <div className="flex flex-col items-center justify-center gap-2 py-6 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
                <Loader2 className="animate-spin text-yellow-500 w-6 h-6" />
                <span className="text-xs text-yellow-400 font-bold">AI 正在超分处理...</span>
                <span className="text-[10px] text-gray-500">
                  正在处理 {displayImages.length || 0} 张图片
                </span>
              </div>
            )}
          </div>);
        })()}

        {node.type === NodeType.UPLOAD && (
          <div className="space-y-3">
            {/* 输入图片（待上传Base64） */}
            {node.content.inputImages && node.content.inputImages.length > 0 && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">待上传图片 ({node.content.inputImages.length}张)</label>
                <div className="grid grid-cols-3 gap-2">
                  {node.content.inputImages.slice(0, 6).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Input ${idx + 1}`}
                        className="w-full h-full object-cover cursor-pointer"
                        
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.inputImages.length > 6 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {node.content.inputImages.length - 6} 张...
                  </div>
                )}
              </div>
            )}

            {/* 上传/下载进度条 */}
            {isProcessing && uploadProgress > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-cyan-400 font-bold">处理进度</span>
                  <span className="text-cyan-400 font-black">{uploadProgress}%</span>
                </div>
                <div className="w-full h-2 bg-gray-900 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <div className="flex items-center justify-center gap-2 py-2">
                  <Loader2 className="animate-spin text-cyan-500 w-4 h-4" />
                  <span className="text-[10px] text-gray-500">正在处理图片...</span>
                </div>
              </div>
            )}

            {/* 上传结果（Base64 -> URL） */}
            {node.content.uploadedUrls && node.content.uploadedUrls.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider">上传成功 (URL)</label>
                  <div className="text-[10px] text-cyan-400 font-bold">
                    {node.content.successCount} / {node.content.totalCount}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {node.content.uploadedUrls.slice(0, 3).map((url: string, idx: number) => (
                    <div key={idx} className="flex items-center gap-2 bg-cyan-500/10 border border-cyan-500/20 rounded-lg p-2">
                      <CheckCircle2 size={14} className="text-cyan-500 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="text-[10px] text-gray-400 truncate">{url}</div>
                      </div>
                      <button
                        onClick={() => navigator.clipboard.writeText(url)}
                        className="p-1 hover:bg-cyan-500/20 rounded text-cyan-400 transition-colors flex-shrink-0"
                        title="复制URL"
                      >
                        <ExternalLink size={12} />
                      </button>
                    </div>
                  ))}
                  {node.content.uploadedUrls.length > 3 && (
                    <div className="text-[10px] text-gray-500 text-center">
                      还有 {node.content.uploadedUrls.length - 3} 个URL
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 下载结果（URL -> Base64压缩） */}
            {node.content.downloadedImages && node.content.downloadedImages.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider">下载压缩成功 (Base64&lt;1MB)</label>
                  <div className="text-[10px] text-purple-400 font-bold">
                    {node.content.downloadedImages.length} 张
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {node.content.downloadedImages.slice(0, 6).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-purple-500/30 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Downloaded ${idx + 1}`}
                        className="w-full h-full object-cover cursor-pointer"
                        
                      />
                      <div className="absolute top-1 right-1 bg-purple-500 text-white text-[8px] px-1.5 py-0.5 rounded font-bold">
                        JPG
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.downloadedImages.length > 6 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {node.content.downloadedImages.length - 6} 张...
                  </div>
                )}
              </div>
            )}

            {!isProcessing && (!node.content.inputImages || node.content.inputImages.length === 0) && (!node.content.uploadedUrls || node.content.uploadedUrls.length === 0) && (!node.content.downloadedImages || node.content.downloadedImages.length === 0) && (
              <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center">
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待处理</span>
                </div>
              </div>
            )}
          </div>
        )}

        {node.type === NodeType.VIDEO && (() => {
          // 自动获取上游节点的图片
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamNode = upstreamNodes.find(n => n.content.uploadedUrls);
          const displayImages = upstreamNode?.content?.uploadedUrls || [];

          return (
          <div className="space-y-3">
            {/* 输入图片预览 */}
            {displayImages.length > 0 && !node.content.videos && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                  输入图片 ({displayImages.length}张)
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {displayImages.slice(0, 6).map((url: string, idx: number) => (
                    <div key={idx} className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group">
                      <img src={url} alt={`Input ${idx + 1}`} className="w-full h-full object-cover" />
                      <div className="absolute top-1 left-1 bg-emerald-500 text-white text-[8px] font-black px-1.5 py-0.5 rounded">
                        图 {idx + 1}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(url)}
                          className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {displayImages.length > 6 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {displayImages.length - 6} 张...
                  </div>
                )}
              </div>
            )}

            {/* 生成的视频列表 */}
            {node.content.videos && node.content.videos.length > 0 && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">生成的视频 ({node.content.videos.length}个)</label>
                <div className="space-y-2">
                  {node.content.videos.map((video: any, idx: number) => (
                    <div key={idx} className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="text-[10px] text-emerald-400 font-bold">视频 {idx + 1}</div>
                        <a
                          href={video.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[10px] text-emerald-400 hover:text-emerald-300 transition-colors"
                        >
                          <ExternalLink size={12} />
                          打开
                        </a>
                      </div>
                      <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden group">
                        <video
                          src={video.url}
                          controls
                          className="w-full h-full object-cover"
                          preload="metadata"
                        />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                          <div className="pointer-events-auto">
                            <button
                              onClick={() => {
                                const videoElement = document.createElement('video');
                                videoElement.src = video.url;
                                videoElement.controls = true;
                                videoElement.autoplay = true;
                                videoElement.className = 'max-w-[90vw] max-h-[90vh]';

                                const overlay = document.createElement('div');
                                overlay.className = 'fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center';
                                overlay.onclick = () => {
                                  videoElement.pause();
                                  document.body.removeChild(overlay);
                                };
                                overlay.appendChild(videoElement);
                                document.body.appendChild(overlay);

                                videoElement.onclick = (e: MouseEvent) => e.stopPropagation();
                              }}
                              className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                              title="全屏播放"
                            >
                              <Maximize2 size={18} />
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="text-[9px] text-gray-500 truncate">
                        提示词: {video.prompt}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isProcessing && (
              <div className="flex flex-col items-center justify-center gap-2 py-6 bg-emerald-500/10 border border-emerald-500/20 rounded-lg">
                <ProgressIndicator
                  progressInfo={node.progressInfo}
                  defaultMessage="AI 正在生成视频"
                  color="emerald"
                />
                <span className="text-[10px] text-gray-500">
                  这可能需要几分钟时间
                </span>
              </div>
            )}

            {!isProcessing && displayImages.length === 0 && (!node.content.videos || node.content.videos.length === 0) && (
              <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center">
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              </div>
            )}
          </div>);
        })()}

        {/* 细节重绘节点（v3.4.0） */}
        {node.type === NodeType.DETAIL_REFINE && (
          <DetailRefineNodeWrapper
            node={node}
            onUpdateContent={onUpdateContent}
            onStatusChange={(status) => {
              // 更新节点状态
              setIsProcessing(status === 'processing');
            }}
            onImageClick={onImageClick} // ✨ 传递图片点击放大回调
          />
        )}
      </div>

      {/* Optimization Tooltip */}
      {optimizationTip && (
        <div className="absolute inset-0 bg-gray-950/95 backdrop-blur-md p-6 z-[110] flex flex-col justify-center animate-in fade-in zoom-in duration-200">
          <div className="flex items-center gap-2 mb-4">
            <Zap size={16} className="text-blue-500" />
            <span className="text-xs font-black text-white uppercase tracking-widest">AI 优化建议</span>
          </div>
          <div className="flex-1 overflow-y-auto mb-6 pr-2">
            <p className="text-xs text-gray-400 leading-relaxed italic">"{optimizationTip}"</p>
          </div>
          <div className="flex gap-3">
            <button 
              onClick={() => { onUpdateContent({ prompt: optimizationTip }); setOptimizationTip(null); }}
              className="flex-1 bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-black py-2.5 rounded-xl uppercase tracking-widest shadow-lg shadow-blue-600/20 transition-all"
            >
              采纳
            </button>
            <button 
              onClick={() => setOptimizationTip(null)}
              className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-[11px] font-black py-2.5 rounded-xl uppercase tracking-widest transition-all"
            >
              忽略
            </button>
          </div>
        </div>
      )}
    </div>

      {/* 三角按钮 - 节点下边框中间 */}
      <button
        className={`absolute w-5 h-5 rounded flex items-center justify-center transition-all shadow-lg border ${
          showParams
            ? 'bg-blue-500 hover:bg-blue-400 text-white border-blue-300'
            : 'bg-gray-800 hover:bg-gray-700 text-gray-300 border-gray-600'
        }`}
        style={{
          left: node.position.x + nodeSize.width / 2 - 10, // 居中，减去按钮一半宽度
          top: node.position.y + (nodeRef.current?.offsetHeight || nodeSize.height) + 2, // 节点底部下方2px
          zIndex: isSelected ? 102 : 3, // 相对于父节点标题（z-index: 101/2）+ 1
        }}
        onClick={handleToggleParams}
        title={showParams ? "收起参数" : "展开参数"}
      >
        {showParams ? (
          <ChevronUp size={12} strokeWidth={3} />
        ) : (
          <ChevronDown size={12} strokeWidth={3} />
        )}
      </button>

      {/* 悬停式参数浮层 */}
      <div
        ref={paramsRef}
        data-node-id={node.id}
        className={`absolute bg-[#1a1a1a] border border-gray-700 rounded-xl shadow-2xl p-4 space-y-3 transition-all duration-300 ease-in-out ${
          showParams ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
        style={{
          left: node.position.x,
          top: node.position.y + (nodeRef.current?.offsetHeight || nodeSize.height) + 10, // 所有节点统一10px间距
          width: `${nodeSize.width}px`, // 跟随节点宽度
          zIndex: showParams ? 200 : 50, // 显示时确保可交互
        }}
        onMouseDown={(e) => handleParamsInteraction(e)}
        onClick={(e) => handleParamsInteraction(e)}
        onKeyDown={(e) => handleParamsInteraction(e)}
      >
          {/* 根据节点类型显示不同的参数配置内容 */}
          {node.type === NodeType.SCRIPT && (
            <div className="space-y-3">
              <GenerateButton label="提取角色与场景" disabled={isProcessing || !node.content.text} onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {(node.type === NodeType.CHARACTER || node.type === NodeType.SCENE) && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>名称</label>
                  <input
                    type="text"
                    className={FORM_STYLES.input}
                    value={node.content.name || ''}
                    onChange={(e) => {
                      onUpdateContent({ name: e.target.value });
                      handleParamsInteraction();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                  />
                </div>
                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>风格</label>
                  <select
                    className={FORM_STYLES.select}
                    value={node.content.style}
                    onChange={(e) => {
                      onUpdateContent({ style: e.target.value });
                      handleParamsInteraction();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                  </select>
                </div>

                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>画面比例</label>
                  <select
                    className={FORM_STYLES.select}
                    value={node.content.aspectRatio || '16:9'}
                    onChange={(e) => {
                      onUpdateContent({ aspectRatio: e.target.value });
                      handleParamsInteraction();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <option value="16:9">16:9 (横屏)</option>
                    <option value="9:16">9:16 (竖屏)</option>
                    <option value="1:1">1:1 (方形)</option>
                    <option value="4:3">4:3 (传统)</option>
                  </select>
                </div>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'gemini-3-pro-image-preview'}
                  onChange={(e) => {
                    onUpdateContent({ model: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>上传参考图</label>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  id={`upload-${node.id}`}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        const base64 = event.target?.result as string;
                        onUpdateContent({ image: base64 });
                        handleParamsInteraction();
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
                <label
                  htmlFor={`upload-${node.id}`}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-900 border border-gray-800 rounded-lg text-xs text-gray-400 hover:bg-gray-800 hover:border-gray-600 transition-all cursor-pointer"
                >
                  <Upload size={14} />
                  选择图片文件
                </label>
              </div>

              <EditPromptButton onClick={handleOpenPromptEditor} />
              <GenerateButton label="立即生成" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {/* 其他节点类型的参数配置 */}
          {node.type === NodeType.BLEND && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <div className="flex items-center justify-between">
                  <label className={FORM_STYLES.label}>补充说明</label>
                  <TemplateButtons
                    onLoadTemplate={() => setShowLoadTemplate(true)}
                    onSaveTemplate={() => setShowSaveTemplate(true)}
                  />
                </div>
                <textarea
                  className={`${FORM_STYLES.textarea} h-20`}
                  placeholder="描述角色在场景中的位置、姿态、动作..."
                  value={node.content.userNote || ''}
                  onChange={(e) => {
                    onUpdateContent({ userNote: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'gemini-3-pro-image-preview'}
                  onChange={(e) => {
                    onUpdateContent({ model: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>图片比例</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.aspectRatio || '16:9'}
                  onChange={(e) => {
                    onUpdateContent({ aspectRatio: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="16:9">16:9 横屏</option>
                  <option value="9:16">9:16 竖屏</option>
                  <option value="1:1">1:1 正方形</option>
                  <option value="4:3">4:3 传统</option>
                </select>
              </div>

              <GenerateButton label="溶图融合" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.DIRECTOR && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>镜头角度</label>
                  <select
                    className={FORM_STYLES.select}
                    value={node.content.cameraAngle || '平视角度'}
                    onChange={(e) => {
                      onUpdateContent({ cameraAngle: e.target.value });
                      handleParamsInteraction();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {CAMERA_ANGLES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </div>
                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>景别</label>
                  <select
                    className={FORM_STYLES.select}
                    value={node.content.shotSize || '中景镜头'}
                    onChange={(e) => {
                      onUpdateContent({ shotSize: e.target.value });
                      handleParamsInteraction();
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {SHOT_SIZES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'gemini-3-pro-image-preview'}
                  onChange={(e) => {
                    onUpdateContent({ model: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>

              <EditPromptButton onClick={handleOpenPromptEditor} />
              <GenerateButton label="生成镜头" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.STORYBOARD && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'gemini-3-pro-image-preview'}
                  onChange={(e) => {
                    onUpdateContent({ model: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {IMAGE_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>图片比例</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.aspectRatio || '16:9'}
                  onChange={(e) => {
                    onUpdateContent({ aspectRatio: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="16:9">16:9 横屏</option>
                  <option value="9:16">9:16 竖屏</option>
                  <option value="1:1">1:1 正方形</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>补充说明</label>
                <textarea
                  className={`${FORM_STYLES.textarea} h-20`}
                  placeholder="描述分镜要求。为避免人物崩坏，请详细描述角色特征，如：保持角色XXX的圆脸/方脸、大眼睛/小眼睛、黑色短发/长发、蓝色西装/粉色长裙严格一致，禁止五官变形。"
                  value={node.content.userNote || ''}
                  onChange={(e) => {
                    onUpdateContent({ userNote: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
              </div>

              <EditPromptButton onClick={handleOpenPromptEditor} />
              <GenerateButton label="生成分镜" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.SUPER_RES && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>画风类型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.artStyle || '电影概念艺术'}
                  onChange={(e) => {
                    onUpdateContent({ artStyle: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="电影概念艺术">🎬 电影概念艺术</option>
                  <option value="真人写实">📷 真人写实</option>
                  <option value="日漫">🇯🇵 日漫风格</option>
                  <option value="韩漫">🇰🇷 韩漫风格</option>
                  <option value="国漫">🇨🇳 国漫风格</option>
                  <option value="皮克斯">🎨 皮克斯3D</option>
                  <option value="美漫">🦸 美漫风格</option>
                  <option value="水彩插画">🖌️ 水彩插画</option>
                  <option value="油画">🎨 油画风格</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>超分倍率</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.scale || 2}
                  onChange={(e) => {
                    onUpdateContent({ scale: parseInt(e.target.value) });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value={2}>2x 超分</option>
                  <option value={4}>4x 超分</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>补充说明</label>
                <textarea
                  className={`${FORM_STYLES.textarea} h-20`}
                  placeholder="描述超分处理的特殊要求，如增强细节、保持色彩等..."
                  value={node.content.userNote || ''}
                  onChange={(e) => {
                    onUpdateContent({ userNote: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
              </div>

              <GenerateButton label="超分处理" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.IMAGE_EDIT && (
            <div className="space-y-3">
              <div className="text-[10px] text-gray-400">
                已选择: {(node.content.selectedCells || []).length} 个格子
                {(node.content.selectedCells || []).length > 0 && (
                  <span className="ml-2 text-blue-400">
                    ({(node.content.selectedCells || []).join(', ')})
                  </span>
                )}
              </div>

              <GenerateButton label="裁剪内容" onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.UPLOAD && (
            <div className="space-y-3">
              {/* 上传功能区 */}
              <div className="space-y-2">
                <div className="text-[10px] text-gray-400">
                  待上传: {node.content.inputImages?.length || 0} 张图片 (Base64)
                </div>
                <GenerateButton label="上传到服务器" onClick={handleAction} nodeColor={nodeColor} />
              </div>

              {/* 分隔线 */}
              <div className="border-t border-gray-800"></div>

              {/* 下载功能区 */}
              <div className="space-y-2">
                <label className={FORM_STYLES.label}>下载并压缩图片</label>
                <div className="text-[9px] text-gray-500 mb-2">
                  上游图片URL: {allNodes.filter(n => node.inputIds?.includes(n.id)).filter(n => n.content.image || n.content.uploadedUrls).length || 0} 张
                </div>
                <textarea
                  className={FORM_STYLES.textarea}
                  placeholder="手动输入图片URL（每行一个）"
                  rows={3}
                  value={node.content.manualUrls || ''}
                  onChange={(e) => {
                    onUpdateContent({ manualUrls: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
                <div className="text-[9px] text-gray-500">
                  下载URL图片并压缩至&lt;1MB (JPG格式)
                </div>
                <button
                  onClick={async () => {
                    handleParamsInteraction();

                    // 获取上游节点
                    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

                    // 收集所有URL来源
                    const urls: string[] = [];

                    // 1. 从上游节点获取URL
                    upstreamNodes.forEach(n => {
                      if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
                        urls.push(...n.content.uploadedUrls);
                      } else if (n.content.image && typeof n.content.image === 'string' && n.content.image.startsWith('http')) {
                        urls.push(n.content.image);
                      }
                    });

                    // 2. 从手动输入获取URL
                    if (node.content.manualUrls) {
                      const manualUrls = node.content.manualUrls
                        .split('\n')
                        .map((u: string) => u.trim())
                        .filter((u: string) => u.startsWith('http'));
                      urls.push(...manualUrls);
                    }

                    if (urls.length === 0) {
                      alert('没有可下载的图片URL');
                      return;
                    }

                    // 调用下载压缩功能
                    setIsProcessing(true);
                    setUploadProgress(0);

                    try {
                      const { downloadAndCompressImage } = await import('../services/geminiService');
                      const compressedImages = await downloadAndCompressImage(urls, (progress) => {
                        setUploadProgress(progress);
                      });

                      // 🔧 保留其他字段
                      onUpdateContent({
                        ...node.content,
                        downloadedImages: compressedImages,
                        image: compressedImages[0], // 第一张作为主输出
                        successCount: compressedImages.length,
                        totalCount: urls.length
                      });
                    } catch (error) {
                      console.error('下载压缩失败:', error);
                      alert(`下载压缩失败: ${error}`);
                    } finally {
                      setIsProcessing(false);
                      setUploadProgress(0);
                    }
                  }}
                  className="w-full px-4 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-lg text-[11px] font-bold hover:from-purple-700 hover:to-indigo-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={isProcessing}
                >
                  {isProcessing ? '下载压缩中...' : '下载并压缩'}
                </button>
              </div>
            </div>
          )}

          {node.type === NodeType.DETAIL_REFINE && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>修复强度</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.intensity || 'medium'}
                  onChange={(e) => {
                    onUpdateContent({ intensity: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="light">轻度修复 (去噪0.3)</option>
                  <option value="medium">中度修复 (去噪0.5)</option>
                  <option value="heavy">重度修复 (去噪0.7)</option>
                </select>
                <div className="text-[9px] text-gray-500 mt-1">
                  {node.content.intensity === 'light' && '适合轻微瑕疵'}
                  {node.content.intensity === 'medium' && '适合常见瑕疵问题'}
                  {node.content.intensity === 'heavy' && '适合严重画质问题'}
                </div>
              </div>

              {/* ✨ 正向提示词 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>正向提示词</label>
                <textarea
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                  rows={3}
                  placeholder="例如：丰富的细节，8k，细节明确，高清，精致"
                  value={node.content.positivePrompt || ''}
                  onChange={(e) => {
                    onUpdateContent({ positivePrompt: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
                <div className="text-[9px] text-gray-500 mt-1">
                  描述你希望修复后的图片效果（留空则使用默认）
                </div>
              </div>

              {/* ✨ 负向提示词 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>负向提示词</label>
                <textarea
                  className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                  rows={2}
                  placeholder="例如：丑陋的，残缺的，低质量，模糊"
                  value={node.content.negativePrompt || ''}
                  onChange={(e) => {
                    onUpdateContent({ negativePrompt: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                />
                <div className="text-[9px] text-gray-500 mt-1">
                  描述你不想要的画面效果（留空则使用默认）
                </div>
              </div>

              <div className="p-3 bg-gray-800/50 rounded-lg text-[10px] text-gray-400 leading-relaxed">
                <div className="font-bold text-yellow-400 mb-1">💡 使用说明：</div>
                <div className="space-y-0.5 ml-1">
                  <div>• 基于 WAN 2.2 超强细节重绘工作流</div>
                  <div>• 支持自定义提示词控制修复效果</div>
                  <div>• 自动2倍超分辨率放大</div>
                  <div>• 建议从轻度开始尝试</div>
                </div>
              </div>

              <GenerateButton
                label="开始修复"
                disabled={isProcessing || (() => {
                  // 检查是否有输入图片：已保存的 inputImage 或上游节点的图片
                  if (node.content.inputImage) return false;

                  // 检查上游节点是否有图片
                  const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                  const hasUpstreamImage = upstreamNodes.some(n =>
                    n.content.image ||
                    n.content.uploadedUrls?.length > 0 ||
                    n.content.outputImage
                  );

                  return !hasUpstreamImage; // 如果没有上游图片，则禁用按钮
                })()}
                onClick={handleAction}
                nodeColor={nodeColor}
              />
            </div>
          )}

          {node.type === NodeType.VIDEO && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>视频生成模式</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.mode || VideoGenerationMode.FIRST_FRAME}
                  onChange={(e) => {
                    onUpdateContent({ mode: e.target.value as VideoGenerationMode });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {VIDEO_MODES.map(mode => {
                    const selectedModel = node.content.model || 'veo3.1-pro';
                    const supportedModes = MODEL_MODE_SUPPORT[selectedModel] || [];
                    const isSupported = supportedModes.includes(mode.id);

                    return (
                      <option key={mode.id} value={mode.id} disabled={!isSupported}>
                        {mode.label} {!isSupported && '(不支持)'}
                      </option>
                    );
                  })}
                </select>
                <div className="text-[9px] text-gray-500 mt-1">
                  {VIDEO_MODES.find(m => m.id === (node.content.mode || VideoGenerationMode.FIRST_FRAME))?.description}
                </div>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'veo3.1-pro'}
                  onChange={(e) => {
                    const newModel = e.target.value;
                    const supportedModes = MODEL_MODE_SUPPORT[newModel] || [];
                    const currentMode = node.content.mode || VideoGenerationMode.FIRST_FRAME;

                    // 如果当前模式不被新模型支持，切换到该模型支持的第一个模式
                    const newMode = supportedModes.includes(currentMode)
                      ? currentMode
                      : supportedModes[0];

                    onUpdateContent({ model: newModel, mode: newMode });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {VIDEO_MODELS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>画幅比例</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.aspectRatio || '16:9'}
                  onChange={(e) => {
                    onUpdateContent({ aspectRatio: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="16:9">16:9 横屏</option>
                  <option value="9:16">9:16 竖屏短剧</option>
                  <option value="1:1">1:1 正方形</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>镜头选择</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.cameraMovement || '静态'}
                  onChange={(e) => {
                    onUpdateContent({ cameraMovement: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {CAMERA_MOVEMENTS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
                <div className="text-[9px] text-gray-500 mt-1">
                  {CAMERA_MOVEMENTS.find(m => m.value === (node.content.cameraMovement || '静态'))?.desc}
                </div>
              </div>

              {/* 首尾帧模式：图片顺序调整 */}
              {(node.content.mode || VideoGenerationMode.FIRST_FRAME) === VideoGenerationMode.FIRST_LAST_FRAME && (() => {
                const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                const upstreamNode = upstreamNodes.find(n => n.content.uploadedUrls);
                const imageUrls = upstreamNode?.content?.uploadedUrls || [];
                const frameOrder = node.content.frameOrder || [0, Math.max(0, imageUrls.length - 1)];

                return (
                  <div className={FORM_STYLES.fieldWrapper}>
                    <label className={FORM_STYLES.label}>帧顺序调整</label>

                    {/* 缩略图预览 */}
                    {imageUrls.length >= 2 && (
                      <div className="flex items-center gap-2 mb-2">
                        {/* 首帧缩略图 */}
                        <div className="flex flex-col gap-1 flex-1">
                          <div className="text-[9px] text-gray-500">首帧</div>
                          <div className="relative aspect-video bg-gray-900 rounded border border-emerald-500/50 overflow-hidden">
                            <img
                              src={imageUrls[frameOrder[0]]}
                              alt="首帧"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-1 left-1 bg-emerald-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">
                              #{frameOrder[0] + 1}
                            </div>
                          </div>
                        </div>

                        {/* 交换按钮 */}
                        <button
                          onClick={() => {
                            onUpdateContent({ frameOrder: [frameOrder[1], frameOrder[0]] });
                            handleParamsInteraction();
                          }}
                          className="px-2 py-1 bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 rounded text-emerald-400 text-xs font-bold transition-colors"
                          title="交换首尾帧"
                        >
                          ⇄
                        </button>

                        {/* 尾帧缩略图 */}
                        <div className="flex flex-col gap-1 flex-1">
                          <div className="text-[9px] text-gray-500">尾帧</div>
                          <div className="relative aspect-video bg-gray-900 rounded border border-emerald-500/50 overflow-hidden">
                            <img
                              src={imageUrls[frameOrder[1]]}
                              alt="尾帧"
                              className="w-full h-full object-cover"
                            />
                            <div className="absolute top-1 left-1 bg-emerald-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">
                              #{frameOrder[1] + 1}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 提示信息 */}
                    {imageUrls.length < 2 && (
                      <div className="text-[10px] text-gray-500 bg-gray-900/50 rounded px-2 py-1.5">
                        需要至少2张图片才能使用首尾帧模式
                      </div>
                    )}
                  </div>
                );
              })()}

              <EditPromptButton onClick={handleOpenPromptEditor} />

              {(() => {
                // 检查勾选图片数量要求
                const currentMode = node.content.mode || VideoGenerationMode.FIRST_FRAME;

                // 从素材弹窗获取勾选的图片数量
                const materialPanel = materialPanels?.get(node.id);
                const selectedCount = materialPanel?.materials.filter(m => m.selected).length || 0;

                // 根据模式判断是否满足要求
                let hasEnoughImages = true;
                let errorMessage = '';

                switch (currentMode) {
                  case VideoGenerationMode.FIRST_FRAME:
                    if (selectedCount === 0) {
                      hasEnoughImages = false;
                      errorMessage = '请选定1张图片';
                    }
                    break;
                  case VideoGenerationMode.FIRST_LAST_FRAME:
                    if (selectedCount < 2) {
                      hasEnoughImages = false;
                      errorMessage = '请选定至少2张图片';
                    }
                    break;
                  case VideoGenerationMode.FRAME_SEQUENCE:
                    if (selectedCount < 3) {
                      hasEnoughImages = false;
                      errorMessage = '请选定至少3张图片';
                    }
                    break;
                  case VideoGenerationMode.TEXT_TO_VIDEO:
                    // 文字生成模式无需图片
                    hasEnoughImages = true;
                    break;
                }

                return (
                  <>
                    {!hasEnoughImages && (
                      <div className="text-[10px] text-orange-400 bg-orange-500/10 border border-orange-500/20 rounded px-2 py-1.5">
                        {errorMessage}
                      </div>
                    )}
                    <GenerateButton
                      label="生成视频"
                      disabled={isProcessing || !hasEnoughImages}
                      onClick={handleAction}
                      nodeColor={nodeColor}
                    />
                  </>
                );
              })()}
            </div>
          )}
        </div>

      {/* 保存模板弹窗 */}
      {showSaveTemplate && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center"
          onClick={() => setShowSaveTemplate(false)}
        >
          <div
            className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl p-6 w-[400px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <BookmarkPlus size={24} className="text-green-500" />
              <h3 className="text-lg font-black text-white uppercase tracking-wider">保存为模板</h3>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 mb-2 block">模板名称</label>
                <input
                  type="text"
                  className="w-full bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-green-500"
                  placeholder="例如:霸道总裁男主"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
              <div className="flex gap-3">
                <button
                  onClick={handleSaveTemplate}
                  className="flex-1 bg-green-600 hover:bg-green-500 text-white text-sm font-bold py-2.5 rounded-xl uppercase tracking-wider transition-all"
                >
                  保存
                </button>
                <button
                  onClick={() => setShowSaveTemplate(false)}
                  className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-2.5 rounded-xl uppercase tracking-wider transition-all"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 加载模板弹窗 */}
      {showLoadTemplate && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center"
          onClick={() => setShowLoadTemplate(false)}
        >
          <div
            className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl p-6 w-[500px] max-h-[70vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <Bookmark size={24} className="text-blue-500" />
              <h3 className="text-lg font-black text-white uppercase tracking-wider">加载模板</h3>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2">
              {templates
                .filter((t) => t.category === node.type)
                .map((template) => (
                  <button
                    key={template.id}
                    onClick={() => handleLoadTemplate(template.id)}
                    className="w-full text-left bg-gray-900/50 border border-gray-800 rounded-xl p-3 hover:border-gray-600 transition-all"
                  >
                    <div className="flex items-start justify-between mb-1">
                      <h4 className="text-sm font-bold text-white">{template.name}</h4>
                      <span className="text-[10px] text-gray-500">
                        {new Date(template.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 line-clamp-2">{template.content}</p>
                  </button>
                ))}

              {templates.filter((t) => t.category === node.type).length === 0 && (
                <div className="flex flex-col items-center justify-center py-8 text-gray-600">
                  <Bookmark size={40} strokeWidth={1} />
                  <p className="mt-3 text-sm">暂无该类型的模板</p>
                </div>
              )}
            </div>
            <button
              onClick={() => setShowLoadTemplate(false)}
              className="mt-4 w-full bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-2.5 rounded-xl uppercase tracking-wider transition-all"
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* 提示词编辑窗口 - 使用 Portal 挂载到 document.body */}
      {showPromptEditor && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowPromptEditor(false)}
        >
          <div
            className="w-[700px] bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <svg className="w-6 h-6 text-blue-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
                <h3 className="text-lg font-black text-white uppercase tracking-wider">编辑提示词</h3>
              </div>
              <button
                onClick={() => setShowPromptEditor(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            {/* v3.0.5 分镜展开模式: 宫格数量选择器 */}
            {expandGridCellIndex !== null && (
              <div className="mb-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-2 h-2 bg-purple-500 rounded-full animate-pulse"></div>
                  <span className="text-sm text-purple-400 font-bold">分镜展开模式</span>
                  <span className="text-xs text-gray-500">第 {expandGridCellIndex} 格</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs text-gray-400 font-bold">宫格数量:</label>
                  <select
                    className="flex-1 bg-gray-900 border border-purple-500/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    value={expandGridCount}
                    onChange={(e) => setExpandGridCount(Number(e.target.value) as 4 | 9)}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <option value={4}>4宫格 (2×2)</option>
                    <option value={9}>9宫格 (3×3)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto mb-4 space-y-4">
              {/* 上游提示词显示区域 */}
              {upstreamPrompts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-gray-400 font-bold uppercase tracking-wider">
                    <ChevronRight size={14} />
                    上游节点提示词
                  </div>
                  <div className="space-y-2">
                    {upstreamPrompts.map((upstream, idx) => (
                      <div key={idx} className="bg-gray-900/50 border border-gray-800 rounded-lg p-3">
                        <div className="text-xs text-blue-400 font-bold mb-2">{upstream.nodeName}</div>
                        <div className="text-xs text-gray-400 leading-relaxed font-mono whitespace-pre-wrap max-h-32 overflow-y-auto">
                          {upstream.prompt}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-gray-800 pt-3 mt-3">
                    <div className="text-xs text-gray-500 font-bold uppercase tracking-wider mb-2">当前节点提示词</div>
                  </div>
                </div>
              )}

              {/* 当前节点提示词编辑 */}
              <textarea
                className="w-full h-[400px] bg-gray-900 border border-gray-800 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none font-mono"
                placeholder="在此输入或编辑提示词内容..."
                value={editingPrompt}
                onChange={(e) => setEditingPrompt(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onWheel={(e) => e.stopPropagation()}
                autoFocus
              />
              <div className="mt-2 text-xs text-gray-500">
                字符数: {editingPrompt.length}
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={handleSavePrompt}
                className="flex-1 bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
              >
                保存
              </button>
              <button
                onClick={() => setShowPromptEditor(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default React.memo(NodeCard, (prevProps, nextProps) => {
  // 自定义比较函数：只有这些属性改变时才重新渲染
  // 忽略回调函数的引用变化和 scale 变化（scale 用 ref 保存）

  // 如果节点 ID 不同，肯定要重渲染
  if (prevProps.node.id !== nextProps.node.id) return false;

  // 🔢 版本号变化 → 重渲染（强制更新机制）
  if (prevProps.node.version !== nextProps.node.version) {
    console.log(`🔄 [版本更新] 节点 ${prevProps.node.id} 版本变化: ${prevProps.node.version} → ${nextProps.node.version}`);
    return false;
  }

  // 位置改变 → 重渲染
  if (prevProps.node.position.x !== nextProps.node.position.x ||
      prevProps.node.position.y !== nextProps.node.position.y) {
    return false;
  }

  // 尺寸改变 → 重渲染
  if (prevProps.node.size?.width !== nextProps.node.size?.width ||
      prevProps.node.size?.height !== nextProps.node.size?.height) {
    return false;
  }

  // 状态改变 → 重渲染
  if (prevProps.node.status !== nextProps.node.status ||
      prevProps.node.locked !== nextProps.node.locked) {
    return false;
  }

  // 选中状态改变 → 重渲染
  if (prevProps.isSelected !== nextProps.isSelected) {
    return false;
  }

  // **关键**：比较整个 content 对象的引用
  // updateNodeContent 每次都创建新对象，所以引用比较能检测所有字段变化
  if (prevProps.node.content !== nextProps.node.content) {
    return false;
  }

  // 🔗 连接关系变化 → 重渲染（影响缩略图预览）
  if (prevProps.node.inputIds?.length !== nextProps.node.inputIds?.length ||
      prevProps.node.outputIds?.length !== nextProps.node.outputIds?.length) {
    return false;
  }

  // 检查 inputIds 数组内容是否变化
  if (prevProps.node.inputIds && nextProps.node.inputIds) {
    const prevInputs = [...prevProps.node.inputIds].sort().join(',');
    const nextInputs = [...nextProps.node.inputIds].sort().join(',');
    if (prevInputs !== nextInputs) {
      return false;
    }
  }

  // 输入节点数量变化 → 重渲染（影响预览图）
  if (prevProps.allNodes.length !== nextProps.allNodes.length) {
    return false;
  }

  // 模板数量变化 → 重渲染
  if (prevProps.templates.length !== nextProps.templates.length) {
    return false;
  }

  // 素材弹窗变化 → 重渲染
  if (prevProps.materialPanels !== nextProps.materialPanels) {
    return false;
  }

  // **忽略 scale 变化**（现在用 ref 保存了）
  // **忽略所有回调函数的引用变化**

  // 所有关键属性都相同 → 跳过重渲染
  return true;
});
