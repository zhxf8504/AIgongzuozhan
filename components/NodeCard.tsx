import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { NodeData, NodeType, StyleType, EngineType, VideoGenerationMode, MaterialItem, Connection, BlendImage } from '../types';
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
  AlertTriangle,
  Film,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Copy,
  RotateCcw
} from 'lucide-react';
import { analyzeScript, generateImagePrompt, generateImage, optimizePrompt, generateBlendPrompt, generateBlendImage, generateDirectorPrompt, generateDirectorImage, generateStoryboardPrompt, generateStoryboardImage, upscaleImage, upscaleImageWithVolcano, uploadImage, generateVideoPrompt, generateVideo } from '../services/geminiService';

import { hasSeedancePermission, getCurrentUser, UserInfo } from '../services/authService';
import { STYLES, ENGINES, CAMERA_ANGLES, SHOT_SIZES, ANGLE_EN_MAP, SHOT_SIZE_EN_MAP, IMAGE_MODELS, VIDEO_MODELS, VIDEO_MODES, MODEL_MODE_SUPPORT, CAMERA_MOVEMENTS } from '../constants';
import { base64ToBlobUrl, revokeBlobUrl, isBase64Image } from '../utils/imageUtils';
import { taskQueue } from '../services/queue/TaskQueueManager';
import { autoSaveGeneratedMedia } from '../services/autoSaveService';
import { DetailRefineNodeWrapper } from './DetailRefineNodeWrapper';
import { MultiAngleNode } from './nodes/MultiAngleNode';
import { ImageAnnotationEditor } from './ImageAnnotationEditor';
import { BlendNodeOutput, BlendNodeParams } from './nodes/BlendNode';
import { PositionControlNode } from './nodes/PositionControlNode';
import { getDynamicPrice, getDynamicPriceSync } from '../services/pricingService';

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
  // v4.5：consume 成功返回 recordId（用于成功结算 settle / 失败兜底退点绑定），失败返回 null
  onConsumePoints: (amount: number, description?: string) => Promise<number | null>;
  onRefundPoints: (amount: number, description?: string) => Promise<void>;
  // v4.5：图片生成成功后标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
  onSettlePoints?: (consumeRecordId: number) => Promise<void>;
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
  user?: UserInfo; // 用户信息，用于权限检查
}

// 防抖 Hook
function useDebounce<T extends (...args: any[]) => any>(callback: T, delay: number) {
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  return useCallback((...args: Parameters<T>) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }
    timeoutRef.current = setTimeout(() => {
      callback(...args);
    }, delay);
  }, [callback, delay]);
}

// 获取节点的有效输出图片：优先返回生成图，没有则返回参考图（仅角色/场景/物品节点）
function getNodeOutputImage(node: NodeData): string | undefined {
  if (node.content.image) return node.content.image;
  if ((node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && node.content.referenceImage) {
    return node.content.referenceImage;
  }
  // 3D 站位控制节点：导出视角图作为对外输出
  if (node.type === NodeType.POSITION_CONTROL && node.content.exports?.currentViewImage) {
    const v = node.content.exports.currentViewImage;
    return `data:${v.mimeType};base64,${v.data}`;
  }
  return undefined;
}

// 将比例字符串（如 '9:16'、'16:9'）转换为 CSS aspectRatio 值
// 兼容 '1536x1024'、'1024x1536' 等像素尺寸
function parseAspectRatio(ratio: string | undefined | null): string {
  if (!ratio || typeof ratio !== 'string') return '16 / 9';
  // 支持 '16:9' 格式
  if (ratio.includes(':')) {
    const [w, h] = ratio.split(':').map(s => Number(s.trim()));
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return `${w} / ${h}`;
    }
  }
  // 支持 '1536x1024' 格式
  if (ratio.includes('x')) {
    const [w, h] = ratio.split('x').map(s => Number(s.trim()));
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return `${w} / ${h}`;
    }
  }
  return '16 / 9';
}

// 从节点内容中读取比例（兼容 aspectRatio、ratio、resolution 等字段）
function getNodeAspectRatio(node: NodeData): string {
  const c = node.content || {};
  // 优先级：显式 aspectRatio > ratio > videoRatio > resolution（像素）
  return parseAspectRatio(
    c.aspectRatio || c.ratio || c.videoRatio || c.resolution || '16:9'
  );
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

// 退点失败徽标组件
const RefundFailureBadge: React.FC<{
  nodeId: string;
  onRetryRefund: (nodeId: string, amount: number) => void;
  amount?: number;
  errorMessage?: string;
}> = ({ nodeId, onRetryRefund, amount, errorMessage }) => {
  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (amount && amount > 0) {
      onRetryRefund(nodeId, amount);
    }
  };

  return (
    <div className="flex items-center gap-1 bg-red-500/20 border border-red-500/40 rounded px-1.5 py-0.5">
      <AlertTriangle size={10} className="text-red-400" />
      <span className="text-[9px] text-red-400 font-medium">退点失败</span>
      <button
        onClick={handleRetry}
        className="text-[9px] text-red-300 hover:text-white underline ml-0.5"
        title={errorMessage || '点击重试退点'}
      >
        重试
      </button>
    </div>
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
        : `bg-${nodeColor}-600/80 text-white border border-${nodeColor}-400 hover:bg-${nodeColor}-600 hover:border-${nodeColor}-300`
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
  onRefundPoints,
  onSettlePoints,
  onBatchAddNodes,
  onContextMenu,
  onImageClick,
  onSaveTemplate,
  templates,
  scale,
  materialPanels,
  onCreateExpandPanel, // v3.0.5
  onUpdateExpandPanelImage, // v3.0.5 异步更新图片
  user // 用户信息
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

  // ========== 组件挂载状态标记，用于清理 setInterval ==========
  const isMountedRef = useRef(true);
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
  // ⚠️ 已禁用自动轮询（降低API请求频率，避免429错误）
  // 如需查看任务统计，请手动刷新或使用任务管理抽屉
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

    // ❌ 已禁用自动轮询（原：每 2 秒更新一次）
    // const timer = setInterval(updateTaskStats, 2000);
    // return () => clearInterval(timer);
  }, [node.id, node.type]);

  // ========== 任务轮询 useEffect（P1 #10 收尾修复） ==========
  // 当节点有 taskId 且正在处理时，启动轮询
  useEffect(() => {
    const taskId = node.content?.taskId;
    if (!taskId || !isProcessing) return;

    const nodeType = node.type;
    const isDetailView = nodeType === NodeType.DETAIL_REFINE;
    const isMultiView = nodeType === NodeType.MULTI_ANGLE;
    const isSeedance = nodeType === NodeType.ZIYOU_VIDEO;

    if (!isDetailView && !isMultiView && !isSeedance) return;

    // 根据节点类型确定轮询间隔
    const pollIntervalMs = isSeedance ? 10000 : 120000; // Seedance 10s, 其他 2min
    // v4.5 兜底退点时序安全：真人模型(ZIYOU_VIDEO)轮询上限 10 分钟，必须 < 后端兜底退点窗口 15 分钟，
    // 确保「成功 → settle」一定先于兜底误退。
    const maxWaitMs = 600 * 1000; // 10min（Seedance/DETAIL_REFINE/MULTI_ANGLE 统一）
    const pollStartTime = Date.now();

    const pollTaskStatus = async () => {
      // 组件已卸载，清理定时器并退出
      if (!isMountedRef.current) {
        clearInterval(pollTimer);
        return;
      }

      // 超时检查
      if (Date.now() - pollStartTime > maxWaitMs) {
        clearInterval(pollTimer);
        console.warn(`[轮询] ${nodeType} 等待超时（${maxWaitMs / 1000}秒），停止轮询`);
        if (isSeedance) {
          onUpdateContent({
            ...node.content,
            status: 'timeout',
            errorMessage: `生成超时（已等待10分钟）\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。\n任务ID: ${taskId}`,
            taskId,
          });
          setIsProcessing(false);
          alert(`⏱️ 生成超时（10分钟）\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。\n任务ID: ${taskId}`);
        }
        return;
      }

      try {
        let statusResponse;
        let task;

        if (isSeedance) {
          // Seedance 使用 /api/proxy/runninghub/query
          const token = localStorage.getItem('dazzling_star_token');
          statusResponse = await fetch('/api/proxy/runninghub/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ taskId }),
          });
          if (!statusResponse.ok) return;
          task = await statusResponse.json();
          console.log(`📊 [Seedance 2.0 真人模型] 状态:`, task.status);

          if (task.status === 'SUCCESS' && task.results && task.results.length > 0) {
            clearInterval(pollTimer);
            const videoResult = task.results.find((r: any) => r.outputType === 'mp4') || task.results[0];
            const videoUrl = videoResult.url;
            onUpdateContent({ ...node.content, videos: [{ url: videoUrl, prompt: '' }], status: 'completed', taskId });
            console.log('✅ [Seedance 2.0 真人模型] 完成:', taskId);

            // v4.5：生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退。
            // ⚠️ resume 路径下内存 ref 已被刷新重置，必须从持久化的 node.content.consumeRecordId 取值。
            const settleRecordId = consumeRecordIdRef.current || node.content?.consumeRecordId;
            if (onSettlePoints && settleRecordId) {
              onSettlePoints(settleRecordId).catch(() => {});
            }

            if (videoUrl) {
              autoSaveGeneratedMedia({
                mediaUrl: videoUrl,
                mediaType: 'video',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }

            setIsProcessing(false);
          } else if (task.status === 'FAILED') {
            clearInterval(pollTimer);
            if (refundedRef.current) {
              console.log('[RH 轮询] 已处理过失败，跳过');
              setIsProcessing(false);
              return;
            }
            refundedRef.current = true;

            const rawErrMsg = task.errorMessage || task.message || task.error || '真人模型生成失败';
            let userFriendlyMsg = rawErrMsg;
            let suggestedActions = '';

            if (rawErrMsg.includes('image') || rawErrMsg.includes('picture') || rawErrMsg.includes('图片') || rawErrMsg.includes('load')) {
              suggestedActions = '\n\n建议：\n1. 检查参考图片是否为有效格式（JPG/PNG）\n2. 尝试更换图片或使用其他图片源节点\n3. 检查图片URL是否可访问';
            } else if (rawErrMsg.includes('timeout') || rawErrMsg.includes('timeout')) {
              suggestedActions = '\n\n建议：\n1. 网络不稳定导致请求超时\n2. RunningHub 服务响应缓慢\n3. 请稍后重试';
            } else if (rawErrMsg.includes('model') || rawErrMsg.includes('workflow') || rawErrMsg.includes('节点')) {
              suggestedActions = '\n\n建议：\n1. 当前工作流或模型可能配置异常\n2. 尝试切换不同的模型或分辨率\n3. 联系管理员检查工作流配置';
            } else if (rawErrMsg.includes('quota') || rawErrMsg.includes('limit') || rawErrMsg.includes('超出') || rawErrMsg.includes('balance')) {
              suggestedActions = '\n\n建议：\n1. RunningHub API 额度不足\n2. 检查单次请求限制\n3. 联系管理员充值或更换 API Key';
            } else if (rawErrMsg.includes('auth') || rawErrMsg.includes('token') || rawErrMsg.includes('key') || rawErrMsg.includes('permission')) {
              suggestedActions = '\n\n建议：\n1. RunningHub API Key 可能已过期或失效\n2. 检查 token 配置\n3. 联系管理员重新配置';
            } else if (rawErrMsg.includes('video') || rawErrMsg.includes('video')) {
              suggestedActions = '\n\n建议：\n1. 参考视频格式可能不兼容\n2. 尝试移除参考视频单独测试\n3. 检查视频文件大小是否超限';
            }

            const detailedMessage = suggestedActions ? `${userFriendlyMsg}${suggestedActions}` : userFriendlyMsg;
            onUpdateContent({
              ...node.content,
              status: 'failed',
              errorMessage: detailedMessage,
              taskId,
            });
            console.error(`❌ [Seedance 2.0 真人模型] 失败:`, rawErrMsg);

            // v4.5：生成失败不前端退点、不 settle。consume 流水保持未结算，
            // 由后端 OrphanConsumeRefundChecker 在 15 分钟内兜底自动退点（命中 `生成%视频%`）。
            alert(`🎬 真人模型生成失败\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。\n\n错误详情：\n${detailedMessage}`);

            setIsProcessing(false);
          }
        } else {
          // DETAIL_REFINE / MULTI_ANGLE 使用 /api/render-tasks/:taskId
          const token = localStorage.getItem('dazzling_star_token');
          statusResponse = await fetch(`/api/render-tasks/${taskId}`, {
            headers: { 'Authorization': `Bearer ${token}` },
          });

          if (!statusResponse.ok) {
            throw new Error('获取任务状态失败');
          }

          task = await statusResponse.json();
          console.log(`📊 [${nodeType === NodeType.DETAIL_REFINE ? '细节重绘' : '多角度'}] 任务状态:`, task.status, '进度:', task.progress);

          // 更新进度
          onUpdateContent({
            ...node.content,
            status: task.status,
            progress: task.progress || 0,
            taskId,
            inputImage: node.content.inputImage,
          });

          // 任务完成
          if (task.status === 'succeeded' && task.outputUrl) {
            clearInterval(pollTimer);
            onUpdateContent({
              ...node.content,
              outputImage: task.outputUrl,
              status: 'completed',
              taskId,
              inputImage: node.content.inputImage,
            });

            const completionMsg = nodeType === NodeType.DETAIL_REFINE ? '细节重绘完成' : '多角度调整完成';
            console.log('✅', completionMsg, ':', task.outputUrl);

            // 自动保存生成后的图片到服务器
            if (task.outputUrl) {
              autoSaveGeneratedMedia({
                mediaUrl: task.outputUrl,
                mediaType: 'image',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }

            setIsProcessing(false);
          }

          // 任务失败
          if (task.status === 'failed') {
            clearInterval(pollTimer);
            onUpdateContent({
              ...node.content,
              status: 'failed',
              errorMessage: task.errorMessage || (nodeType === NodeType.DETAIL_REFINE ? '渲染失败' : '多角度调整失败'),
              taskId,
              inputImage: node.content.inputImage,
            });

            const errorMsg = nodeType === NodeType.DETAIL_REFINE ? '细节重绘失败' : '多角度调整失败';
            console.error(`❌ ${errorMsg}:`, task.errorMessage);

            // 退回点数（通过后端验证，带守卫防重复）
            try {
              if (!refundedRef.current) {
                refundedRef.current = true;

                const pointsCost = nodeType === NodeType.DETAIL_REFINE
                  ? PRICE_TABLE[NodeType.DETAIL_REFINE] || 200
                  : PRICE_TABLE[NodeType.MULTI_ANGLE] || 200;

                const refundToken = localStorage.getItem('dazzling_star_token');
                const refundResp = await fetch('/api/runninghub/request-refund', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${refundToken}` },
                  body: JSON.stringify({
                    taskId,
                    pointsCost: pointsCostRef.current || pointsCost,
                    failReason: task.errorMessage,
                  }),
                });
                const refundResult = await refundResp.json();
                if (refundResult.refunded) {
                  console.log(`✅ [${nodeType === NodeType.DETAIL_REFINE ? '细节重绘' : '多角度'}] 退点成功:`, refundResult.message);
                } else {
                  console.log(`[${nodeType === NodeType.DETAIL_REFINE ? '细节重绘' : '多角度'}] 退点结果:`, refundResult.message);
                }
              } else {
                console.log(`[${nodeType === NodeType.DETAIL_REFINE ? '细节重绘' : '多角度'}] 已退点过，跳过`);
              }
            } catch (refundErr) {
              console.error(`❌ [${nodeType === NodeType.DETAIL_REFINE ? '细节重绘' : '多角度'}] 退点请求失败:`, refundErr);
            }

            setIsProcessing(false);
          }

          // 任务取消
          if (task.status === 'cancelled') {
            clearInterval(pollTimer);
            setIsProcessing(false);
          }
        }
      } catch (pollError) {
        console.error(`轮询任务状态失败:`, pollError);
        // 继续轮询
      }
    };

    // 立即执行一次
    pollTaskStatus();

    // 设置轮询定时器
    const pollTimer = setInterval(pollTaskStatus, pollIntervalMs);

    // cleanup: 组件卸载或依赖变化时清理
    return () => {
      clearInterval(pollTimer);
    };
  }, [node.id, node.content?.taskId, isProcessing, node.type]);

  // 模板管理状态
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [showLoadTemplate, setShowLoadTemplate] = useState(false);

  // 拖拽排序状态
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  // Blob URL 管理（用于清理内存 + 缓存）
  const blobUrlCacheRef = useRef<Map<string, string>>(new Map());

  // 优化图片 URL（将 base64 转为 blob URL，外部图片使用后端代理解决CORS）
  const getOptimizedImageUrl = useCallback((url: string | null | undefined): string => {
    if (!url) return '';

    // 外部 HTTP(S) 图片：使用后端代理解决 CORS 问题
    if (url.startsWith('http://') || url.startsWith('https://')) {
      // 本地部署的图片不需要代理
      if (url.includes(window.location.hostname) || url.includes('localhost')) {
        return url;
      }
      // 其他外部图片都通过代理
      return `/api/proxy/image?url=${encodeURIComponent(url)}`;
    }

    // 如果是 Base64 图片，转换为 blob URL
    if (isBase64Image(url)) {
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
    }

    // 其他格式（blob URL等）直接返回
    return url;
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

  // 地表最强节点独立提示词编辑窗口状态
  const [showSeedancePromptEditor, setShowSeedancePromptEditor] = useState(false);
  const [seedanceEditingPrompt, setSeedanceEditingPrompt] = useState('');
  const [cursorPosition, setCursorPosition] = useState(0);
  const seedanceTextareaRef = useRef<HTMLTextAreaElement>(null);
  const seedancePromptEditorScrollRef = useRef<HTMLDivElement>(null);
  const [showZiyouPromptEditor, setShowZiyouPromptEditor] = useState(false);
  const [ziyouEditingPrompt, setZiyouEditingPrompt] = useState('');
  const [ziyouCursorPosition, setZiyouCursorPosition] = useState(0);
  const ziyouTextareaRef = useRef<HTMLTextAreaElement>(null);
  const ziyouPromptEditorScrollRef = useRef<HTMLDivElement>(null);

  // STORYBOARD节点专属提示词编辑器状态（参照SEEDANCE模式）
  const [showStoryboardPromptEditor, setShowStoryboardPromptEditor] = useState(false);
  const [storyboardEditingPrompt, setStoryboardEditingPrompt] = useState('');
  const [storyboardCursorPosition, setStoryboardCursorPosition] = useState(0);
  const storyboardTextareaRef = useRef<HTMLTextAreaElement>(null);
  const storyboardPromptEditorScrollRef = useRef<HTMLDivElement>(null);

  // v3.0.5 分镜展开模式状态
  const [expandGridCellIndex, setExpandGridCellIndex] = useState<number | null>(null);
  const [expandGridCount, setExpandGridCount] = useState<4 | 9>(9);

  // 标注编辑器状态
  const [showAnnotationEditor, setShowAnnotationEditor] = useState(false);
  const [annotationImageUrl, setAnnotationImageUrl] = useState('');
  const [annotationImageIndex, setAnnotationImageIndex] = useState<number | null>(null);
  const [annotationImageSource, setAnnotationImageSource] = useState<'seedance' | 'ziyou' | 'blend' | null>(null);

  // 拦截提示词编辑窗口的快捷键和右键，阻止传递到画布
  useEffect(() => {
    const isPromptEditorOpen = () => showPromptEditor || showSeedancePromptEditor || showZiyouPromptEditor;

    const handleKeyDownCapture = (e: KeyboardEvent) => {
      if (!isPromptEditorOpen()) return;
      // 如果焦点在编辑器的 textarea 内，允许默认行为（撤销/粘贴等）但阻止事件冒泡到画布
      const target = e.target as HTMLElement;
      const isInsideEditor = target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.closest('[role="dialog"]');
      if (isInsideEditor && (e.ctrlKey || e.metaKey)) {
        // 在编辑器内部，只阻止冒泡，不阻止默认行为（让 textarea 自己的 Ctrl+Z 生效）
        e.stopPropagation();
        return;
      }
      // 在编辑器外部区域（遮罩层），阻止所有 Ctrl 快捷键
      if (e.ctrlKey || e.metaKey) {
        const key = e.key.toLowerCase();
        if (['z', 'y', 's', 'a', 'c', 'x', 'v', 'r', 'f', 'g', 'h', 't', 'd', 'w', 'n', 'p', 'o', 'k', 'l', 'u', 'i', 'm', 'b', 'j'].includes(key)) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
      // 单独处理 Escape 关闭当前编辑器
      if (e.key === 'Escape') {
        if (showPromptEditor) setShowPromptEditor(false);
        else if (showSeedancePromptEditor) setShowSeedancePromptEditor(false);
        else if (showZiyouPromptEditor) setShowZiyouPromptEditor(false);
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleContextMenuCapture = (e: MouseEvent) => {
      if (!isPromptEditorOpen()) return;
      e.preventDefault();
      e.stopPropagation();
    };

    document.addEventListener('keydown', handleKeyDownCapture, true);
    document.addEventListener('contextmenu', handleContextMenuCapture, true);

    return () => {
      document.removeEventListener('keydown', handleKeyDownCapture, true);
      document.removeEventListener('contextmenu', handleContextMenuCapture, true);
    };
  }, [showPromptEditor, showSeedancePromptEditor, showZiyouPromptEditor]);

  // ESC键关闭提示词编辑窗口（保留作为备用）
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

    // 获取上游节点的提示词（分镜节点不接受上游提示词）
    const upstreamPromptsList: Array<{ nodeName: string; prompt: string }> = [];

    if (node.type !== NodeType.STORYBOARD) {
      const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

      upstreamNodes.forEach(upstreamNode => {
        const prompt = upstreamNode.content.prompt || '';
        if (prompt) {
          const nodeName = upstreamNode.content.name ||
                          (upstreamNode.type === NodeType.CHARACTER ? '角色' :
                           upstreamNode.type === NodeType.SCENE ? '场景' :
                           upstreamNode.type === NodeType.BLEND ? '溶图' :
                           upstreamNode.type === NodeType.STORYBOARD ? '分镜' : '节点');
          upstreamPromptsList.push({
            nodeName: nodeName,
            prompt: prompt
          });
        }
      });
    }

    setUpstreamPrompts(upstreamPromptsList);

    // 根据节点类型获取当前提示词
    let currentPrompt = '';
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.BLEND || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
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
        const expandPoints = await getDynamicPrice('storyboard_expand');
        const success = await onConsumePoints(expandPoints, `分镜展开第${expandGridCellIndex}格`);
        if (!success) {
          setShowPromptEditor(false);
          setExpandGridCellIndex(null);
          return;
        }
        consumeRecordIdRef.current = success;

        // 获取当前分镜节点的完整图片
        const fullStoryboardImage = node.content.image;
        if (!fullStoryboardImage) {
          alert('分镜节点还没有生成图片，无法展开。\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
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
              模型: node.content.model || 'gpt-image-2'
            });

            // 使用切割后的单张图片作为参考图生成新的宫格图
            const model = node.content.model || 'gpt-image-2';
            const expandedImage = await generateStoryboardImage(
              fullPrompt, // ✅ 使用完整提示词，明确告知宫格数量
              [singleCellImage], // ✅ 使用切割后的单张图片（数组）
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
              // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
              if (onSettlePoints && consumeRecordIdRef.current) {
                onSettlePoints(consumeRecordIdRef.current).catch(() => {});
              }
            } else {
              console.error('❌ AI生成失败，图片为空');
              alert('分镜展开失败：图片生成为空。\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
            }
          } catch (asyncError) {
            console.error('异步生成图片失败:', asyncError);
            alert('分镜展开失败。\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
          }
        })(); // 立即执行异步函数

      } catch (error) {
        console.error('分镜展开失败:', error);
        alert('分镜展开失败。\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
        setExpandGridCellIndex(null);
      }
      return;
    }

    // 普通模式:保存提示词
    if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.BLEND || node.type === NodeType.STORYBOARD || node.type === NodeType.VIDEO) {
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
    // 将输入统一转换为同源可用的图片源，避开跨域 canvas 污染和浏览器扩展对第三方域的拦截：
    // - data:/blob: 直接用
    // - http(s) 远程 URL: 走同源后端代理 /api/proxy/image?url=<encoded>
    //   后端 axios 拉取原图并回传，响应头设置 ACAO:*，浏览器扩展无法拦截同源请求
    // - 代理失败再兜底 fetch blob → ObjectURL
    const toProxyUrl = (src: string): string => `/api/proxy/image?url=${encodeURIComponent(src)}`;

    const resolveSafeImageSrc = async (src: string): Promise<{ src: string; cleanup: () => void }> => {
      if (!src) return { src, cleanup: () => {} };
      if (src.startsWith('data:') || src.startsWith('blob:')) {
        return { src, cleanup: () => {} };
      }
      const isHttp = /^https?:\/\//i.test(src);
      if (isHttp) {
        // 优先走同源后端代理
        try {
          const proxyUrl = toProxyUrl(src);
          const resp = await fetch(proxyUrl, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
          if (!resp.ok) throw new Error(`proxy HTTP ${resp.status}`);
          const blob = await resp.blob();
          const objectUrl = URL.createObjectURL(blob);
          return { src: objectUrl, cleanup: () => URL.revokeObjectURL(objectUrl) };
        } catch (proxyErr) {
          console.warn('[cropImageGrid] 同源代理失败，回退直链 fetch:', proxyErr);
        }
      }
      try {
        const resp = await fetch(src, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        return { src: objectUrl, cleanup: () => URL.revokeObjectURL(objectUrl) };
      } catch (err) {
        console.warn('[cropImageGrid] fetch blob 失败，回退到直链加载:', err);
        return { src, cleanup: () => {} };
      }
    };

    const { src: safeSrc, cleanup } = await resolveSafeImageSrc(imageUrl);

    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let finished = false;
      const done = (result: string[]) => {
        if (finished) return;
        finished = true;
        try { cleanup(); } catch {}
        resolve(result);
      };

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            done([]);
            return;
          }

          const cellWidth = img.width / gridCols;
          const cellHeight = img.height / gridRows;

          const croppedImages: string[] = [];

          selectedCells.forEach(cellIndex => {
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

          done(croppedImages);
        } catch (err) {
          console.error('[cropImageGrid] 裁切异常（可能是 canvas 跨域污染）:', err);
          alert('图片裁切失败：图片来源无法跨域读取，请尝试重新生成后再编辑');
          done([]);
        }
      };

      img.onerror = (err) => {
        console.error('[cropImageGrid] 图片加载失败:', err, 'src=', safeSrc);
        alert('图片加载失败：请检查网络或重新生成后再编辑');
        done([]);
      };

      img.src = safeSrc;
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

  // ========== ZIYOU_VIDEO 自动恢复轮询（页面刷新后恢复进度） ==========
  const ziyouPollActiveRef = useRef(false);
  const sd2PollActiveRef = useRef(false);
  const refundedRef = useRef(false);
  const pointsCostRef = useRef(0);
  // v4.5：保存本次 consume 流水 id（用于成功 settle / 兜底退点绑定），避免闭包拿到旧 content
  const consumeRecordIdRef = useRef<number | null>(null);
  const taskIdRef = useRef('');
  useEffect(() => {
    if (
      node.type !== NodeType.ZIYOU_VIDEO ||
      node.content.status !== 'processing' ||
      !node.content.taskId ||
      ziyouPollActiveRef.current
    ) return;

    ziyouPollActiveRef.current = true;
    const taskId = node.content.taskId;
    // v4.5：恢复轮询上限 10 分钟（600s）。
    // RunningHub/真人模型走「消费流水兜底」退点（成功 settle、失败/超时不 settle，后端 15 分钟兜底自动退），
    // 故前端轮询上限必须 < 兜底窗口 15 分钟，确保「成功必先 settle」，绝不被兜底误退。
    // SD2 走任务表 /api/sd2/request-refund 退点，与窗口无关，10 分钟同样安全。
    const MAX_WAIT_MS = 600 * 1000;
    const pollStartTime = Date.now();

    // 根据引擎类型判断轮询方式
    const isSD2 = node.content.sd2Engine === 'sd2';

    // 计算已扣点数（从缓存获取动态价格，此时缓存一定有值因为生成时已调用过）
    const runResolution = (node.content.resolution || '480p').toLowerCase();
    const duration = typeof node.content.duration === 'string' ? parseInt(node.content.duration, 10) || 5 : (node.content.duration || 5);
    let pointsCost: number;
    if (isSD2) {
      pointsCost = duration * getDynamicPriceSync(node.content.sd2Model || 'sd2-720p-fast');
    } else {
      // RunningHub 引擎：从数据库查询价格（不再使用 fallback 映射）
      const runningHubModelId = `runninghub-${runResolution}`;
      const runningHubPrice = getDynamicPriceSync(runningHubModelId);
      const perSecond = runningHubPrice !== 50 ? runningHubPrice : 1000;
      pointsCost = Math.ceil(duration * perSecond);
    }

    const resumeInterval = setInterval(async () => {
      if (Date.now() - pollStartTime > MAX_WAIT_MS) {
        clearInterval(resumeInterval);
        if (isSD2) {
          sd2PollActiveRef.current = false;
          const errMsg = `SD2 生成超时（已等待10分钟）\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。\n任务ID: ${taskId}`;
          onUpdateContent({ ...node.content, status: 'timeout', errorMessage: errMsg, taskId });
        } else {
          ziyouPollActiveRef.current = false;
          const errMsg = `RunningHub 生成超时（已等待10分钟）\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。\n任务ID: ${taskId}`;
          onUpdateContent({ ...node.content, status: 'timeout', errorMessage: errMsg, taskId });
        }
        return;
      }
      try {
        let completed = false;
        let failed = false;

        if (isSD2) {
          // ===== SD2 恢复轮询 =====
          const sd2Token = localStorage.getItem('dazzling_star_token');
          const statusResponse = await fetch(`/api/sd2/video/status/${taskId}`, {
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sd2Token}` },
          });
          if (statusResponse.ok) {
            const statusData = await statusResponse.json();
            if (statusData.status === 'completed') {
              clearInterval(resumeInterval);
              sd2PollActiveRef.current = false;
              completed = true;
              const videoUrl = statusData.metadata?.url;
              if (videoUrl) {
                onUpdateContent({
                  ...node.content,
                  videos: [{ url: videoUrl, prompt: node.content.prompt || '', mode: 'sd2' }],
                  status: 'completed',
                  taskId,
                });

                autoSaveGeneratedMedia({
                  mediaUrl: videoUrl,
                  mediaType: 'video',
                  nodeType: node.type,
                  nodeId: node.id,
                }).catch(() => {});
              }
            } else if (statusData.status === 'failed') {
              clearInterval(resumeInterval);
              sd2PollActiveRef.current = false;
              failed = true;
              // 防重复退点
              if (refundedRef.current) {
                console.log('[SD2 恢复轮询] 已退点过，跳过');
                return;
              }
              refundedRef.current = true;
              const sd2ErrMsg = statusData.error?.message || statusData.error?.detail || statusData.message || '生成失败';
              let sd2UserMsg = sd2ErrMsg;
              if (sd2ErrMsg.includes('image') || sd2ErrMsg.includes('picture') || sd2ErrMsg.includes('图片')) {
                sd2UserMsg = `图片处理失败: ${sd2ErrMsg}\n\n建议：\n1. 检查参考图片是否为有效格式（JPG/PNG）\n2. 尝试更换图片或使用其他图片源节点`;
              } else if (sd2ErrMsg.includes('timeout')) {
                sd2UserMsg = `请求超时: ${sd2ErrMsg}\n\n建议：\n1. 网络不稳定导致请求超时\n2. SD2 服务响应缓慢\n3. 请稍后重试`;
              } else if (sd2ErrMsg.includes('model')) {
                sd2UserMsg = `模型异常: ${sd2ErrMsg}\n\n建议：\n1. 当前模型可能不可用\n2. 尝试切换不同的模型或分辨率`;
              }

              // 调用后端验证并退点
              const token = localStorage.getItem('dazzling_star_token');
              try {
                const refundResp = await fetch('/api/sd2/request-refund', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    taskId,
                    pointsCost: pointsCostRef.current || node.content.pointsCost || pointsCost,
                    failReason: sd2UserMsg,
                  }),
                });
                const refundData = await refundResp.json();
                const errMsg = `${sd2UserMsg}\n\n${refundData.message || '点数未退回'}`;
                onUpdateContent({ ...node.content, status: 'failed', errorMessage: errMsg, taskId });
                if (refundData.refunded) {
                  alert(`⏱️ SD2 生成失败（页面刷新后恢复轮询检测到）\n已退回 ${pointsCost} 点\n\n错误详情：\n${sd2UserMsg}`);
                } else {
                  alert(`⏱️ SD2 生成失败（页面刷新后恢复轮询检测到）\n点数未退回\n\n${refundData.message || '原因：任务状态非 failed'}`);
                }
              } catch (refundErr) {
                console.error('[SD2 恢复轮询] 退点请求失败:', refundErr);
                const errMsg = `${sd2UserMsg}\n\n退点请求失败，请联系管理员`;
                onUpdateContent({ ...node.content, status: 'failed', errorMessage: errMsg, taskId });
                alert(`⏱️ SD2 生成失败\n退点请求失败，请联系管理员\n\n错误详情：\n${sd2UserMsg}`);
              }
            }
          }
        } else {
          // ===== RunningHub 恢复轮询 =====
          const statusResponse = await fetch('/api/proxy/runninghub/query', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ taskId })
          });
          if (!statusResponse.ok) return;
          const task = await statusResponse.json();
          if (task.status === 'SUCCESS' && task.results && task.results.length > 0) {
            clearInterval(resumeInterval);
            ziyouPollActiveRef.current = false;
            completed = true;
            const videoResult = task.results.find((r: any) => r.outputType === 'mp4') || task.results[0];
            onUpdateContent({ ...node.content, videos: [{ url: videoResult.url }], status: 'completed', taskId });

            // v4.5：生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退。
            // ⚠️ 恢复轮询场景内存 ref 已被刷新重置，必须从持久化的 node.content.consumeRecordId 取值。
            const settleRecordId = consumeRecordIdRef.current || node.content?.consumeRecordId;
            if (onSettlePoints && settleRecordId) {
              onSettlePoints(settleRecordId).catch(() => {});
            }

            if (videoResult.url) {
              autoSaveGeneratedMedia({
                mediaUrl: videoResult.url,
                mediaType: 'video',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }
          } else if (task.status === 'FAILED') {
            clearInterval(resumeInterval);
            ziyouPollActiveRef.current = false;
            failed = true;
            // 防重复处理
            if (refundedRef.current) {
              console.log('[RH 恢复轮询] 已处理过失败，跳过');
              return;
            }
            refundedRef.current = true;
            const rhErrMsg = task.errorMessage || task.message || task.error || '生成失败';
            let rhSuggestedActions = '\n\n建议：\n1. 请稍后重试\n2. 如问题持续，请联系技术支持';

            if (rhErrMsg.includes('image') || rhErrMsg.includes('picture') || rhErrMsg.includes('图片') || rhErrMsg.includes('load')) {
              rhSuggestedActions = '\n\n建议：\n1. 检查参考图片是否为有效格式（JPG/PNG）\n2. 尝试更换图片或使用其他图片源节点\n3. 检查图片URL是否可访问';
            } else if (rhErrMsg.includes('timeout')) {
              rhSuggestedActions = '\n\n建议：\n1. 网络不稳定导致请求超时\n2. RunningHub 服务响应缓慢\n3. 请稍后重试';
            } else if (rhErrMsg.includes('model') || rhErrMsg.includes('workflow') || rhErrMsg.includes('节点')) {
              rhSuggestedActions = '\n\n建议：\n1. 当前工作流或模型可能配置异常\n2. 尝试切换不同的模型或分辨率\n3. 联系管理员检查工作流配置';
            } else if (rhErrMsg.includes('quota') || rhErrMsg.includes('limit') || rhErrMsg.includes('超出') || rhErrMsg.includes('balance')) {
              rhSuggestedActions = '\n\n建议：\n1. RunningHub API 额度不足\n2. 检查单次请求限制\n3. 联系管理员充值或更换 API Key';
            } else if (rhErrMsg.includes('auth') || rhErrMsg.includes('token') || rhErrMsg.includes('key') || rhErrMsg.includes('permission')) {
              rhSuggestedActions = '\n\n建议：\n1. RunningHub API Key 可能已过期或失效\n2. 检查 token 配置\n3. 联系管理员重新配置';
            } else if (rhErrMsg.includes('video')) {
              rhSuggestedActions = '\n\n建议：\n1. 参考视频格式可能不兼容\n2. 尝试移除参考视频单独测试\n3. 检查视频文件大小是否超限';
            }

            const errMsg = `${rhErrMsg}${rhSuggestedActions}`;
            onUpdateContent({ ...node.content, status: 'failed', errorMessage: errMsg, taskId });
            // v4.5：生成失败不前端退点、不 settle。consume 流水保持未结算，
            // 由后端 OrphanConsumeRefundChecker 在 15 分钟内兜底自动退点（命中 `生成%视频%`）。
            alert(`🎬 真人模型生成失败（页面刷新后恢复轮询检测到）\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。\n\n错误详情：\n${errMsg}`);
          }
        }

        if (completed || failed) {
          // 已完成或失败，清理
        }
      } catch (e) {
        console.error('[自有视频] 恢复轮询失败:', e);
        clearInterval(resumeInterval);
      }
    }, isSD2 ? 5000 : 30000); // SD2 轮询间隔 5 秒，RunningHub 30 秒

    return () => {
      clearInterval(resumeInterval);
      ziyouPollActiveRef.current = false;
      sd2PollActiveRef.current = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.content.taskId, node.content.status, node.type, node.content.sd2Engine]);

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
      } else if (node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) {
        console.log('🎬 [NodeCard] ========== 开始生成图片 ==========');
        console.log('📌 [NodeCard] 节点类型:', node.type);
        console.log('📌 [NodeCard] 节点ID:', node.id);

        // 扣除点数（动态价格）
        console.log('💰 [NodeCard] 准备扣除点数...');
        const imagePoints = await getDynamicPrice('gpt-image-2');
        const consumeRecordId = await onConsumePoints(imagePoints, `生成${node.type === NodeType.CHARACTER ? '角色' : node.type === NodeType.ITEM ? '物品' : '场景'}图片`);
        if (!consumeRecordId) {
          console.log('❌ [NodeCard] 点数不足或扣除失败，停止操作');
          return;
        }
        console.log('✅ [NodeCard] 点数扣除成功，consumeRecordId:', consumeRecordId);
        consumeRecordIdRef.current = consumeRecordId;

        // 保存 pointsCost 与 consumeRecordId 到 node.content，便于结算/兜底退点绑定
        onUpdateContent({
          ...node.content,
          pointsCost: imagePoints,
          consumeRecordId,
        });

        let finalPrompt = '';
        let model = '';
        let aspectRatio = '16:9';

        if (node.type === NodeType.ITEM) {
          // 物品节点：调用 generateImagePrompt，支持风格化产品图生成
          const itemDesc = node.content.description || node.content.name || '产品';
          const itemStyle = node.content.style || '';
          console.log('📦 [NodeCard] 物品节点 - 描述:', itemDesc || '(空)');
          console.log('🎨 [NodeCard] 物品节点 - 风格:', itemStyle || '(未选择)');

          console.log('🔄 [NodeCard] 调用 generateImagePrompt (item类型)...');
          finalPrompt = await generateImagePrompt(itemDesc, 'item', itemStyle);
          console.log('✅ [NodeCard] 物品提示词生成完成');
          console.log('📝 [NodeCard] 最终提示词:', finalPrompt);

          model = node.content.model || 'gpt-image-2';
          aspectRatio = node.content.aspectRatio || '16:9';
        } else if (node.type === NodeType.SCENE) {
          // 场景节点：智能判断多视角 vs 单视角
          const userPrompt = node.content.prompt || '';
          const sceneStyle = node.content.style || '';
          console.log('📝 [NodeCard] 场景节点 - 用户提示词:', userPrompt || '(空)');
          console.log('🎨 [NodeCard] 场景节点 - 风格:', sceneStyle || '(未选择)');

          // 风格映射表：中文 -> 英文详细描述（与 geminiService 保持一致）
          const styleMap: Record<string, string> = {
            '真人写实': 'photorealistic, realistic photography, high detail, professional photo shoot, natural lighting, cinematic quality',
            '日漫': 'Japanese anime style, anime art, manga illustration, vibrant colors, clean lines, 2D animation style',
            '韩漫': 'Korean manhwa style, webtoon art, detailed digital painting, soft shading, modern illustration',
            '国漫': 'Chinese animation style, donghua art, traditional Chinese aesthetics, elegant design, cultural elements',
            '皮克斯': 'Pixar 3D animation style, cute and expressive, smooth 3D render, warm lighting, family-friendly design',
            '美漫': 'American comic book style, Marvel/DC art, bold lines, dynamic poses, dramatic shadows, vibrant colors',
            '恐怖': 'horror style, dark atmosphere, eerie lighting, unsettling details, creepy aesthetic, gothic elements'
          };
          const styleDescription = styleMap[sceneStyle] || sceneStyle;
          const styleLine = styleDescription ? `\n整体风格要求：${styleDescription}` : '';

          // 智能检测：用户输入是否包含多视角描述（5个视角关键词中命中3个以上视为多视角）
          const viewKeywords = ['正视角', '背面视角', '左视角', '右视角', '俯视角', '正面', '背面', '左侧', '右侧', '俯视', 'Front View', 'Back View', 'Left', 'Right', 'Top View'];
          const matchedViews = viewKeywords.filter(kw => userPrompt.includes(kw));
          const isMultiView = matchedViews.length >= 3;

          if (isMultiView) {
            // 多视角模式：用户输入了多个视角描述，套用多视角布局模板
            console.log('🔄 [NodeCard] 场景节点 - 检测到多视角描述，使用多视角布局模板');
            const sceneLayoutTemplate = `帮我生成图片：场景多视角设计图，采用 2×2 + 1 底部横幅俯视图布局：

1. 左上区域（正视角）：
场景正面全景视图，展示场景的主要视觉面貌、空间结构与核心元素。

2. 右上区域（背面视角）：
场景背面视图，展示场景背面的结构、细节与环境延伸。

3. 左中区域（左视角）：
场景左侧视图，展示左侧空间布局、物体分布与光影关系。

4. 右中区域（右视角）：
场景右侧视图，展示右侧空间布局、物体分布与光影关系。

5. 底部横跨全宽（俯视角）：
场景俯视全景图，以鸟瞰视角展示场景整体平面布局、物体位置关系与空间层次。

场景描述：${userPrompt}${styleLine}

渲染与画质：
高精度场景渲染，光影真实，构图清晰，各视角风格统一，8K超高分辨率，细节拉满。`;
            finalPrompt = sceneLayoutTemplate;
          } else {
            // 单视角模式：用户只输入了一个视角/场景描述，直接生成该特定视角的图片
            console.log('🔄 [NodeCard] 场景节点 - 单视角描述，直接生成特定视角图片');
            finalPrompt = `帮我生成图片：${userPrompt}${styleLine}

渲染与画质：
高精度场景渲染，光影真实，构图清晰，8K超高分辨率，细节拉满。`;
          }

          console.log('✅ [NodeCard] 场景节点最终提示词生成完成');
          console.log('📝 [NodeCard] 最终提示词:', finalPrompt);

          model = node.content.model || 'gpt-image-2';
          aspectRatio = node.content.aspectRatio || '16:9';
        } else {
          // 角色节点：AI 翻译增强提示词
          const userPrompt = node.content.prompt || '';
          console.log('📝 [NodeCard] 用户提示词:', userPrompt || '(空)');

          const info = userPrompt || `Character Name: ${node.content.name}. Appearance: ${node.content.appearance}. Clothing: ${node.content.clothing}. Personality: ${node.content.personality}`;
          console.log('📋 [NodeCard] 基础信息:', info);

          console.log('🔄 [NodeCard] 调用 generateImagePrompt...');
          finalPrompt = await generateImagePrompt(info, 'character', node.content.style);
          console.log('✅ [NodeCard] 最终提示词生成完成');
          console.log('📝 [NodeCard] 最终提示词:', finalPrompt);

          model = node.content.model || 'gpt-image-2';
          aspectRatio = node.content.aspectRatio || '16:9';
        }
        console.log('🎨 [NodeCard] 使用模型:', model);
        console.log('📐 [NodeCard] 画幅比例:', aspectRatio);

        // 参考图：当使用 Seedream 模型且有参考图时传入
        const referenceImages: string[] = [];
        if (node.content.referenceImage) {
          referenceImages.push(node.content.referenceImage);
          console.log('🖼️ [NodeCard] 携带参考图进行生成');
        }

        console.log('🔄 [NodeCard] 调用 generateImage...');
        const image = await generateImage(finalPrompt, aspectRatio, model as any, referenceImages.length > 0 ? referenceImages : undefined);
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
                points_consumed: 200,
                status: 'success'
              })
            });
            console.log('✅ [NodeCard] 生成历史记录成功');
          } catch (err) {
            console.error('❌ [NodeCard] 记录生成历史失败:', err);
          }
        } else {
          // v4.5：图片生成失败不再前端主动退点（/api/points/refund 已停用）。
          // 改由后端 OrphanConsumeRefundChecker 兜底：扣点后 15 分钟内未成功结算(settle)
          // 即由系统自动退还，前端只需弹窗告知用户。
          console.error('❌ [NodeCard] 图片生成失败，image 为 null，等待后端兜底退点');
          alert('图片生成失败。您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
        }

        // 只更新图片，保留用户在"编辑提示词"中输入的原始内容
        // AI生成的最终提示词保存到 generatedPrompt 字段（用于调试或查看）
        // 🔧 同时清除 progressInfo，避免 finally 块覆盖
        console.log('🔄 [NodeCard] 准备更新节点内容...');
        console.log('🔍 [NodeCard] 当前 node.content:', JSON.stringify(node.content, null, 2));
        console.log('🔍 [NodeCard] 即将设置的 image 值:', image ? (image.startsWith('data:') ? '[Base64 图片数据，长度:' + image.length + ']' : image) : 'null');

        onUpdateContent({ ...node.content, image, generatedPrompt: finalPrompt, progressInfo: undefined });

        // 自动保存生成的图片到服务器
        if (image) {
          // v4.5：生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
          if (onSettlePoints && consumeRecordIdRef.current) {
            onSettlePoints(consumeRecordIdRef.current).catch(() => {});
          }
          autoSaveGeneratedMedia({
            mediaUrl: image,
            mediaType: 'image',
            nodeType: node.type,
            nodeId: node.id,
          }).catch(() => {});
        }

        console.log('✅ [NodeCard] onUpdateContent 调用完成');
        console.log('🎬 [NodeCard] ========== 图片生成流程结束 ==========');
      } else if (node.type === NodeType.BLEND) {
        // BLEND 生成逻辑已迁移至 BlendNodeParams 组件的 handleGenerate
        // 此处保留分支以兼容旧的调用路径，实际不会执行（生成按钮由 BlendNodeParams 内部处理）
        console.log('⚠️ [溶图] handleAction 中的 BLEND 分支已废弃，请使用 BlendNodeParams');
      } else if (node.type === NodeType.STORYBOARD) {
        // 分镜节点：获取所有上游节点的图片（支持多参考图，多字段收集）
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

        // 从每个上游节点收集所有图片（支持 uploadedUrls、upscaledImages、croppedImages、outputImage、image 等多种字段）
        const allReferenceImages: string[] = [];
        upstreamNodes.forEach(upstreamNode => {
          let nodeImages: string[] = [];
          if (upstreamNode.content.uploadedUrls && upstreamNode.content.uploadedUrls.length > 0) {
            // 上传下载节点：按连线 imageIndex 精确取图，与 SEEDANCE_MULTIMODAL 逻辑一致
            const urls = upstreamNode.content.uploadedUrls;
            const incomingConnections = connections.filter(
              c => c.targetId === node.id && c.sourceId === upstreamNode.id
            );
            if (incomingConnections.length > 0) {
              incomingConnections.forEach(conn => {
                const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                nodeImages.push(urls[index]);
              });
            } else if (urls.length > 0) {
              nodeImages.push(urls[0]);
            }
            console.log(`[分镜] 上游节点[${upstreamNode.id.slice(-6)}] 是上传下载节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.upscaledImages && upstreamNode.content.upscaledImages.length > 0) {
            // 超分节点：收集所有超分后的图片
            nodeImages = upstreamNode.content.upscaledImages;
            console.log(`[分镜] 上游节点[${upstreamNode.id.slice(-6)}] 是超分节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.croppedImages && upstreamNode.content.croppedImages.length > 0) {
            // 图片编辑节点：收集所有裁切后的图片
            nodeImages = upstreamNode.content.croppedImages;
            console.log(`[分镜] 上游节点[${upstreamNode.id.slice(-6)}] 是图片编辑节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.outputImage) {
            // 细节重绘节点
            nodeImages = [upstreamNode.content.outputImage];
            console.log(`[分镜] 上游节点[${upstreamNode.id.slice(-6)}] 是细节重绘节点`);
          } else if (upstreamNode.content.image) {
            // 普通节点（角色/场景/溶图/导演工作台等）
            nodeImages = [upstreamNode.content.image];
            console.log(`[分镜] 上游节点[${upstreamNode.id.slice(-6)}] 是单图节点`);
          }

          // 去重合并
          nodeImages.forEach(img => {
            if (img && img.length > 0 && !allReferenceImages.includes(img)) {
              allReferenceImages.push(img);
            }
          });
        });

        // 支持多参考图模式：收集所有上游图片（最多9张，与引用计数上限一致）
        const referenceImages = allReferenceImages.slice(0, 9);

        // 提示用户当前模式
        if (referenceImages.length === 0) {
          console.log('[分镜] 无上游参考图，使用纯文本生成模式');
        } else {
          console.log(`[分镜] 检测到 ${referenceImages.length} 张上游参考图，使用多参考图模式`);
        }

        // 扣除点数（动态价格）
        const storyboardPoints = await getDynamicPrice('gpt-image-2');
        const storyboardConsumeRecordId = await onConsumePoints(storyboardPoints, '生成分镜');
        if (!storyboardConsumeRecordId) return;
        consumeRecordIdRef.current = storyboardConsumeRecordId;

        // 保存 pointsCost 与 consumeRecordId 到 node.content
        onUpdateContent({
          ...node.content,
          pointsCost: storyboardPoints,
          consumeRecordId: storyboardConsumeRecordId,
          status: 'processing',
        });

        // 获取用户补充说明（参数区文本框）
        const userNote = node.content.userNote || '';

        // 获取编辑提示词内容（编辑提示词弹窗）
        const editPrompt = node.content.prompt || '';

        // 解析提示词中的 [图N] 标记，构造 orderedReferenceImages（按引用顺序去重）
        const tagMatches = [...editPrompt.matchAll(/\[图(\d+)\]/g)];
        let orderedReferenceImages: string[];
        if (tagMatches.length > 0) {
          // 有 [图N] 标记：按标记顺序提取对应图片，去重
          const seen = new Set<string>();
          orderedReferenceImages = [];
          tagMatches.forEach(match => {
            const idx = parseInt(match[1], 10) - 1; // [图1] -> index 0
            const img = referenceImages[idx];
            if (img && !seen.has(img)) {
              seen.add(img);
              orderedReferenceImages.push(img);
            }
          });
          // 若标记对应的图片不存在（比如[图5]但只有3张），回退到全部referenceImages
          if (orderedReferenceImages.length === 0) {
            orderedReferenceImages = referenceImages;
          }
        } else {
          // 无标记：保持原有行为（全部参考图）
          orderedReferenceImages = referenceImages;
        }

        // 生成分镜提示词（固定模板 + userNote + prompt）
        const storyboardPrompt = await generateStoryboardPrompt(
          orderedReferenceImages,
          userNote,
          editPrompt
        );

        // 生成9宫格分镜图
        const model = node.content.model || 'gpt-image-2';
        const storyboardImage = await generateStoryboardImage(
          storyboardPrompt,
          orderedReferenceImages,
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
                points_consumed: 200,
                status: 'success'
              })
            });
          } catch (err) {
            console.error('记录生成历史失败:', err);
          }
        } else {
          // v4.5：分镜图生成失败不再前端主动退点，改由后端兜底扫描器 15 分钟内自动退还
          console.error('❌ [NodeCard] 分镜图生成失败，等待后端兜底退点');
          alert('图片生成失败。您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
        }

        // 🔧 保留其他字段，同时清除 progressInfo 避免 finally 块覆盖
        onUpdateContent({
          ...node.content,
          prompt: storyboardPrompt,
          image: storyboardImage,
          inputImage: referenceImages[0] || null,
          progressInfo: undefined
        });

        // 自动保存生成的分镜图片到服务器
        if (storyboardImage) {
          // v4.5：生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
          if (onSettlePoints && consumeRecordIdRef.current) {
            onSettlePoints(consumeRecordIdRef.current).catch(() => {});
          }
          autoSaveGeneratedMedia({
            mediaUrl: storyboardImage,
            mediaType: 'image',
            nodeType: node.type,
            nodeId: node.id,
          }).catch(() => {});
        }
      } else if (node.type === NodeType.IMAGE_EDIT) {
        // 图片编辑节点：裁切宫格图片（支持4/6/9宫格）
        // 优先使用来自展开面板的图片（node.content.image），其次才是上游节点
        let sourceImage: string | null = null;

        // 统一从一个节点取最佳图片地址：image 优先，其次 outputCosUrl，再次 referenceImage
        const pickBestImageSource = (c: any): string | null => {
          if (!c) return null;
          if (typeof c.image === 'string' && c.image) return c.image;
          if (typeof c.outputCosUrl === 'string' && c.outputCosUrl) return c.outputCosUrl;
          if (typeof c.referenceImage === 'string' && c.referenceImage) return c.referenceImage;
          return null;
        };

        const selfSource = pickBestImageSource(node.content);
        if (selfSource) {
          sourceImage = selfSource;
          console.log('✅ [IMAGE_EDIT] 使用展开面板连接的图片:', sourceImage.slice(0, 80));
        } else {
          // 自动获取上游节点的图片（兼容 GPT Image 2 / Seedream 5.0 Lite 仅有 outputCosUrl 的情况）
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          for (const un of upstreamNodes) {
            const url = pickBestImageSource(un.content);
            if (url) {
              sourceImage = url;
              console.log('✅ [IMAGE_EDIT] 使用上游节点的图片, nodeType=', un.type, ' url=', url.slice(0, 80));
              break;
            }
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

          // 自动保存裁切后的图片到服务器
          for (const croppedImg of croppedImages) {
            if (croppedImg) {
              autoSaveGeneratedMedia({
                mediaUrl: croppedImg,
                mediaType: 'image',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }
          }
        } catch (err) {
          console.error("Image cropping error:", err);
          alert('图片裁切失败');
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.SUPER_RES) {
        // 超分节点：使用 Volcano doubao-seedream-4-5-251128 进行图生图超分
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
        } else if (getNodeOutputImage(upstreamNode)) {
          // 单张图片（含角色/场景/物品参考图回退）
          inputImages = [getNodeOutputImage(upstreamNode)!];
        }

        if (inputImages.length === 0) {
          alert('上游节点没有可用的图片');
          return;
        }

        const resolution = node.content.resolution || '2K';
        const aspectRatio = node.content.aspectRatio || '16:9';
        const userNote = node.content.userNote || '';

        // 消耗点数（动态价格）
        const superResPoints = await getDynamicPrice('super_res');
        const superResConsumeRecordId = await onConsumePoints(superResPoints, `清晰度提升${inputImages.length}张图片`);
        if (!superResConsumeRecordId) return;
        consumeRecordIdRef.current = superResConsumeRecordId;

        setIsProcessing(true);

        try {
          // 批量清晰度提升处理（使用 Volcano 引擎）
          const upscaledImages: string[] = [];
          for (let i = 0; i < inputImages.length; i++) {
            const img = inputImages[i];
            console.log(`🔄 处理第 ${i + 1}/${inputImages.length} 张图片...`);
            try {
              const upscaled = await upscaleImageWithVolcano(img, resolution, aspectRatio, userNote);
              if (upscaled) {
                upscaledImages.push(upscaled);
                console.log(`✅ 第 ${i + 1} 张图片处理成功`);
              } else {
                console.error(`❌ 第 ${i + 1} 张图片处理失败：返回 null`);
                throw new Error(`第 ${i + 1} 张图片处理失败`);
              }
            } catch (imgError) {
              console.error(`❌ 第 ${i + 1} 张图片处理出错:`, imgError);
              throw new Error(`第 ${i + 1} 张图片处理失败: ${imgError instanceof Error ? imgError.message : String(imgError)}`);
            }
          }

          if (upscaledImages.length === 0) {
            throw new Error('所有图片处理均失败');
          }

          // 🔧 保留其他字段
          onUpdateContent({
            ...node.content,
            upscaledImages: upscaledImages,
            resolution: resolution,
            aspectRatio: aspectRatio
            // 注意：不保存inputImages以节省内存，输入图片会从上游节点动态获取
          });

          // 自动保存超分后的图片到服务器
          for (const upscaledImg of upscaledImages) {
            if (upscaledImg) {
              autoSaveGeneratedMedia({
                mediaUrl: upscaledImg,
                mediaType: 'image',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }
          }

          // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
          if (onSettlePoints && consumeRecordIdRef.current) {
            onSettlePoints(consumeRecordIdRef.current).catch(() => {});
          }

          if (upscaledImages.length < inputImages.length) {
            alert(`部分图片处理成功：${upscaledImages.length}/${inputImages.length}`);
          }
        } catch (err) {
          console.error("清晰度提升错误:", err);
          const errorMsg = err instanceof Error ? err.message : String(err);
          // 失败不前端退点：consume 流水未结算，将由后端兜底扫描器在 15 分钟内自动退点
          alert(`清晰度提升失败: ${errorMsg}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.UPLOAD) {
        // 上传节点：将Base64图片上传到服务器，转换为HTTPS URL
        // 支持多个节点同时输入，合并所有上游节点的图片
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

        if (upstreamNodes.length === 0) {
          alert('请先连接一个已生成图片的节点（超分/图片编辑/角色/场景/溶图/导演工作台）');
          return;
        }

        // 从所有上游节点收集图片（去重），数量不限
        let inputImages: string[] = [];
        upstreamNodes.forEach(upstreamNode => {
          let nodeImages: string[] = [];
          if (upstreamNode.content.uploadedUrls && upstreamNode.content.uploadedUrls.length > 0) {
            nodeImages = upstreamNode.content.uploadedUrls;
            console.log(`📤 上游节点[${upstreamNode.id.slice(-6)}] 是上传下载节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.upscaledImages && upstreamNode.content.upscaledImages.length > 0) {
            nodeImages = upstreamNode.content.upscaledImages;
            console.log(`🔍 上游节点[${upstreamNode.id.slice(-6)}] 是超分节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.croppedImages && upstreamNode.content.croppedImages.length > 0) {
            nodeImages = upstreamNode.content.croppedImages;
            console.log(`✂️ 上游节点[${upstreamNode.id.slice(-6)}] 是图片编辑节点，图片数量:`, nodeImages.length);
          } else if (upstreamNode.content.outputImage) {
            nodeImages = [upstreamNode.content.outputImage];
            console.log(`🖌️ 上游节点[${upstreamNode.id.slice(-6)}] 是细节重绘节点`);
          } else if (getNodeOutputImage(upstreamNode)) {
            nodeImages = [getNodeOutputImage(upstreamNode)!];
            console.log(`🖼️ 上游节点[${upstreamNode.id.slice(-6)}] 是单图节点（含参考图回退）`);
          }
          // 去重合并
          nodeImages.forEach(img => {
            if (img && !inputImages.includes(img)) {
              inputImages.push(img);
            }
          });
        });

        console.log(`📦 合并后总图片数量: ${inputImages.length}（来自 ${upstreamNodes.length} 个节点）`);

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
        } else if (getNodeOutputImage(upstreamNode)) {
          // 从有效输出图片（含角色/场景/物品参考图回退）
          inputImage = getNodeOutputImage(upstreamNode)!;
        }

        if (!inputImage) {
          alert('上游节点没有可用的图片');
          return;
        }

        const intensity = node.content.intensity || 'medium';
        const positivePrompt = node.content.positivePrompt || '丰富的细节，8k，细节明确';
        const negativePrompt = node.content.negativePrompt || '丑陋的，残缺的，低质量';

        // 扣除点数（动态价格）
        const detailRefinePoints = await getDynamicPrice('detail_refine');
        const detailConsumeRecordId = await onConsumePoints(detailRefinePoints, '细节重绘');
        if (!detailConsumeRecordId) return;
        consumeRecordIdRef.current = detailConsumeRecordId;

        // 保存 pointsCost 到 node.content（供退点时使用）
        onUpdateContent({
          ...node.content,
          pointsCost: detailRefinePoints,
        });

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

                // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
                if (onSettlePoints && consumeRecordIdRef.current) {
                  onSettlePoints(consumeRecordIdRef.current).catch(() => {});
                }

                // 自动保存重绘后的图片到服务器
                if (task.outputUrl) {
                  autoSaveGeneratedMedia({
                    mediaUrl: task.outputUrl,
                    mediaType: 'image',
                    nodeType: node.type,
                    nodeId: node.id,
                  }).catch(() => {});
                }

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
                // 退回点数（通过后端验证，带守卫防重复）
                try {
                  if (!refundedRef.current) {
                    refundedRef.current = true;
                    const refundToken = localStorage.getItem('dazzling_star_token');
                    const refundResp = await fetch('/api/runninghub/request-refund', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${refundToken}` },
                      body: JSON.stringify({ taskId, pointsCost: pointsCostRef.current || detailRefinePoints, failReason: task.errorMessage })
                    });
                    const refundResult = await refundResp.json();
                    if (refundResult.refunded) {
                      console.log('✅ [细节重绘] 退点成功:', refundResult.message);
                    } else {
                      console.log('[细节重绘] 退点结果:', refundResult.message);
                    }
                  } else {
                    console.log('[细节重绘] 已退点过，跳过');
                  }
                } catch (refundErr) {
                  console.error('❌ [细节重绘] 退点请求失败:', refundErr);
                }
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
          }, 120000); // 每2分钟轮询一次（任务耗时2-5分钟，降低API请求频率）

        } catch (err) {
          console.error('细节重绘失败:', err);
          // 提交阶段失败（无 taskId，consume 未结算）：不前端退点，由后端兜底扫描器在 15 分钟内自动退点
          alert(`细节重绘失败: ${err}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.MULTI_ANGLE) {
        // 多角度调整节点：调用 RunningHub Qwen Multiangle Camera 工作流
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamNode = upstreamNodes[0];

        if (!upstreamNode) {
          alert('请先连接一个已生成图片的节点');
          return;
        }

        // 从连接的 imageIndex 获取正确的图片索引
        const incomingConnection = connections.find(c => c.targetId === node.id && c.sourceId === upstreamNode.id);
        const imageIndex = incomingConnection?.imageIndex ?? 0;

        let inputImage: string | null = null;

        if (upstreamNode.content.uploadedUrls && upstreamNode.content.uploadedUrls.length > 0) {
          const urls = upstreamNode.content.uploadedUrls;
          const index = Math.min(imageIndex, urls.length - 1);
          inputImage = urls[index];
        } else if (upstreamNode.content.outputImage) {
          inputImage = upstreamNode.content.outputImage;
        } else if (getNodeOutputImage(upstreamNode)) {
          inputImage = getNodeOutputImage(upstreamNode)!;
        }

        if (!inputImage) {
          alert('上游节点没有可用的图片');
          return;
        }

        const horizontalAngle = node.content.horizontalAngle ?? 91;
        const verticalAngle = node.content.verticalAngle ?? 14;
        const zoom = node.content.zoom ?? 3.7;

        // 扣除点数（动态价格）
        const multiAnglePoints = await getDynamicPrice('multi_angle');
        const multiAngleConsumeRecordId = await onConsumePoints(multiAnglePoints, '多角度调整');
        if (!multiAngleConsumeRecordId) return;
        consumeRecordIdRef.current = multiAngleConsumeRecordId;

        // 保存 pointsCost 到 node.content（供退点时使用）
        onUpdateContent({
          ...node.content,
          pointsCost: multiAnglePoints,
        });

        setIsProcessing(true);

        try {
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
                workflowId: '2040756351814602754',
                horizontalAngle: horizontalAngle,
                verticalAngle: verticalAngle,
                zoom: zoom,
              },
              idempotencyKey: `${node.id}-${Date.now()}`
            })
          });

          if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || '创建多角度任务失败');
          }

          const result = await response.json();
          const taskId = result.id;

          console.log('✅ 多角度调整任务已创建:', taskId);

          onUpdateContent({
            ...node.content,
            taskId: taskId,
            status: 'processing',
            inputImage: inputImage
          });

          // 轮询任务状态（每2分钟）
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

              console.log('📊 多角度任务状态:', task.status, '进度:', task.progress);

              onUpdateContent({
                ...node.content,
                status: task.status,
                progress: task.progress || 0,
                taskId: taskId,
                inputImage: inputImage
              });

              if (task.status === 'succeeded' && task.outputUrl) {
                clearInterval(pollInterval);
                onUpdateContent({
                  ...node.content,
                  outputImage: task.outputUrl,
                  status: 'completed',
                  taskId: taskId,
                  inputImage: inputImage
                });
                console.log('✅ 多角度调整完成:', task.outputUrl);

                // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
                if (onSettlePoints && consumeRecordIdRef.current) {
                  onSettlePoints(consumeRecordIdRef.current).catch(() => {});
                }

                // 自动保存多角度调整后的图片到服务器
                if (task.outputUrl) {
                  autoSaveGeneratedMedia({
                    mediaUrl: task.outputUrl,
                    mediaType: 'image',
                    nodeType: node.type,
                    nodeId: node.id,
                  }).catch(() => {});
                }

                setIsProcessing(false);
              }

              if (task.status === 'failed') {
                clearInterval(pollInterval);
                onUpdateContent({
                  ...node.content,
                  status: 'failed',
                  errorMessage: task.errorMessage || '多角度调整失败',
                  taskId: taskId,
                  inputImage: inputImage
                });
                console.error('❌ 多角度调整失败:', task.errorMessage);
                // 退回点数（通过后端验证，带守卫防重复）
                try {
                  if (!refundedRef.current) {
                    refundedRef.current = true;
                    const refundToken = localStorage.getItem('dazzling_star_token');
                    const refundResp = await fetch('/api/runninghub/request-refund', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${refundToken}` },
                      body: JSON.stringify({ taskId, pointsCost: pointsCostRef.current || multiAnglePoints, failReason: task.errorMessage })
                    });
                    const refundResult = await refundResp.json();
                    if (refundResult.refunded) {
                      console.log('✅ [多角度] 退点成功:', refundResult.message);
                    } else {
                      console.log('[多角度] 退点结果:', refundResult.message);
                    }
                  } else {
                    console.log('[多角度] 已退点过，跳过');
                  }
                } catch (refundErr) {
                  console.error('❌ [多角度] 退点请求失败:', refundErr);
                }
                setIsProcessing(false);
              }

              if (task.status === 'cancelled') {
                clearInterval(pollInterval);
                setIsProcessing(false);
              }
            } catch (pollError) {
              console.error('轮询多角度任务状态失败:', pollError);
            }
          }, 120000); // 每2分钟轮询一次

        } catch (err) {
          console.error('多角度调整失败:', err);
          // 提交阶段失败（无 taskId，consume 未结算）：不前端退点，由后端兜底扫描器在 15 分钟内自动退点
          alert(`多角度调整失败: ${err}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      } else if (node.type === NodeType.VIDEO) {
        // 视频节点：根据生成模式和素材弹窗中勾选的图片生成视频
        const currentMode = node.content.mode || VideoGenerationMode.FIRST_FRAME;
        const duration = node.content.duration || 5; // 获取用户选择的时长，默认5秒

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
              // 尊重用户通过帧顺序调整设置的顺序
              const savedFrameOrder = node.content.frameOrder || [0, 1];
              const firstIdx = Math.min(savedFrameOrder[0], selectedImageUrls.length - 1);
              const lastIdx = Math.min(savedFrameOrder[1], selectedImageUrls.length - 1);
              filteredImageUrls = [selectedImageUrls[firstIdx], selectedImageUrls[lastIdx]];
            }
            break;

          case VideoGenerationMode.TEXT_TO_VIDEO:
            // 文本生成视频，不需要图片
            filteredImageUrls = [];
            break;
        }

        // 如果校验失败，显示错误并返回
        if (validationError) {
          alert(validationError);
          return;
        }

        // 消耗点数（动态价格）：
        // - FIRST_LAST_FRAME: 单价（生成 1 个视频，传入首帧+尾帧）
        // - TEXT_TO_VIDEO: 单价（生成 1 个视频，不传图片）
        // - FIRST_FRAME: 单价 × 图片数量（每张图生成 1 个视频）
        const veoUnitPrice = await getDynamicPrice('veo3.1-pro');
        let pointsCost = veoUnitPrice; // 默认
        let videoCountDescription = '1个视频';

        if (currentMode === VideoGenerationMode.FIRST_LAST_FRAME) {
          // 首尾帧模式：发送首帧+尾帧，生成 1 个视频
          pointsCost = veoUnitPrice;
          videoCountDescription = `1个视频（首尾帧过渡）`;
        } else if (currentMode === VideoGenerationMode.TEXT_TO_VIDEO) {
          // 文本生成视频：1 个视频
          pointsCost = veoUnitPrice;
          videoCountDescription = '1个视频（文本生成）';
        } else {
          // FIRST_FRAME：每张图生成 1 个视频
          const videoCount = filteredImageUrls.length;
          pointsCost = veoUnitPrice * videoCount;
          videoCountDescription = `${videoCount}个视频`;
        }

        const videoConsumeRecordId = await onConsumePoints(pointsCost, `生成${videoCountDescription}`);
        if (!videoConsumeRecordId) return;
        consumeRecordIdRef.current = videoConsumeRecordId;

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
              model,
              undefined, // lastFrameImageUrl
              duration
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
              filteredImageUrls[1], // 尾帧
              duration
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
                model,
                undefined, // lastFrameImageUrl
                duration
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
              const engine = model.includes('volcano') ? 'volcano' : 'gemini';

              // 批量记录所有视频生成
              const generations = videos.map(video => ({
                type: 'video',
                engine: engine,
                model: model,
                prompt: video.prompt,
                result_url: video.url,
                points_consumed: Math.round(pointsCost / videos.length), // 平均分配点数，取整避免浮点数精度问题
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

          // 自动保存生成的视频到服务器
          for (const video of videos) {
            if (video.url) {
              autoSaveGeneratedMedia({
                mediaUrl: video.url,
                mediaType: 'video',
                nodeType: node.type,
                nodeId: node.id,
              }).catch(() => {});
            }
          }

          // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
          if (onSettlePoints && consumeRecordIdRef.current) {
            onSettlePoints(consumeRecordIdRef.current).catch(() => {});
          }
        } catch (err) {
          console.error("Video generation error:", err);
          // 失败不前端退点：consume 流水未结算，将由后端兜底扫描器在 15 分钟内自动退点
          alert('视频生成失败\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
        } finally {
          setIsProcessing(false);
        }

        return; // 跳过后面的 setIsProcessing
      }

      // ⚡ SEEDANCE_MULTIMODAL 节点：地表最强 Seedance 2.0 多模态参考生视频
      if (node.type === NodeType.SEEDANCE_MULTIMODAL) {
        // 防止双击重复触发
        if (isProcessing) {
          console.warn('[SEEDANCE] handleAction 重入被守卫拦截');
          return;
        }
        setIsProcessing(true);
        refundedRef.current = false;
        pointsCostRef.current = 0;
        taskIdRef.current = '';
        // 防止双击重复触发
        if (isProcessing) {
          console.warn('[SEEDANCE] handleAction 重入被守卫拦截');
          return;
        }
        setIsProcessing(true);
        refundedRef.current = false;
        pointsCostRef.current = 0;
        taskIdRef.current = '';

        // 实时从后端检查权限（不使用缓存，确保管理员开关立即生效）
        let freshUser;
        try {
          freshUser = await getCurrentUser();
        } catch {
          freshUser = user;
        }
        if (!hasSeedancePermission(freshUser)) {
          alert('⚠️ 您没有权限使用此功能。请升级账户或使用邀请码激活。');
          return;
        }

        // 收集参考图片（优先使用 content 中保存的，否则从上游节点获取）
        const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
        const upstreamImages: string[] = [];
        upstreamNodes.forEach((n) => {
          // 🔧 修复：同一上游节点可能有多条连接（用户多选图片），用 filter 取全部
          const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);

          if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
            const urls = n.content.uploadedUrls;
            if (incomingConnections.length > 0) {
              incomingConnections.forEach(conn => {
                const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                upstreamImages.push(urls[index]);
              });
            } else {
              // 没有带 imageIndex 的连接，取第一张
              if (urls.length > 0) upstreamImages.push(urls[0]);
            }
          } else if (n.content.outputImage) {
            upstreamImages.push(n.content.outputImage);
          } else if (getNodeOutputImage(n)) {
            upstreamImages.push(getNodeOutputImage(n)!);
          }
        });

        if (upstreamImages.length > 9) {
          alert('图片数量超过AI模型规定数量，AI模型只支持9张不同图片。');
          return;
        }

        const referenceImages: string[] = node.content.referenceImages && node.content.referenceImages.length > 0
          ? node.content.referenceImages
          : upstreamImages.slice(0, 9);

        if (referenceImages.length === 0) {
          alert('请先连接上游节点或添加参考图片（至少1张）');
          return;
        }

        const rawPrompt = node.content.prompt || '';
        const videoStyle = node.content.videoStyle || '';
        // 如果选择了风格，将风格前置拼接到提示词
        const prompt = videoStyle && rawPrompt
          ? `画面风格：${videoStyle}。${rawPrompt}`
          : videoStyle
          ? `画面风格：${videoStyle}。`
          : rawPrompt;
        const duration = node.content.duration || 5;
        const ratio = node.content.ratio || '16:9';
        const generateAudio = node.content.generateAudio !== false;
        const model = node.content.model || 'doubao-seedance-2-0-260128';

        // 扣除点数（动态价格：按模型查询每秒单价）
        const seedanceModelId = model.includes('fast') ? 'doubao-seedance-2-0-fast-260128' : 'doubao-seedance-2-0-260128';
        const pointsPerSecond = await getDynamicPrice(seedanceModelId);
        const pointsCost = Math.ceil(duration * pointsPerSecond);
        const modelName = model.includes('fast') ? 'Seedance 2.0 Fast' : 'Seedance 2.0';
        const seedanceConsumeRecordId = await onConsumePoints(pointsCost, `${modelName}生成视频（${duration}秒，${referenceImages.length}张参考图）`);
        if (!seedanceConsumeRecordId) return;
        consumeRecordIdRef.current = seedanceConsumeRecordId;

        // 保存 pointsCost 到 node.content（供退点时使用，避免闭包丢失）
        onUpdateContent({
          ...node.content,
          pointsCost,
        });
        pointsCostRef.current = pointsCost;

        setIsProcessing(true);

        try {
          const token = localStorage.getItem('dazzling_star_token');
          if (!token) throw new Error('未登录，请先登录');

          // 构建 content 数组（Seedance 2.0 多模态参考格式）
          const content: any[] = [];

          // 添加文本提示词（可选）
          if (prompt.trim()) {
            content.push({ type: 'text', text: prompt.trim() });
          }

          // 添加所有参考图（最多9张，role: reference_image）
          referenceImages.slice(0, 9).forEach((url) => {
            content.push({
              type: 'image_url',
              image_url: { url },
              role: 'reference_image'
            });
          });

          const requestBody = {
            model,
            content,
            duration,
            ratio,
            generate_audio: generateAudio,
            watermark: false
          };

          console.log('⚡ [地表最强] 提交请求:', JSON.stringify({ model, duration, ratio, imageCount: referenceImages.length }));

          // 调用后端代理
          let response;
          let result;
          let taskId: string | undefined;

          for (let attempt = 1; attempt <= 3; attempt++) {
            try {
              response = await fetch('/api/proxy/volcano/seedance-multimodal', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(requestBody)
              });

              if (!response.ok) {
                const err = await response.json();
                throw new Error(err.message || `HTTP ${response.status}`);
              }

              result = await response.json();

              if (result.data) {
                taskId = result.data.taskId || result.data.task_id || result.data.id;
              } else {
                taskId = result.taskId || result.task_id || result.id;
              }

              // 如果直接返回了视频URL（同步完成）
              const directUrl = result.data?.video_url || result.data?.videoUrl || result.video_url;
              if (result.success && directUrl) {
                onUpdateContent({
                  ...node.content,
                  videos: [{ url: directUrl, prompt, mode: 'multimodal' }],
                  generatedPrompt: prompt
                });
                // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
                if (onSettlePoints && consumeRecordIdRef.current) {
                  onSettlePoints(consumeRecordIdRef.current).catch(() => {});
                }
                return;
              }

              if (result.success && taskId) break;
              else throw new Error('未返回任务ID');

            } catch (e: any) {
              if (attempt < 3) await new Promise(r => setTimeout(r, attempt * 2000));
              else throw e;
            }
          }

          if (!taskId) throw new Error('提交任务失败，未获取到任务ID');

          console.log(`⚡ [地表最强] 任务ID: ${taskId}，开始轮询...`);

          // 轮询任务状态
          let interval = 2000;
          for (let i = 0; i < 150; i++) {
            await new Promise(r => setTimeout(r, interval));
            interval = Math.min(interval * 1.2, 10000);

            // 将网络请求与业务逻辑分开：网络错误继续轮询，业务错误（failed状态）直接抛出
            let statusData;
            try {
              const statusResp = await fetch(`/api/proxy/task/${taskId}`, {
                headers: { 'Authorization': `Bearer ${token}` }
              });
              if (!statusResp.ok) continue;
              statusData = await statusResp.json();
            } catch (fetchErr: any) {
              console.warn('[地表最强] 轮询网络异常，继续等待:', fetchErr.message);
              continue;
            }

            console.log(`⚡ [地表最强] 状态 (${i + 1}): ${statusData.status}`);

            if (statusData.status === 'completed' && statusData.resultUrl) {
              onUpdateContent({
                ...node.content,
                videos: [{ url: statusData.resultUrl, prompt, mode: 'multimodal' }],
                generatedPrompt: prompt
              });

              // 记录生成历史
              try {
                await fetch('/api/generations/record-batch', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                  body: JSON.stringify({ generations: [{ type: 'video', engine: 'volcano', model, prompt, result_url: statusData.resultUrl, points_consumed: pointsCost, status: 'success' }] })
                });
              } catch {}

              // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
              if (onSettlePoints && consumeRecordIdRef.current) {
                onSettlePoints(consumeRecordIdRef.current).catch(() => {});
              }

              return;
            }

            if (statusData.status === 'failed') {
              onUpdateContent({ ...node.content, status: 'failed', errorMessage: statusData.errorMessage || '视频生成失败', taskId });
              const failErr = new Error(statusData.errorMessage || '视频生成失败');
              (failErr as any).isApiFailed = true;  // 标记为API确认的失败
              throw failErr;
            }
            // RUNNING / QUEUED 等其他状态继续轮询
          }

          throw new Error('生成超时（等待时间过长）');

        } catch (err: any) {
          console.error('⚡ [地表最强] 生成异常:', err);

          // 失败不前端退点：consume 流水未结算，将由后端兜底扫描器在 15 分钟内自动退点
          onUpdateContent({
            ...node.content,
            status: 'failed',
            errorMessage: `${err.message || '未知错误'}${taskId ? `\n任务ID: ${taskId}` : ''}`,
          });
          if (err.message === 'REAL_PERSON_DETECTED' || (err.message && err.message.includes('REAL_PERSON_DETECTED'))) {
            alert('⚠️ 生成失败：图片中包含真实人物。\n\n火山引擎平台安全策略禁止对真实人物图片生成视频。\n建议改用「动漫」「国漫」「皮克斯」等非真人风格重新生成角色图片后再试。\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。');
          } else {
            alert(`${modelName}视频生成失败: ${err.message || '未知错误'}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
          }
        } finally {
          setIsProcessing(false);
        }

        return;
      }

      // 🎬 ZIYOU_VIDEO 节点：多引擎支持（RunningHub + SD2）
      if (node.type === NodeType.ZIYOU_VIDEO) {
        const engine = node.content.sd2Engine || 'runninghub';
        const resolution = (node.content.resolution || '720p').toLowerCase();

        // ===== SD2 引擎路径 =====
        if (engine === 'sd2') {
          // SD2 不支持 480p，自动切换
          if (resolution === '480p') {
            alert('⚠️ SD2 引擎不支持 480p 分辨率，请切换为 720p 或 1080p，或切换为 RunningHub 引擎。');
            onUpdateContent({ ...node.content, sd2Engine: 'runninghub', resolution: '720p' });
            return;
          }

          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamImages: string[] = [];
          upstreamNodes.forEach((n) => {
            const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);
            if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
              const urls = n.content.uploadedUrls;
              if (incomingConnections.length > 0) {
                incomingConnections.forEach(conn => {
                  const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                  upstreamImages.push(urls[index]);
                });
              } else {
                if (urls.length > 0) upstreamImages.push(urls[0]);
              }
            } else if (n.content.outputImage) {
              upstreamImages.push(n.content.outputImage);
            } else if (getNodeOutputImage(n)) {
              upstreamImages.push(getNodeOutputImage(n)!);
            }
          });

          const referenceImages: string[] = node.content.referenceImages && node.content.referenceImages.length > 0
            ? node.content.referenceImages
            : upstreamImages.slice(0, 9);

          if (referenceImages.length === 0) {
            alert('请先连接上游节点或添加参考图片（至少1张）');
            return;
          }

          const rawPrompt = node.content.prompt || '';
          const videoStyle = node.content.videoStyle || '';
          const prompt = videoStyle && rawPrompt
            ? `画面风格：${videoStyle}。${rawPrompt}`
            : videoStyle
            ? `画面风格：${videoStyle}。`
            : rawPrompt;
          const duration = typeof node.content.duration === 'string' ? parseInt(node.content.duration, 10) || 4 : (node.content.duration || 4);
          const ratio = node.content.ratio || '16:9';
          const model = node.content.sd2Model || 'sd2-720p-fast';
          const enableSound = node.content.enableSound || 'on';
          const referenceAudioUrls: string[] = (node.content.referenceAudioUrls && Array.isArray(node.content.referenceAudioUrls))
            ? node.content.referenceAudioUrls.slice(0, 3)
            : [];

          // SD2 定价（动态价格：按模型查询每秒单价）
          const pointsPerSecond = await getDynamicPrice(model);
          const pointsCost = duration * pointsPerSecond;

          const success = await onConsumePoints(pointsCost, `SD2 生成视频（${duration}秒，${model}）`);
          if (!success) return;
          consumeRecordIdRef.current = success;

          // 保存 pointsCost 到 node.content，防止跨节点变量污染
          onUpdateContent({
            ...node.content,
            pointsCost,
            status: 'processing',
            taskId: '',
          });
          pointsCostRef.current = pointsCost;
          refundedRef.current = false;

          setIsProcessing(true);

          try {
            const requestBody: any = {
              model,
              prompt,
              duration,
              metadata: {
                modeType: referenceImages.length > 0 ? 'image2video' : 'text2video',
                ratio,
                enableSound,
              }
            };

            if (referenceImages.length > 0) {
              requestBody.images = referenceImages;
            }

            if (referenceAudioUrls.length > 0) {
              requestBody.audios = referenceAudioUrls;
            }

            console.log('🎬 [SD2] 提交任务:', JSON.stringify({
              model,
              prompt: prompt.substring(0, 100),
              duration,
              imageCount: requestBody.images?.length || 0,
            }));

            const token = localStorage.getItem('dazzling_star_token');
            const response = await fetch('/api/sd2/video/submit', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
              },
              body: JSON.stringify(requestBody),
            });

            const result = await response.json();
            if (!result.success) throw new Error(result.message || '提交失败');

            const taskId = result.data.id;
            if (!taskId) throw new Error('未获取到任务ID');

            console.log('🎬 [SD2] 任务已创建:', taskId);
            onUpdateContent({ ...node.content, taskId, status: 'processing' });

            // 轮询（5秒间隔，支持页面刷新后恢复）
            let pollTimeout: any;
            const pollStart = Date.now();
            const MAX_POLL_MS = 15 * 60 * 1000; // 15 分钟超时

            const pollSD2 = async () => {
              for (let i = 0; i < 180; i++) {
                if (!isMountedRef.current) return;

                // 超时检查
                if (Date.now() - pollStart > MAX_POLL_MS) {
                  onUpdateContent({ ...node.content, status: 'failed', errorMessage: '生成超时（已等待15分钟）', taskId });
                  setIsProcessing(false);
                  return;
                }

                await new Promise(r => setTimeout(r, 5000));

                try {
                  const statusResp = await fetch(`/api/sd2/video/status/${taskId}`, {
                    headers: { 'Authorization': `Bearer ${token}` },
                  });

                  if (!statusResp.ok) continue;
                  const statusData = await statusResp.json();

                  if (statusData.status === 'completed') {
                    const videoUrl = statusData.metadata?.url;
                    if (videoUrl) {
                      onUpdateContent({
                        ...node.content,
                        videos: [{ url: videoUrl, prompt, mode: 'sd2' }],
                        status: 'completed',
                        taskId,
                      });
                      console.log('✅ [SD2] 任务完成:', taskId);

                      // 自动保存生成的视频到服务器
                      autoSaveGeneratedMedia({
                        mediaUrl: videoUrl,
                        mediaType: 'video',
                        nodeType: node.type,
                        nodeId: node.id,
                      }).catch(() => {});

                      // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
                      if (onSettlePoints && consumeRecordIdRef.current) {
                        onSettlePoints(consumeRecordIdRef.current).catch(() => {});
                      }
                    }
                    setIsProcessing(false);
                    return;
                  }

                  if (statusData.status === 'failed') {
                    const errMsg = statusData.error?.message || statusData.error?.detail || statusData.message || '生成失败';
                    // 根据错误内容提供更详细的用户提示
                    let userFriendlyMsg = errMsg;
                    if (errMsg.includes('image') || errMsg.includes('picture') || errMsg.includes('图片')) {
                      userFriendlyMsg = `图片处理失败: ${errMsg}\n\n建议：\n1. 检查参考图片是否为有效格式（JPG/PNG）\n2. 尝试更换图片或使用其他图片源节点\n3. 检查图片URL是否可访问`;
                    } else if (errMsg.includes('timeout') || errMsg.includes('timeout')) {
                      userFriendlyMsg = `请求超时: ${errMsg}\n\n建议：\n1. 网络不稳定导致请求超时\n2. SD2 服务响应缓慢\n3. 请稍后重试`;
                    } else if (errMsg.includes('model') || errMsg.includes('model')) {
                      userFriendlyMsg = `模型异常: ${errMsg}\n\n建议：\n1. 当前模型可能不可用\n2. 尝试切换不同的模型或分辨率\n3. 稍后重试`;
                    } else if (errMsg.includes('quota') || errMsg.includes('limit') || errMsg.includes('超出')) {
                      userFriendlyMsg = `超出限制: ${errMsg}\n\n建议：\n1. 检查 API Key 额度是否充足\n2. 检查单次请求限制\n3. 联系管理员充值`;
                    } else if (errMsg.includes('auth') || errMsg.includes('token') || errMsg.includes('key')) {
                      userFriendlyMsg = `认证失败: ${errMsg}\n\n建议：\n1. SD2 API Key 可能已过期\n2. 检查 token 配置\n3. 联系管理员重新配置`;
                    }
                    throw new Error(userFriendlyMsg);
                  }

                  // in_progress / queued 继续轮询
                } catch (pollErr) {
                  console.error('[SD2] 轮询失败:', pollErr);
                }
              }
              throw new Error('生成超时');
            };

            await pollSD2();

          } catch (err: any) {
            console.error('[SD2] 生成异常:', err);
            // 失败不前端退点：consume 流水未结算，将由后端兜底扫描器在 15 分钟内自动退点
            onUpdateContent({
              ...node.content,
              status: 'failed',
              errorMessage: `提交失败: ${err.message}`
            });
            alert(`SD2 任务提交失败\n\n错误：${err.message}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
            setIsProcessing(false);
          }

          return;
        }

        // ===== RunningHub 引擎路径（现有逻辑不变） =====
        {
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamImages: string[] = [];
          upstreamNodes.forEach((n) => {
            const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);
            if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
              const urls = n.content.uploadedUrls;
              if (incomingConnections.length > 0) {
                incomingConnections.forEach(conn => {
                  const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                  upstreamImages.push(urls[index]);
                });
              } else {
                if (urls.length > 0) upstreamImages.push(urls[0]);
              }
            } else if (n.content.outputImage) {
              upstreamImages.push(n.content.outputImage);
            } else if (getNodeOutputImage(n)) {
              upstreamImages.push(getNodeOutputImage(n)!);
            }
          });

          if (upstreamImages.length > 9) {
            alert('图片数量超过AI模型规定数量，AI模型只支持9张不同图片。');
            return;
          }

          const referenceImages: string[] = node.content.referenceImages && node.content.referenceImages.length > 0
            ? node.content.referenceImages
            : upstreamImages.slice(0, 9);

          if (referenceImages.length === 0) {
            alert('请先连接上游节点或添加参考图片（至少1张）');
            return;
          }

          const rawPrompt = node.content.prompt || '';
          const videoStyle = node.content.videoStyle || '';
          // 如果选择了风格，将风格前置拼接到提示词
          const prompt = videoStyle && rawPrompt
            ? `画面风格：${videoStyle}。${rawPrompt}`
            : videoStyle
            ? `画面风格：${videoStyle}。`
            : rawPrompt;
          const runResolution = (node.content.resolution || '480p').toLowerCase();
          const duration = typeof node.content.duration === 'string' ? parseInt(node.content.duration, 10) || 5 : (node.content.duration || 5);
          const ratio = node.content.ratio || '16:9';
          // 支持 referenceVideoUrl（旧格式，单个视频）和 referenceVideoUrls（新格式，数组）
          const referenceVideoUrl = node.content.referenceVideoUrl || '';
          const referenceVideoUrls: string[] = (node.content.referenceVideoUrls && Array.isArray(node.content.referenceVideoUrls))
            ? node.content.referenceVideoUrls.slice(0, 3)
            : referenceVideoUrl ? [referenceVideoUrl] : [];
          // 支持 referenceAudioUrl（旧格式，单个音频）和 referenceAudioUrls（新格式，数组）
          const referenceAudioUrl = node.content.referenceAudioUrl || '';
          const referenceAudioUrls: string[] = (node.content.referenceAudioUrls && Array.isArray(node.content.referenceAudioUrls))
            ? node.content.referenceAudioUrls.slice(0, 3)
            : referenceAudioUrl ? [referenceAudioUrl] : [];
          const generateAudio = node.content.generateAudio !== false;
          const skip_error = node.content.skip_error === true;
          const seed = node.content.seed ?? 0;

          // RunningHub 引擎：从数据库查询价格（不再使用 fallback 映射）
          const runningHubModelId = `runninghub-${runResolution}`;
          const pointsPerSecond = await getDynamicPrice(runningHubModelId);
          const finalPerSecond = pointsPerSecond !== 50 ? pointsPerSecond : 1000;
          const pointsCost = Math.ceil(duration * finalPerSecond);
          // v4.5 兜底退点：description 以「生成」开头以命中 OrphanConsumeRefundChecker 的 `生成%视频%` 模式，
          // 与 CHARACTER 同款「消费流水兜底」模型对齐（失败/超时不 settle → 后端 15 分钟内自动退点）。
          const success = await onConsumePoints(pointsCost, `生成真人模型视频（${runResolution}，${duration}秒，${referenceImages.length}张参考图，${referenceVideoUrls.length}个参考视频，${referenceAudioUrls.length}个参考音频）`);
          if (!success) return;
          consumeRecordIdRef.current = success;

          // 保存 pointsCost 与 consumeRecordId 到 node.content，便于成功结算/兜底退点绑定。
          // ⚠️ consumeRecordId 必须持久化：页面刷新后 resume 轮询依赖它在成功时 settle，避免被兜底误退。
          onUpdateContent({
            ...node.content,
            pointsCost,
            consumeRecordId: success,
            status: 'processing',
            taskId: '',
          });
          pointsCostRef.current = pointsCost;
          refundedRef.current = false;

          setIsProcessing(true);

          let refunded = false; // 防止双重退回点数（提升到 try/catch 外层以便 catch 可访问）

          try {
            // RunningHub ComfyUI 工作流调用（workflowId: 2045866775056748546，支持留空/真人/全参）
            const nodeInfoList: Array<{ nodeId: string; fieldName: string; fieldValue: string }> = [];

            // 节点36-44：LoadImage（第1-9张参考图）
            const imageNodeIds = ['36', '37', '38', '39', '40', '41', '42', '43', '44'];
            for (let i = 0; i < referenceImages.length && i <= 8; i++) {
              nodeInfoList.push({ nodeId: imageNodeIds[i], fieldName: 'image', fieldValue: referenceImages[i] || '' });
            }

            // 节点54-56：LoadVideo（第1-3个参考视频，可选）
            const videoNodeIds = ['54', '55', '56'];
            for (let i = 0; i < referenceVideoUrls.length && i <= 2; i++) {
              nodeInfoList.push({ nodeId: videoNodeIds[i], fieldName: 'file', fieldValue: referenceVideoUrls[i] || '' });
            }

            // 节点57-59：LoadAudio（第1-3个参考音频，可选）
            const audioNodeIds = ['57', '58', '59'];
            for (let i = 0; i < referenceAudioUrls.length && i <= 2; i++) {
              nodeInfoList.push({ nodeId: audioNodeIds[i], fieldName: 'audio', fieldValue: referenceAudioUrls[i] || '' });
            }

            // 节点1：RH_RhartVideoSparkvideo20MultimodalVideo（主生成节点参数）
            if (prompt) {
              nodeInfoList.push({ nodeId: '1', fieldName: 'prompt', fieldValue: prompt });
            }
            nodeInfoList.push({ nodeId: '1', fieldName: 'resolution', fieldValue: runResolution });
            nodeInfoList.push({ nodeId: '1', fieldName: 'duration', fieldValue: String(duration) });
            nodeInfoList.push({ nodeId: '1', fieldName: 'ratio', fieldValue: ratio });
            nodeInfoList.push({ nodeId: '1', fieldName: 'generateAudio', fieldValue: String(generateAudio) });
            nodeInfoList.push({ nodeId: '1', fieldName: 'real_person_mode', fieldValue: 'true' });
            nodeInfoList.push({ nodeId: '1', fieldName: 'conversion_slots', fieldValue: 'all' });
            nodeInfoList.push({ nodeId: '1', fieldName: 'skip_error', fieldValue: String(skip_error) });
            if (seed !== undefined && seed !== 0) {
              nodeInfoList.push({ nodeId: '1', fieldName: 'seed', fieldValue: String(seed) });
            }

            console.log('🎬 [真人模型] 提交工作流任务:', JSON.stringify({
              workflowId: '2045866775056748546',
              nodeCount: nodeInfoList.length,
              prompt: prompt.substring(0, 100),
              imageCount: referenceImages.length,
              videoCount: referenceVideoUrls.length,
              audioCount: referenceAudioUrls.length,
              resolution: runResolution,
              duration,
              ratio,
              generateAudio,
              seed,
              skip_error,
            }));

            const response = await fetch('/api/proxy/runninghub/workflow/create', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workflowId: '2045866775056748546',
                nodeInfoList,
              })
            });

            if (!response.ok) {
              const error = await response.json();
              throw new Error(error.message || '创建 Seedance 2.0 真人模型任务失败');
            }

            const result = await response.json();
            const taskId = result.taskId || result.task_id || result.data?.taskId || result.data?.task_id;
            if (!taskId) throw new Error('API未返回taskId，请检查后台日志');
            console.log('🎬 [Seedance 2.0 真人模型] 任务已创建:', taskId, '状态:', result.status);

            onUpdateContent({ ...node.content, taskId, status: 'processing' });

            // v4.5 兜底退点时序安全：前端轮询上限（10分钟）必须 < 后端兜底退点窗口（15分钟），
            // 确保「视频成功 → 前端 settle」一定发生在兜底扫描器认定超时之前，避免成功却被误退。
            const MAX_WAIT_MS = 600 * 1000; // 最长等待600秒（10分钟）
            const pollStartTime = Date.now();
            const pollInterval = setInterval(async () => {
              // 组件已卸载，清理定时器并退出
              if (!isMountedRef.current) {
                clearInterval(pollInterval);
                return;
              }

              // 超时检查：超过600秒则终止。前端不退点、不 settle，consume 流水保持未结算，由后端兜底扫描器自动退点
              if (Date.now() - pollStartTime > MAX_WAIT_MS) {
                clearInterval(pollInterval);
                console.warn('[Seedance 2.0 真人模型] 等待超时（600秒）');
                onUpdateContent({
                  ...node.content,
                  status: 'timeout',
                  errorMessage: `生成超时（已等待10分钟）\n任务ID: ${taskId}`,
                  taskId
                });
                setIsProcessing(false);
                alert(`⏱️ 生成超时（10分钟）\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。\n任务ID: ${taskId}`);
                return;
              }

              try {
                const statusResponse = await fetch('/api/proxy/runninghub/query', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ taskId })
                });
                if (!statusResponse.ok) return;

                const task = await statusResponse.json();
                console.log('📊 [Seedance 2.0 真人模型] 状态:', task.status);

                if (task.status === 'SUCCESS' && task.results && task.results.length > 0) {
                  clearInterval(pollInterval);
                  const videoResult = task.results.find((r: any) => r.outputType === 'mp4') || task.results[0];
                  const videoUrl = videoResult.url;
                  onUpdateContent({ ...node.content, videos: [{ url: videoUrl, prompt }], status: 'completed', taskId });
                  console.log('✅ [Seedance 2.0 真人模型] 完成:', taskId);

                  // 自动保存生成的视频到服务器
                  if (videoUrl) {
                    autoSaveGeneratedMedia({
                      mediaUrl: videoUrl,
                      mediaType: 'video',
                      nodeType: node.type,
                      nodeId: node.id,
                    }).catch(() => {});
                  }

                  // 生成成功 → 标记 consume 流水已结算，避免被后端兜底扫描器误退（失败静默）
                  // 兜底取 node.content.consumeRecordId，保证刷新等场景下 ref 失效时仍能 settle。
                  {
                    const settleRecordId = consumeRecordIdRef.current || node.content?.consumeRecordId;
                    if (onSettlePoints && settleRecordId) {
                      onSettlePoints(settleRecordId).catch(() => {});
                    }
                  }

                  setIsProcessing(false);
                } else if (task.status === 'FAILED') {
                  clearInterval(pollInterval);
                  if (!refunded) {
                    refunded = true;
                    const rawErrMsg = task.errorMessage || task.message || task.error || '真人模型生成失败';
                    // 根据错误内容提供更详细的用户提示
                    let suggestedActions = '';

                    if (rawErrMsg.includes('image') || rawErrMsg.includes('picture') || rawErrMsg.includes('图片') || rawErrMsg.includes('load')) {
                      suggestedActions = '\n\n建议：\n1. 检查参考图片是否为有效格式（JPG/PNG）\n2. 尝试更换图片或使用其他图片源节点\n3. 检查图片URL是否可访问';
                    } else if (rawErrMsg.includes('timeout') || rawErrMsg.includes('timeout')) {
                      suggestedActions = '\n\n建议：\n1. 网络不稳定导致请求超时\n2. RunningHub 服务响应缓慢\n3. 请稍后重试';
                    } else if (rawErrMsg.includes('model') || rawErrMsg.includes('workflow') || rawErrMsg.includes('节点')) {
                      suggestedActions = '\n\n建议：\n1. 当前工作流或模型可能配置异常\n2. 尝试切换不同的模型或分辨率\n3. 联系管理员检查工作流配置';
                    } else if (rawErrMsg.includes('quota') || rawErrMsg.includes('limit') || rawErrMsg.includes('超出') || rawErrMsg.includes('balance')) {
                      suggestedActions = '\n\n建议：\n1. RunningHub API 额度不足\n2. 检查单次请求限制\n3. 联系管理员充值或更换 API Key';
                    } else if (rawErrMsg.includes('auth') || rawErrMsg.includes('token') || rawErrMsg.includes('key') || rawErrMsg.includes('permission')) {
                      suggestedActions = '\n\n建议：\n1. RunningHub API Key 可能已过期或失效\n2. 检查 token 配置\n3. 联系管理员重新配置';
                    } else if (rawErrMsg.includes('video') || rawErrMsg.includes('video')) {
                      suggestedActions = '\n\n建议：\n1. 参考视频格式可能不兼容\n2. 尝试移除参考视频单独测试\n3. 检查视频文件大小是否超限';
                    } else if (rawErrMsg.includes('prompt') || rawErrMsg.includes('content')) {
                      suggestedActions = '\n\n建议：\n1. 提示词可能包含敏感词或特殊字符\n2. 尝试简化提示词内容\n3. 移除过长的描述后重试';
                    } else {
                      suggestedActions = '\n\n建议：\n1. 请稍后重试\n2. 如问题持续，请联系技术支持';
                    }

                    const errMsg = `${rawErrMsg}${suggestedActions}`;
                    onUpdateContent({ ...node.content, status: 'failed', errorMessage: errMsg, taskId });
                    // v4.5：生成失败不前端退点、不 settle。consume 流水保持未结算，
                    // 由后端 OrphanConsumeRefundChecker 在 15 分钟内兜底自动退点（命中 `生成%视频%`）。
                    alert(`🎬 真人模型生成失败\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。\n\n错误详情：\n${errMsg}`);
                  }
                  setIsProcessing(false);
                }
                // RUNNING / QUEUED 继续等待
              } catch (pollError) {
                console.error('[Seedance 2.0 真人模型] 轮询失败:', pollError);
              }
            }, 30000); // 每30秒轮询一次

          } catch (err) {
            console.error('[Seedance 2.0 真人模型] 生成异常:', err);
            // 提交失败不前端退点：consume 流水未结算，将由后端兜底扫描器在 15 分钟内自动退点
            onUpdateContent({
              ...node.content,
              status: 'failed',
              errorMessage: `提交失败: ${(err as any).message || '未知错误'}`,
            });
            alert(`真人模型生成失败: ${(err as any).message || '未知错误'}\n\n您本次扣除的点数将在 15 分钟内由系统自动退还，无需手动操作。请稍后查看点数余额。`);
            setIsProcessing(false);
          }

          return;
        }
      }
    } catch (err: any) {
      console.error("❌ [NodeCard] handleAction 异常:", err);
      const msg = err?.message || '';
      if (msg.includes('内容安全审核未通过') || msg.includes('IMAGE_SAFETY')) {
        alert('⚠️ 图片生成失败：内容安全审核未通过\n\n当前提示词触发了 Gemini 安全过滤，常见原因：\n• 提示词描述了真实人脸或写实人物\n• 包含敏感人物动作描述\n\n建议：\n1. 修改提示词，减少写实人物的具体描述\n2. 尝试将风格改为「动漫」「国漫」等非真人风格\n3. 移除提示词中含有 real human / photorealistic 等词汇后重试');
      }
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
    [NodeType.STORYBOARD]: 'indigo',
    [NodeType.IMAGE_EDIT]: 'pink',
    [NodeType.SUPER_RES]: 'yellow',
    [NodeType.DETAIL_REFINE]: 'violet',
    [NodeType.MULTI_ANGLE]: 'teal',
    [NodeType.UPLOAD]: 'cyan',
    [NodeType.VIDEO]: 'emerald',
    [NodeType.SEEDANCE_MULTIMODAL]: 'rose',
    [NodeType.ZIYOU_VIDEO]: 'amber',
    [NodeType.POSITION_CONTROL]: 'cyan',
  }[node.type] || 'gray';

  // 获取预览图片列表的辅助函数
  const getPreviewImages = (): Array<{ url: string; label: string; type?: string }> => {
    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));

    if (node.type === NodeType.BLEND) {
      // 溶图节点：分成人物、场景和上传
      const characterImages = upstreamNodes
        .filter(n => n.type === NodeType.CHARACTER && getNodeOutputImage(n))
        .map((n, idx) => ({ url: getNodeOutputImage(n)!, label: `角色${idx + 1}`, type: 'character' }));

      const sceneImages = upstreamNodes
        .filter(n => n.type === NodeType.SCENE && getNodeOutputImage(n))
        .map((n, idx) => ({ url: getNodeOutputImage(n)!, label: `场景${idx + 1}`, type: 'scene' }));

      const uploadImages = upstreamNodes
        .filter(n => n.type === NodeType.UPLOAD && n.content.image)
        .map((n, idx) => ({ url: n.content.image, label: `上传${idx + 1}`, type: 'upload' }));

      return [...characterImages, ...sceneImages, ...uploadImages];
    } else if (node.type === NodeType.STORYBOARD) {
      // 分镜节点：显示上游图片
      const inputImages: Array<{ url: string; label: string }> = [];

      upstreamNodes.forEach((n, idx) => {
        // 🔧 支持多种图片源
        if (n.content.uploadedUrls && n.content.uploadedUrls.length > 0) {
          // 来自上传下载节点：显示所有上传的图片
          n.content.uploadedUrls.forEach((url: string, imgIdx: number) => {
            inputImages.push({ url, label: `上传${idx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.upscaledImages && n.content.upscaledImages.length > 0) {
          // 来自超分节点：显示所有超分图片
          n.content.upscaledImages.forEach((url: string, imgIdx: number) => {
            inputImages.push({ url, label: `超分${idx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.croppedImages && n.content.croppedImages.length > 0) {
          // 来自图片编辑节点：显示所有裁切图片
          n.content.croppedImages.forEach((url: string, imgIdx: number) => {
            inputImages.push({ url, label: `编辑${idx + 1}-${imgIdx + 1}` });
          });
        } else if (n.content.outputImage) {
          // 来自细节重绘节点：显示输出图片
          inputImages.push({ url: n.content.outputImage, label: `重绘${idx + 1}` });
        } else if (getNodeOutputImage(n)) {
          // 单张图片（角色/场景/溶图/导演工作台），角色/场景/物品节点支持回退参考图
          inputImages.push({ url: getNodeOutputImage(n)!, label: `输入${idx + 1}` });
        }
      });

      return inputImages;
    } else if (node.type === NodeType.IMAGE_EDIT) {
      // 图片编辑节点：显示输入的9宫格图片
      const upstreamWithImage = upstreamNodes.find(n => getNodeOutputImage(n));
      if (upstreamWithImage) {
        const img = getNodeOutputImage(upstreamWithImage)!;
        return [{ url: img, label: '9宫格' }];
      }
      return [];
    } else if (node.type === NodeType.SUPER_RES) {
      // 超分节点：显示输入图片
      if (node.content.inputImages && node.content.inputImages.length > 0) {
        return node.content.inputImages.map((url: string, idx: number) => ({ url, label: `图${idx + 1}` }));
      }
      return [];
    } else if (node.type === NodeType.UPLOAD) {
      // 上传节点：优先显示自己上传后的图片，如果没有则显示上游节点的图片
      const uploadImages: Array<{ url: string; label: string }> = [];

      // 🔧 修复：同时支持 uploadedUrls（URL）、downloadedImages（下载的Base64）和 inputImages（Base64）
      if (node.content.uploadedUrls && node.content.uploadedUrls.length > 0) {
        // 优先显示上传后的 URL
        node.content.uploadedUrls.forEach((url: string, imgIdx: number) => {
          uploadImages.push({ url, label: `已上传${imgIdx + 1}` });
        });
        return uploadImages;
      } else if (node.content.downloadedImages && node.content.downloadedImages.length > 0) {
        // 其次显示下载压缩后的 Base64 图片
        node.content.downloadedImages.forEach((url: string, imgIdx: number) => {
          uploadImages.push({ url, label: `已下载${imgIdx + 1}` });
        });
        return uploadImages;
      } else if (node.content.inputImages && node.content.inputImages.length > 0) {
        // 最后显示输入的 Base64 图片
        node.content.inputImages.forEach((url: string, imgIdx: number) => {
          uploadImages.push({ url, label: `输入${imgIdx + 1}` });
        });
        return uploadImages;
      }

      // 如果还没有上传或下载完成，显示上游节点的图片（输入预览）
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
        } else if (getNodeOutputImage(n)) {
          // 单张图片（角色/场景/溶图/导演工作台/分镜），角色/场景/物品节点支持回退参考图
          const nodeType = n.type === NodeType.CHARACTER ? '角色' :
                          n.type === NodeType.SCENE ? '场景' :
                          n.type === NodeType.BLEND ? '溶图' :
                          n.type === NodeType.STORYBOARD ? '分镜' : '图';
          uploadImages.push({ url: getNodeOutputImage(n)!, label: `${nodeType}${nodeIdx + 1}` });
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
        getNodeOutputImage(n) ||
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
        // 最后使用有效输出图片（含参考图回退）
        const effectiveImage = getNodeOutputImage(upstreamWithImage);
        if (effectiveImage) {
          return [{ url: effectiveImage, label: '输入图', type: 'input' }];
        }
      }

      return [];
    } else if (node.type === NodeType.MULTI_ANGLE) {
      // 多角度调整节点：显示输入图片
      if (node.content.inputImage) {
        return [{ url: node.content.inputImage, label: '输入图', type: 'input' }];
      }
      const upstreamWithImage = upstreamNodes.find(n =>
        getNodeOutputImage(n) ||
        n.content.uploadedUrls?.length > 0 ||
        n.content.outputImage
      );
      if (upstreamWithImage) {
        const incomingConnection = connections.find(c => c.targetId === node.id && c.sourceId === upstreamWithImage.id);
        const imageIndex = incomingConnection?.imageIndex ?? 0;
        if (upstreamWithImage.content.uploadedUrls?.length > 0) {
          const urls = upstreamWithImage.content.uploadedUrls;
          return [{ url: urls[Math.min(imageIndex, urls.length - 1)], label: '输入图', type: 'input' }];
        }
        if (upstreamWithImage.content.outputImage) {
          return [{ url: upstreamWithImage.content.outputImage, label: '输入图', type: 'input' }];
        }
        const effectiveImage = getNodeOutputImage(upstreamWithImage);
        if (effectiveImage) {
          return [{ url: effectiveImage, label: '输入图', type: 'input' }];
        }
      }
      return [];
    } else if (node.type === NodeType.POSITION_CONTROL) {
      // 3D站位控制节点：显示导出的视角图
      if (node.content.exports?.currentViewImage) {
        return [{ url: `data:image/png;base64,${node.content.exports.currentViewImage.data}`, label: '视角图', type: 'position_view' }];
      }
      return [];
    }

    return [];
  };

  const previewImages = getPreviewImages();

  // 视频节点有素材管理面板时，不显示上方缩略图（由素材面板展示）
  const hasMaterialPanel = node.type === NodeType.VIDEO && !!materialPanels?.get(node.id);

  // 根据保存的顺序排列预览图片
  const orderedPreviewImages = (() => {
    if (hasMaterialPanel) return []; // 有素材面板则不显示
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
                        <img src={getOptimizedImageUrl(img.url)} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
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
                          <img src={getOptimizedImageUrl(img.url)} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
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
                            <img src={getOptimizedImageUrl(img.url)} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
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
                    <img src={getOptimizedImageUrl(img.url)} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
                    <div className="absolute bottom-0 left-0 right-0 bg-violet-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
                      {img.label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : node.type === NodeType.MULTI_ANGLE ? (
            // 多角度调整节点：青绿色边框，输入图标签
            <div className="flex flex-col gap-1">
              <div className="text-[8px] text-teal-400 font-bold">输入</div>
              <div className="flex flex-row gap-1">
                {orderedPreviewImages.map((img, idx) => (
                  <div
                    key={idx}
                    className={`relative w-16 h-16 bg-gray-900 rounded border border-teal-500/50 overflow-hidden cursor-pointer transition-all ${draggedIndex === idx ? 'opacity-50 scale-95' : 'hover:border-teal-400'}`}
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
                    <img src={getOptimizedImageUrl(img.url)} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
                    <div className="absolute bottom-0 left-0 right-0 bg-teal-500/80 text-white text-[8px] font-bold text-center px-1 py-0.5 pointer-events-none">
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
                <img src={img.url} alt={img.label} loading="lazy" decoding="async" className="w-full h-full object-cover pointer-events-none" />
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
             node.type === NodeType.ITEM ? '物品生成' :
             node.type === NodeType.BLEND ? '溶图融合' :
             node.type === NodeType.STORYBOARD ? '分镜生成' :
             node.type === NodeType.IMAGE_EDIT ? '图片编辑' :
             node.type === NodeType.SUPER_RES ? '图片超分' :
             node.type === NodeType.DETAIL_REFINE ? '细节重绘' :
             node.type === NodeType.MULTI_ANGLE ? '多角度调整' :
             node.type === NodeType.UPLOAD ? '上传下载' :
             node.type === NodeType.SEEDANCE_MULTIMODAL ? '⚡ 地表最强' :
             node.type === NodeType.ZIYOU_VIDEO ? '🎬 真人模型' :
             node.type === NodeType.POSITION_CONTROL ? '3D站位控制' : '视频生成'}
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

      {/* 退点失败徽标 - 当节点 meta 有 refundStatus 时显示 */}
      {node.meta?.refundStatus === 'failed' && (
        <div
          className="absolute top-2 right-2 z-20 bg-red-500/20 border border-red-500/40 rounded px-2 py-1 cursor-pointer hover:bg-red-500/30 transition-all"
          style={{ minWidth: '80px' }}
          title={node.meta.refundError || '退点失败，点击重试'}
          onClick={async () => {
            const taskId = node.content.taskId;
            const cost = node.content.pointsCost;
            if (!taskId) return;
            try {
              const token = localStorage.getItem('dazzling_star_token');
              const resp = await fetch('/api/runninghub/request-refund', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({ taskId, pointsCost: cost || 200 }),
              });
              const result = await resp.json();
              if (result.refunded) {
                onUpdateContent({ ...node.content, meta: { ...(node.meta || {}), refundStatus: 'refunded' } });
              } else {
                onUpdateContent({ ...node.content, meta: { ...(node.meta || {}), refundError: result.error || '重试失败' } });
              }
            } catch (e) {
              console.error('重试退点失败:', e);
              onUpdateContent({ ...node.content, meta: { ...(node.meta || {}), refundError: '重试网络错误' } });
            }
          }}
        >
          <div className="flex items-center gap-1">
            <AlertTriangle size={10} className="text-red-400" />
            <span className="text-[9px] text-red-300 font-medium">退点失败</span>
            <span className="text-[8px] text-red-400 underline ml-0.5">重试</span>
          </div>
        </div>
      )}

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

        {(node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && (
          <div className="space-y-3">
            <div
              className="relative bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner w-full"
              style={{ aspectRatio: getNodeAspectRatio(node) }}
            >
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Preview"
                    loading="lazy" decoding="async" className="w-full h-full object-contain cursor-pointer"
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
              ) : node.content.referenceImage ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.referenceImage)}
                    alt="参考图输出"
                    loading="lazy" decoding="async" className="w-full h-full object-contain cursor-pointer"
                  />
                  <div className="absolute top-1.5 left-1.5 bg-amber-500/90 text-white text-[8px] font-black px-1.5 py-0.5 rounded">
                    参考图
                  </div>
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      onClick={() => onImageClick(node.content.referenceImage)}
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
          <BlendNodeOutput
            node={node}
            isProcessing={isProcessing}
            onImageClick={onImageClick}
          />
        )}

        {node.type === NodeType.STORYBOARD && (
          <div className="space-y-3">
            {/* 输入图片预览 */}
            {node.content.inputImage && (
              <div>
                <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">原始图片</label>
                <div
                  className="relative bg-gray-900 rounded-lg overflow-hidden border border-gray-800 w-full"
                  style={{ aspectRatio: getNodeAspectRatio(node) }}
                >
                  <img src={getOptimizedImageUrl(node.content.inputImage)} alt="Input" loading="lazy" decoding="async" className="w-full h-full object-contain" />
                </div>
              </div>
            )}

            {/* 9宫格分镜图 - 保持16:9以对齐3x3网格覆盖层 */}
            <div className="relative aspect-video bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center group shadow-inner">
              {node.content.image ? (
                <>
                  <img
                    src={getOptimizedImageUrl(node.content.image)}
                    alt="Storyboard"
                    loading="lazy" decoding="async" className="w-full h-full object-cover"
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
            const upstreamWithImage = upstreamNodes.find(n => getNodeOutputImage(n));
            displayImage = upstreamWithImage ? getNodeOutputImage(upstreamWithImage) : undefined;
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
                      loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"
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
              <div
                className="relative bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center w-full"
                style={{ aspectRatio: getNodeAspectRatio(node) }}
              >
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
                        loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"
                        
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
              <div
                className="relative bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center w-full"
                style={{ aspectRatio: getNodeAspectRatio(node) }}
              >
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
                        loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"
                        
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
                        loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"
                        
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
                <div className="grid grid-cols-4 gap-1.5">
                  {node.content.inputImages.slice(0, 12).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Input ${idx + 1}`}
                        loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"

                      />
                      <div className="absolute top-0.5 left-0.5 bg-black/60 text-white text-[8px] font-bold px-1 py-0.5 rounded leading-none">
                        {idx + 1}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-1.5 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.inputImages.length > 12 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {node.content.inputImages.length - 12} 张...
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
                <div className="grid grid-cols-4 gap-1.5">
                  {node.content.uploadedUrls.slice(0, 12).map((url: string, idx: number) => (
                    <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-cyan-500/30 group">
                      <img
                        src={url}
                        alt={`Uploaded ${idx + 1}`}
                        loading="lazy" decoding="async" className="w-full h-full object-cover"
                      />
                      <div className="absolute top-0.5 left-0.5 bg-cyan-500/80 text-white text-[8px] font-bold px-1 py-0.5 rounded leading-none">
                        {idx + 1}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                        <button
                          onClick={() => onImageClick(url)}
                          className="p-1 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                          title="预览"
                        >
                          <Maximize2 size={12} />
                        </button>
                        <button
                          onClick={() => navigator.clipboard.writeText(url)}
                          className="p-1 bg-white/10 backdrop-blur-md rounded-full text-cyan-400 hover:bg-white/20 transition-all"
                          title="复制URL"
                        >
                          <ExternalLink size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.uploadedUrls.length > 12 && (
                  <div className="text-[10px] text-gray-500 text-center">
                    还有 {node.content.uploadedUrls.length - 12} 个URL
                  </div>
                )}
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
                <div className="grid grid-cols-4 gap-1.5">
                  {node.content.downloadedImages.slice(0, 12).map((img: string, idx: number) => (
                    <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-purple-500/30 group">
                      <img
                        src={getOptimizedImageUrl(img)}
                        alt={`Downloaded ${idx + 1}`}
                        loading="lazy" decoding="async" className="w-full h-full object-cover cursor-pointer"

                      />
                      <div className="absolute top-0.5 left-0.5 bg-purple-500/80 text-white text-[8px] font-bold px-1 py-0.5 rounded leading-none">
                        {idx + 1}
                      </div>
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <button
                          onClick={() => onImageClick(img)}
                          className="p-1.5 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                        >
                          <Maximize2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                {node.content.downloadedImages.length > 12 && (
                  <div className="text-[10px] text-gray-500 text-center mt-1">
                    还有 {node.content.downloadedImages.length - 12} 张...
                  </div>
                )}
              </div>
            )}

            {!isProcessing && (!node.content.inputImages || node.content.inputImages.length === 0) && (!node.content.uploadedUrls || node.content.uploadedUrls.length === 0) && (!node.content.downloadedImages || node.content.downloadedImages.length === 0) && (
              <div
                className="relative bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center w-full"
                style={{ aspectRatio: getNodeAspectRatio(node) }}
              >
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
                    <div
                      key={idx}
                      className="relative bg-gray-900 rounded-lg overflow-hidden border border-gray-800 group w-full"
                      style={{ aspectRatio: getNodeAspectRatio(node) }}
                    >
                      <img src={url} alt={`Input ${idx + 1}`} loading="lazy" decoding="async" className="w-full h-full object-contain" />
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
                      <div
                        className="relative bg-gray-900 rounded-lg overflow-hidden group w-full"
                        style={{ aspectRatio: parseAspectRatio(video.aspectRatio || video.ratio || node.content.aspectRatio || node.content.ratio || '16:9') }}
                      >
                        <video
                          src={video.url}
                          controls
                          className="w-full h-full object-contain"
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
              <div
                className="relative bg-gray-900 rounded-xl overflow-hidden border border-gray-800 flex items-center justify-center w-full"
                style={{ aspectRatio: getNodeAspectRatio(node) }}
              >
                <div className="flex flex-col items-center gap-2 text-gray-700">
                  <ImageIcon size={40} strokeWidth={1} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">等待生成</span>
                </div>
              </div>
            )}
          </div>);
        })()}

        {/* 地表最强节点 - Seedance 2.0 多模态参考生视频 */}
        {node.type === NodeType.SEEDANCE_MULTIMODAL && (() => {
          // 收集上游所有有图片的节点
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamImages: Array<{ url: string; label: string }> = [];
          upstreamNodes.forEach((n, idx) => {
            // 🔧 修复：同一上游节点可能有多条连接（用户多选图片），用 filter 取全部
            const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);

            if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
              const urls = n.content.uploadedUrls;
              if (incomingConnections.length > 0) {
                incomingConnections.forEach(conn => {
                  const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                  upstreamImages.push({ url: urls[index], label: `上传${idx + 1}-${index + 1}` });
                });
              } else {
                // 没有带 imageIndex 的连接，取第一张
                upstreamImages.push({ url: urls[0], label: `上传${idx + 1}` });
              }
            } else if (n.content.outputImage) {
              upstreamImages.push({ url: n.content.outputImage, label: `重绘${idx + 1}` });
            } else if (getNodeOutputImage(n)) {
              const typeLabel = n.type === NodeType.CHARACTER ? '角色' :
                               n.type === NodeType.SCENE ? '场景' :
                               n.type === NodeType.BLEND ? '溶图' :
                               n.type === NodeType.STORYBOARD ? '分镜' : '图';
              upstreamImages.push({ url: getNodeOutputImage(n)!, label: `${typeLabel}${idx + 1}` });
            }
          });

          // 当前选中的参考图（从 content 或上游节点获取）
          const referenceImages: string[] = node.content.referenceImages && node.content.referenceImages.length > 0
            ? node.content.referenceImages
            : upstreamImages.slice(0, 9).map((i: { url: string }) => i.url);

          return (
            <div className="space-y-3">
              {/* 参考图预览 */}
              {referenceImages.length > 0 ? (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                    参考图片 ({referenceImages.length}/9)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {referenceImages.slice(0, 9).map((url: string, idx: number) => (
                      <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-rose-500/20 group">
                        <img src={url} alt={`参考 ${idx + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        <div className="absolute top-0.5 left-0.5 bg-rose-500 text-white text-[8px] font-black px-1 py-0.5 rounded">
                          [{idx + 1}]
                        </div>
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnnotationImageUrl(url);
                              setAnnotationImageIndex(idx);
                              setAnnotationImageSource('seedance');
                              setShowAnnotationEditor(true);
                            }}
                            className="p-1.5 bg-purple-500/80 backdrop-blur-md rounded-full text-white hover:bg-purple-500 transition-all"
                            title="标注编辑器"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onImageClick(url);
                            }}
                            className="p-1.5 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                            title="预览"
                          >
                            <Maximize2 size="14" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {referenceImages.length > 9 && (
                    <div className="text-[10px] text-orange-400 mt-1">最多支持9张，当前只使用前9张</div>
                  )}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-6 bg-rose-500/5 border border-rose-500/20 rounded-xl text-center">
                  <div className="text-[10px] text-gray-600 font-bold uppercase tracking-widest">连接上游节点以添加参考图</div>
                  <div className="text-[9px] text-gray-700">最多支持 9 张参考图片</div>
                </div>
              )}

              {/* 生成的视频列表 */}
              {node.content.videos && node.content.videos.length > 0 && (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                    生成的视频 ({node.content.videos.length}个)
                  </label>
                  <div className="space-y-2">
                    {node.content.videos.map((video: any, idx: number) => (
                      <div key={idx} className="bg-rose-500/10 border border-rose-500/20 rounded-lg p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="text-[10px] text-rose-400 font-bold">视频 {idx + 1}</div>
                          <a
                            href={video.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-[10px] text-rose-400 hover:text-rose-300 transition-colors"
                          >
                            <ExternalLink size={12} />
                            打开
                          </a>
                        </div>
                        <div
                          className="relative bg-gray-900 rounded-lg overflow-hidden group w-full"
                          style={{ aspectRatio: parseAspectRatio(video.aspectRatio || video.ratio || node.content.aspectRatio || node.content.ratio || '16:9') }}
                        >
                          {video.mode === 'sd2' && (
                            <div className="absolute top-1 right-1 bg-blue-500/80 text-white text-[8px] font-bold px-1.5 py-0.5 rounded z-10 pointer-events-none">
                              SD2
                            </div>
                          )}
                          <video
                            src={video.url}
                            controls
                            className="w-full h-full object-contain"
                            preload="metadata"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                            <div className="pointer-events-auto">
                              <button
                                onClick={() => {
                                  const videoEl = document.createElement('video');
                                  videoEl.src = video.url;
                                  videoEl.controls = true;
                                  videoEl.autoplay = true;
                                  videoEl.className = 'max-w-[90vw] max-h-[90vh]';
                                  const overlay = document.createElement('div');
                                  overlay.className = 'fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center';
                                  overlay.onclick = () => { videoEl.pause(); document.body.removeChild(overlay); };
                                  overlay.appendChild(videoEl);
                                  document.body.appendChild(overlay);
                                  videoEl.onclick = (e: MouseEvent) => e.stopPropagation();
                                }}
                                className="p-2 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                                title="全屏播放"
                              >
                                <Maximize2 size={18} />
                              </button>
                            </div>
                          </div>
                        </div>
                        {video.prompt && (
                          <div className="text-[9px] text-gray-500 truncate">提示词: {video.prompt}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {isProcessing && (
                <div className="flex flex-col items-center justify-center gap-2 py-6 bg-rose-500/10 border border-rose-500/20 rounded-lg">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage={(node.content.sd2Engine === 'sd2' ? 'SD2 生成视频中' : 'Seedance 2.0 生成视频中')}
                    color="rose"
                  />
                  <span className="text-[10px] text-gray-500">
                    {node.content.sd2Engine === 'sd2'
                      ? 'SD2 引擎运行中，预计1-3分钟...'
                      : '最强引擎运转中，耐心等待...'}
                  </span>
                  {node.content.taskId && (
                    <span className="text-[9px] text-gray-600 font-mono">任务ID: {node.content.taskId}</span>
                  )}
                </div>
              )}
            </div>
          );
        })()}

        {/* Seedance 2.0 真人模型节点 */}
        {node.type === NodeType.ZIYOU_VIDEO && (() => {
          const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
          const upstreamImages: Array<{ url: string; label: string }> = [];
          upstreamNodes.forEach((n, idx) => {
            const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);
            if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
              const urls = n.content.uploadedUrls;
              if (incomingConnections.length > 0) {
                incomingConnections.forEach(conn => {
                  const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                  upstreamImages.push({ url: urls[index], label: `图${upstreamImages.length + 1}` });
                });
              } else {
                upstreamImages.push({ url: urls[0], label: `图${upstreamImages.length + 1}` });
              }
            } else if (n.content.outputImage) {
              upstreamImages.push({ url: n.content.outputImage, label: `图${upstreamImages.length + 1}` });
            } else if (getNodeOutputImage(n)) {
              upstreamImages.push({ url: getNodeOutputImage(n)!, label: `图${upstreamImages.length + 1}` });
            }
          });

          const referenceImages: string[] = node.content.referenceImages && node.content.referenceImages.length > 0
            ? node.content.referenceImages
            : upstreamImages.slice(0, 9).map((i: { url: string }) => i.url);

          return (
            <div className="space-y-3">
              {/* 参考图预览 - 最多9张 */}
              {referenceImages.length > 0 ? (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                    参考图片 ({referenceImages.length}/9)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {referenceImages.slice(0, 9).map((url: string, idx: number) => (
                      <div key={idx} className="relative aspect-square bg-gray-900 rounded-lg overflow-hidden border border-amber-500/20 group">
                        <img src={url} alt={`参考 ${idx + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        <div className="absolute top-0.5 left-0.5 bg-amber-500 text-white text-[8px] font-black px-1 py-0.5 rounded">
                          [{idx + 1}]
                        </div>
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setAnnotationImageUrl(url);
                              setAnnotationImageIndex(idx);
                              setAnnotationImageSource('ziyou');
                              setShowAnnotationEditor(true);
                            }}
                            className="p-1.5 bg-purple-500/80 backdrop-blur-md rounded-full text-white hover:bg-purple-500 transition-all"
                            title="标注编辑器"
                          >
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onImageClick(url);
                            }}
                            className="p-1.5 bg-white/10 backdrop-blur-md rounded-full text-white hover:bg-white/20 transition-all"
                            title="预览"
                          >
                            <Maximize2 size="14" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2 py-6 bg-amber-500/5 border border-amber-500/20 rounded-xl text-center">
                  <div className="text-[10px] text-gray-600 font-bold uppercase tracking-widest">连接上游节点以添加参考图</div>
                  <div className="text-[9px] text-gray-700">最多支持 9 张参考图片</div>
                </div>
              )}

              {/* 参考视频显示 */}
              {node.content.referenceVideoUrl && (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-1 block">参考视频</label>
                  <div className="text-[10px] text-amber-400 truncate">{node.content.referenceVideoUrl}</div>
                </div>
              )}

              {/* 生成的视频列表 */}
              {node.content.videos && node.content.videos.length > 0 && (
                <div>
                  <label className="text-[9px] text-gray-500 font-black uppercase tracking-wider mb-2 block">
                    生成的视频 ({node.content.videos.length}个)
                  </label>
                  <div className="space-y-2">
                    {node.content.videos.map((video: any, idx: number) => (
                      <div key={idx} className="bg-amber-500/10 border border-amber-500/20 rounded-lg p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="text-[10px] text-amber-400 font-bold">视频 {idx + 1}</div>
                          <a href={video.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-[10px] text-amber-400 hover:text-amber-300 transition-colors">
                            <ExternalLink size={12} />打开
                          </a>
                        </div>
                        <div
                          className="relative bg-gray-900 rounded-lg overflow-hidden w-full"
                          style={{ aspectRatio: parseAspectRatio(video.aspectRatio || video.ratio || node.content.aspectRatio || node.content.ratio || '16:9') }}
                        >
                          <video src={video.url} controls className="w-full h-full object-contain" preload="metadata" />
                        </div>
                        {video.prompt && (
                          <div className="text-[9px] text-gray-500 truncate">提示词: {video.prompt}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 生成进度 */}
              {(isProcessing || node.content.status === 'processing') && (
                <div className="flex flex-col items-center justify-center gap-2 py-5 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                  <ProgressIndicator
                    progressInfo={node.progressInfo}
                    defaultMessage="Seedance 2.0 生成视频中"
                    color="amber"
                  />
                  <span className="text-[10px] text-gray-500">Seedance 2.0 运行中，预计约5分钟...</span>
                  {node.content.taskId && (
                    <span className="text-[9px] text-gray-600 font-mono">任务ID: {node.content.taskId}</span>
                  )}
                </div>
              )}

              {/* 失败提示 */}
              {node.content.status === 'failed' && node.content.errorMessage && (
                <div className="text-[10px] text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2">
                  生成失败：{node.content.errorMessage}
                </div>
              )}
            </div>
          );
        })()}

        {/* 细节重绘节点（v3.4.0） */}
        {node.type === NodeType.DETAIL_REFINE && (
          <DetailRefineNodeWrapper
            node={node}
            onUpdateContent={onUpdateContent}
            onStatusChange={(status) => {
              setIsProcessing(status === 'processing');
            }}
            onImageClick={onImageClick}
          />
        )}

        {/* 多角度调整节点 */}
        {node.type === NodeType.MULTI_ANGLE && (
          <MultiAngleNode
            nodeId={node.id}
            inputImage={node.content.inputImage}
            outputImage={node.content.outputImage}
            status={node.content.status}
            progress={node.content.progress}
            errorMessage={node.content.errorMessage}
            onImageClick={onImageClick}
          />
        )}

        {/* 3D站位控制节点 */}
        {node.type === NodeType.POSITION_CONTROL && (
          <PositionControlNode
            node={node}
            allNodes={allNodes}
            connections={connections}
            onUpdateContent={onUpdateContent}
            onImageClick={onImageClick}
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

          {(node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && (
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
                  value={node.content.model || 'gpt-image-2'}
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
                <label className={FORM_STYLES.label}>参考图（可选）</label>
                {node.content.referenceImage ? (
                  <div
                    className="relative w-full rounded-lg overflow-hidden border border-gray-700 bg-gray-900"
                    style={{ aspectRatio: getNodeAspectRatio(node) }}
                  >
                    <img
                      src={node.content.referenceImage}
                      alt="参考图"
                      className="w-full h-full object-contain"
                    />
                    <button
                      className="absolute top-1 right-1 bg-black/70 hover:bg-black/90 text-white rounded-full p-0.5 transition-all"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateContent({ referenceImage: null });
                        handleParamsInteraction();
                      }}
                    >
                      <X size={12} />
                    </button>
                    <span className="absolute bottom-1 left-1 bg-black/60 text-gray-300 text-[9px] px-1.5 py-0.5 rounded">参考图</span>
                  </div>
                ) : (
                  <>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      id={`ref-upload-${node.id}`}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onload = (event) => {
                            const base64 = event.target?.result as string;
                            onUpdateContent({ referenceImage: base64 });
                            handleParamsInteraction();
                          };
                          reader.readAsDataURL(file);
                        }
                      }}
                    />
                    <label
                      htmlFor={`ref-upload-${node.id}`}
                      className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-gray-900 border border-dashed border-gray-700 rounded-lg text-xs text-gray-500 hover:bg-gray-800 hover:border-gray-500 hover:text-gray-300 transition-all cursor-pointer"
                    >
                      <Upload size={14} />
                      上传参考图（使用 Seedream 模型生效）
                    </label>
                  </>
                )}
              </div>

              <EditPromptButton onClick={handleOpenPromptEditor} />
              <GenerateButton label="立即生成" disabled={isProcessing} onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {/* 其他节点类型的参数配置 */}
          {node.type === NodeType.BLEND && (
            <BlendNodeParams
              node={node}
              allNodes={allNodes}
              isProcessing={isProcessing}
              onUpdateContent={onUpdateContent}
              onConsumePoints={onConsumePoints}
              onRefundPoints={onRefundPoints}
              onSettlePoints={onSettlePoints}
              onImageClick={onImageClick}
              onOpenAnnotationEditor={(url, index, source) => {
                setAnnotationImageUrl(url);
                setAnnotationImageIndex(index);
                setAnnotationImageSource(source);
                setShowAnnotationEditor(true);
              }}
              onLoadTemplate={() => setShowLoadTemplate(true)}
              onSaveTemplate={() => setShowSaveTemplate(true)}
              GenerateButton={GenerateButton}
              onParamsInteraction={handleParamsInteraction}
              onProcessingStart={() => setIsProcessing(true)}
              onProcessingComplete={() => setIsProcessing(false)}
              nodeColor={nodeColor}
            />
          )}

          {node.type === NodeType.STORYBOARD && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>AI模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'gpt-image-2'}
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
                <label className={FORM_STYLES.label}>风格</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.style || ''}
                  onChange={e => {
                    onUpdateContent({ style: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="">请选择风格</option>
                  {STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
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

              {/* STORYBOARD节点专属提示词按钮（带图片选择器） */}
              <button
                onClick={() => {
                  setStoryboardEditingPrompt(node.content.prompt || '');
                  setShowStoryboardPromptEditor(true);
                }}
                className="w-full text-left bg-gray-900 border border-indigo-500/40 rounded-xl px-3 py-2.5 text-sm text-gray-400 hover:border-indigo-500 transition-all"
              >
                <div className="text-[10px] text-indigo-400 font-bold mb-1 uppercase tracking-wider">提示词（可选）</div>
                <div className="text-[11px] text-gray-400 font-mono truncate">
                  {node.content.prompt ? node.content.prompt.substring(0, 60) + (node.content.prompt.length > 60 ? '...' : '') : '点击编辑提示词，可插入图片引用[图1][图2]...'}
                </div>
              </button>
              <GenerateButton label="生成分镜" disabled={isProcessing} onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.SUPER_RES && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>清晰度档位</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.resolution || '2K'}
                  onChange={(e) => {
                    onUpdateContent({ resolution: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="2K">2K 分辨率</option>
                  <option value="4K">4K 分辨率</option>
                  <option value="8K">8K 分辨率</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>宽高比</label>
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
                  <option value="4:3">4:3 标准</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>风格</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.style || ''}
                  onChange={e => {
                    onUpdateContent({ style: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="">请选择风格</option>
                  {STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>补充说明</label>
                <textarea
                  className={`${FORM_STYLES.textarea} h-20`}
                  placeholder="描述清晰度提升的特殊要求，如增强细节、保持色彩等..."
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

              <GenerateButton label="清晰度提升" disabled={isProcessing} onClick={handleAction} nodeColor={nodeColor} />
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

              <GenerateButton label="裁剪内容" disabled={isProcessing} onClick={handleAction} nodeColor={nodeColor} />
            </div>
          )}

          {node.type === NodeType.UPLOAD && (
            <div className="space-y-3">
              {/* 上传功能区 */}
              <div className="space-y-2">
                <div className="text-[10px] text-gray-400">
                  待上传: {node.content.inputImages?.length || 0} 张图片 (Base64)
                </div>
                <GenerateButton label="上传到服务器" disabled={isProcessing} onClick={handleAction} nodeColor={nodeColor} />
              </div>

              {/* 分隔线 */}
              <div className="border-t border-gray-800"></div>

              {/* 下载功能区 */}
              <div className="space-y-2">
                <label className={FORM_STYLES.label}>下载并压缩图片</label>
                <div className="text-[9px] text-gray-500 mb-2">
                  上游图片URL: {allNodes.filter(n => node.inputIds?.includes(n.id)).filter(n => getNodeOutputImage(n) || n.content.uploadedUrls).length || 0} 张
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
                      } else {
                        const effectiveImg = getNodeOutputImage(n);
                        if (effectiveImg && typeof effectiveImg === 'string' && effectiveImg.startsWith('http')) {
                          urls.push(effectiveImg);
                        }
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
                    getNodeOutputImage(n) ||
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

          {/* 多角度调整节点参数面板 - 3D球体可视化控制器 */}
          {node.type === NodeType.MULTI_ANGLE && (() => {
            const hAngle = node.content.horizontalAngle ?? 0;
            const vAngle = node.content.verticalAngle ?? 0;
            const zoomVal = node.content.zoom ?? 5.0;

            const H_OPTIONS = [
              { label: 'front view',       value: 0 },
              { label: 'slight right',     value: 45 },
              { label: 'right side view',  value: 90 },
              { label: 'back view',        value: 180 },
              { label: 'left side view',   value: 270 },
              { label: 'slight left',      value: 315 },
            ];
            const V_OPTIONS = [
              { label: 'eye-level shot',   value: 0 },
              { label: 'low-angle shot',   value: -15 },
              { label: "worm's eye view",  value: -30 },
              { label: 'high-angle shot',  value: 30 },
              { label: "bird's eye view",  value: 60 },
            ];
            const Z_OPTIONS = [
              { label: 'extreme long shot', value: 0 },
              { label: 'long shot',         value: 2 },
              { label: 'medium long shot',  value: 4 },
              { label: 'medium shot',       value: 5 },
              { label: 'medium close-up',   value: 7 },
              { label: 'close-up',          value: 9 },
              { label: 'extreme close-up',  value: 10 },
            ];

            // 最近预设标签（用于<sks>标签）
            const hLabel = H_OPTIONS.reduce((a, b) => Math.abs(b.value - hAngle) < Math.abs(a.value - hAngle) ? b : a).label;
            const vLabel = V_OPTIONS.reduce((a, b) => Math.abs(b.value - vAngle) < Math.abs(a.value - vAngle) ? b : a).label;
            const zLabel = Z_OPTIONS.reduce((a, b) => Math.abs(b.value - zoomVal) < Math.abs(a.value - zoomVal) ? b : a).label;
            const previewTag = `<sks> ${hLabel} ${vLabel} ${zLabel}`;

            // 3D可视化参数计算
            // 椭圆轨道参数
            const cx = 130, cy = 110; // 画布中心
            const rx = 100, ry = 38;  // 水平大椭圆半径

            // 摄像机在水平椭圆上的位置（hAngle: 0=正前方，顺时针 0-360）
            const hRad = (hAngle - 90) * Math.PI / 180;
            const camX = cx + rx * Math.cos(hRad);
            const camY = cy + ry * Math.sin(hRad);

            // 垂直偏移（vAngle: 正=俯视，负=仰视，范围-30~60）
            const vOffset = -(vAngle / 60) * 55;
            const camDisplayY = camY + vOffset;

            // zoom杆长度（映射到20-80px）
            const zoomLen = 20 + (zoomVal / 10) * 60;

            // 判断摄像机是否在"前方"（y > cy 的半圆）决定层级
            const camInFront = camY >= cy;

            return (
              <div className="space-y-2">
                {/* 预览标签 */}
                <div className="px-3 py-2 bg-[#1a1a2e] border border-teal-500/30 rounded-lg font-mono text-[11px] text-teal-300 tracking-wide select-all leading-relaxed">
                  {previewTag}
                </div>

                {/* 3D 可视化球体控制器 */}
                <div
                  className="relative rounded-xl overflow-hidden select-none"
                  style={{ background: 'radial-gradient(ellipse at 50% 40%, #0d0d1a 0%, #050508 100%)', height: '220px' }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <svg
                    width="260" height="220"
                    viewBox="0 0 260 220"
                    className="w-full h-full"
                    style={{ display: 'block' }}
                  >
                    {/* 网格地面 */}
                    {[-3,-2,-1,0,1,2,3].map(i => (
                      <line key={`hg${i}`}
                        x1={cx + rx * Math.cos(-90 * Math.PI/180) + i * 28}
                        y1={cy + ry * Math.sin(-90 * Math.PI/180)}
                        x2={cx + rx * Math.cos(90 * Math.PI/180) + i * 28}
                        y2={cy + ry * Math.sin(90 * Math.PI/180) + 20}
                        stroke="#2a1040" strokeWidth="0.8" opacity="0.7"
                      />
                    ))}
                    {[-2,-1,0,1,2].map(i => (
                      <line key={`vg${i}`}
                        x1={cx - rx + i * 50} y1={cy - ry + 5}
                        x2={cx - rx + i * 50 + 30} y2={cy + ry + 20}
                        stroke="#2a1040" strokeWidth="0.8" opacity="0.7"
                      />
                    ))}

                    {/* 大椭圆轨道（水平圆） */}
                    <ellipse cx={cx} cy={cy} rx={rx} ry={ry}
                      fill="none" stroke="#e040fb" strokeWidth="2.5" opacity="0.85"
                    />

                    {/* 后半段覆盖（营造3D感，让前景轨道在上方） */}
                    <ellipse cx={cx} cy={cy} rx={rx} ry={ry}
                      fill="none" stroke="#0d0d1a" strokeWidth="3"
                      strokeDasharray={`${Math.PI * rx} ${Math.PI * rx}`}
                      strokeDashoffset={Math.PI * rx / 2}
                      opacity="1"
                    />
                    <ellipse cx={cx} cy={cy} rx={rx} ry={ry}
                      fill="none" stroke="#e040fb" strokeWidth="2.5" opacity="0.85"
                      strokeDasharray={`${Math.PI * rx} ${Math.PI * rx}`}
                      strokeDashoffset={-Math.PI * rx / 2}
                    />

                    {/* 垂直轴圆（小椭圆，竖向） */}
                    <ellipse cx={cx} cy={cy} rx={18} ry={55}
                      fill="none" stroke="#e040fb" strokeWidth="1.5" opacity="0.4"
                    />

                    {/* zoom 横杆（黄色） */}
                    <line
                      x1={cx - zoomLen / 2} y1={cy}
                      x2={cx + zoomLen / 2} y2={cy}
                      stroke="#f5a623" strokeWidth="3" strokeLinecap="round"
                    />

                    {/* 中心橙色球（目标主体） */}
                    <circle cx={cx} cy={cy} r={11} fill="#f5a623" opacity="0.95" />
                    <circle cx={cx - 3} cy={cy - 3} r={4} fill="#ffe082" opacity="0.6" />

                    {/* 竖轴粉色球（垂直角度指示） */}
                    <circle cx={cx} cy={cy + vOffset * 0.6} r={8}
                      fill="#f06292" opacity="0.9"
                    />
                    <circle cx={cx - 2} cy={cy + vOffset * 0.6 - 2} r={3}
                      fill="#f8bbd0" opacity="0.5"
                    />

                    {/* 摄像机到中心的连线 */}
                    <line
                      x1={camX} y1={camDisplayY}
                      x2={cx} y2={cy}
                      stroke="#26c6da" strokeWidth="1" opacity="0.4" strokeDasharray="3,3"
                    />

                    {/* 灰色方块（画面/镜头） */}
                    {(() => {
                      const angle = Math.atan2(camDisplayY - cy, camX - cx);
                      const px = camX + Math.cos(angle) * 18;
                      const py = camDisplayY + Math.sin(angle) * 12;
                      return (
                        <g transform={`rotate(${angle * 180 / Math.PI + 90}, ${px}, ${py})`}>
                          <rect x={px - 10} y={py - 14} width="20" height="18"
                            fill="#333355" stroke="#6666aa" strokeWidth="1.5" rx="1" opacity="0.85"
                          />
                        </g>
                      );
                    })()}

                    {/* 青色摄像机球（主控球） */}
                    <circle cx={camX} cy={camDisplayY} r={10}
                      fill="#26c6da" opacity="0.95"
                    />
                    <circle cx={camX - 3} cy={camDisplayY - 3} r={3.5}
                      fill="#b2ebf2" opacity="0.6"
                    />
                  </svg>

                  {/* 提示文字 */}
                  <div className="absolute bottom-1.5 right-2 text-[9px] text-gray-600">
                    拖动滑块调整角度
                  </div>
                </div>

                {/* H / V / Z 滑块 */}
                <div className="space-y-3 px-1">
                  {/* 水平角度 */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-black text-teal-400">水平角度</span>
                      <span className="text-[13px] font-black text-teal-300">{hAngle}°</span>
                    </div>
                    <input
                      type="range" min="0" max="360" step="1"
                      value={hAngle}
                      className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                      style={{ accentColor: '#26c6da', background: `linear-gradient(to right, #26c6da ${hAngle / 3.6}%, #1f2937 ${hAngle / 3.6}%)` }}
                      onChange={(e) => { onUpdateContent({ horizontalAngle: Number(e.target.value) }); handleParamsInteraction(); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div className="flex justify-between text-[9px] text-gray-600 mt-0.5 font-medium">
                      <span>正前方 (0)</span><span>侧面 (90/270)</span><span>背面 (180)</span>
                    </div>
                  </div>

                  {/* 垂直角度 */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-black text-teal-400">垂直角度</span>
                      <span className="text-[13px] font-black text-teal-300">{vAngle}°</span>
                    </div>
                    <input
                      type="range" min="-30" max="60" step="1"
                      value={vAngle}
                      className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                      style={{ accentColor: '#26c6da', background: `linear-gradient(to right, #26c6da ${(vAngle + 30) / 0.9}%, #1f2937 ${(vAngle + 30) / 0.9}%)` }}
                      onChange={(e) => { onUpdateContent({ verticalAngle: Number(e.target.value) }); handleParamsInteraction(); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div className="flex justify-between text-[9px] text-gray-600 mt-0.5 font-medium">
                      <span>仰视 (-30)</span><span>平视 (0)</span><span>俯视 (60)</span>
                    </div>
                  </div>

                  {/* 景别 / 缩放 */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-black text-yellow-400">景别 / 缩放</span>
                      <span className="text-[13px] font-black text-yellow-300">{Math.round(zoomVal)}</span>
                    </div>
                    <input
                      type="range" min="0" max="10" step="1"
                      value={Math.round(zoomVal)}
                      className="w-full h-1.5 rounded-full appearance-none cursor-pointer"
                      style={{ accentColor: '#f5a623', background: `linear-gradient(to right, #f5a623 ${Math.round(zoomVal) * 10}%, #1f2937 ${Math.round(zoomVal) * 10}%)` }}
                      onChange={(e) => { onUpdateContent({ zoom: Number(e.target.value) }); handleParamsInteraction(); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div className="flex justify-between text-[9px] text-gray-600 mt-0.5 font-medium">
                      <span>极远景 (0)</span><span>中景 (5)</span><span>极近景 (10)</span>
                    </div>
                  </div>
                </div>

                {/* 底部数值 + 重置 */}
                <div className="flex items-center justify-between px-3 py-2 bg-[#0d1117] border border-gray-800 rounded-lg">
                  <div className="flex items-center gap-5">
                    <div className="text-center">
                      <div className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Horizontal</div>
                      <div className="text-sm font-black text-teal-400">{hAngle}°</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Vertical</div>
                      <div className="text-sm font-black text-teal-400">{vAngle}°</div>
                    </div>
                    <div className="text-center">
                      <div className="text-[9px] text-gray-500 uppercase tracking-widest font-black">Zoom</div>
                      <div className="text-sm font-black text-yellow-400">{Math.round(zoomVal)}</div>
                    </div>
                  </div>
                  <button
                    className="p-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded-lg text-gray-400 hover:text-teal-400 transition-all"
                    title="重置默认值"
                    onClick={(e) => { e.stopPropagation(); onUpdateContent({ horizontalAngle: 0, verticalAngle: 0, zoom: 5 }); handleParamsInteraction(); }}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <RotateCcw size={12} />
                  </button>
                </div>

                <GenerateButton
                  label="生成多角度"
                  disabled={isProcessing || (() => {
                    if (node.content.inputImage) return false;
                    const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                    return !upstreamNodes.some(n =>
                      getNodeOutputImage(n) || n.content.uploadedUrls?.length > 0 || n.content.outputImage
                    );
                  })()}
                  onClick={handleAction}
                  nodeColor={nodeColor}
                />
              </div>
            );
          })()}

          {node.type === NodeType.VIDEO && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>视频生成模式</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.mode || VideoGenerationMode.FIRST_FRAME}
                  onChange={(e) => {
                    // 切换模式时重置 frameOrder，避免旧索引残留
                    onUpdateContent({ mode: e.target.value as VideoGenerationMode, frameOrder: undefined });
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

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>风格</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.style || ''}
                  onChange={e => {
                    onUpdateContent({ style: e.target.value });
                    handleParamsInteraction();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="">请选择风格</option>
                  {STYLES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </div>

              {/* 视频时长 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>视频时长（秒）</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.duration || 5}
                  onChange={(e) => { onUpdateContent({ duration: parseInt(e.target.value) }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value={5}>5 秒</option>
                  <option value={10}>10 秒</option>
                </select>
              </div>

              {/* 首尾帧模式：图片顺序调整 */}
              {(node.content.mode || VideoGenerationMode.FIRST_FRAME) === VideoGenerationMode.FIRST_LAST_FRAME && (() => {
                // 使用用户在素材管理中已选中的图片（与生成逻辑保持一致）
                const materialPanel = materialPanels?.get(node.id);
                const selectedMaterials = materialPanel?.materials.filter(m => m.selected) || [];
                const imageUrls = selectedMaterials.map(m => m.url);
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
                          <div
                            className="relative bg-gray-900 rounded border border-emerald-500/50 overflow-hidden w-full"
                            style={{ aspectRatio: getNodeAspectRatio(node) }}
                          >
                            <img
                              src={imageUrls[frameOrder[0]]}
                              alt="首帧"
                              loading="lazy" decoding="async" className="w-full h-full object-contain"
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
                          <div
                            className="relative bg-gray-900 rounded border border-emerald-500/50 overflow-hidden w-full"
                            style={{ aspectRatio: getNodeAspectRatio(node) }}
                          >
                            <img
                              src={imageUrls[frameOrder[1]]}
                              alt="尾帧"
                              loading="lazy" decoding="async" className="w-full h-full object-contain"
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

          {/* ⚡ 地表最强 SEEDANCE_MULTIMODAL 参数面板 */}
          {node.type === NodeType.SEEDANCE_MULTIMODAL && (
            <div className="space-y-3">
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>模型</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.model || 'doubao-seedance-2-0-260128'}
                  onChange={(e) => { onUpdateContent({ model: e.target.value }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="doubao-seedance-2-0-260128">Seedance 2.0 (旗舰版)</option>
                  <option value="doubao-seedance-2-0-fast-260128">Seedance 2.0 Fast (快速版)</option>
                </select>
                <div className="text-[9px] text-gray-500 mt-1">最强多模态参考生视频，最多9张参考图</div>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>视频时长（秒）</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.duration || 5}
                  onChange={(e) => { onUpdateContent({ duration: parseInt(e.target.value) }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  {[4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(s => (
                    <option key={s} value={s}>{s} 秒</option>
                  ))}
                </select>
                <div className="text-[9px] text-gray-500 mt-1">支持 4~15 秒，最长15秒</div>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>画幅比例</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.ratio || '16:9'}
                  onChange={(e) => { onUpdateContent({ ratio: e.target.value }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="16:9">16:9 横屏</option>
                  <option value="9:16">9:16 竖屏短剧</option>
                  <option value="1:1">1:1 正方形</option>
                  <option value="4:3">4:3</option>
                  <option value="3:4">3:4</option>
                  <option value="21:9">21:9 超宽屏</option>
                  <option value="adaptive">自适应（AI决定）</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>生成音频</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.generateAudio !== false ? 'true' : 'false'}
                  onChange={(e) => { onUpdateContent({ generateAudio: e.target.value === 'true' }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="true">开启（有声视频）</option>
                  <option value="false">关闭（无声视频）</option>
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>风格</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.videoStyle || ''}
                  onChange={(e) => { onUpdateContent({ videoStyle: e.target.value }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="">请选择风格（可选）</option>
                  {STYLES.map(s => <option key={s.id} value={s.id}>{s.icon} {s.label}</option>)}
                </select>
              </div>

              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>提示词（可选）</label>
                <button
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg hover:border-rose-500/60 hover:bg-gray-800 transition-all group"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSeedanceEditingPrompt(node.content.prompt || '');
                    setShowSeedancePromptEditor(true);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <span className="text-xs text-gray-400 group-hover:text-gray-200 truncate flex-1 text-left font-mono">
                    {node.content.prompt ? node.content.prompt.substring(0, 50) + (node.content.prompt.length > 50 ? '...' : '') : '点击编辑提示词...'}
                  </span>
                  <svg className="w-3.5 h-3.5 text-rose-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
                <div className="text-[9px] text-gray-500 mt-1">
                  推荐用法：[图1]人物主体，[图2]场景背景，镜头向前推移
                </div>
              </div>

              <GenerateButton
                label="⚡ 地表最强生成"
                disabled={isProcessing}
                onClick={handleAction}
                nodeColor="rose"
              />
            </div>
          )}

          {/* 🎬 自有视频模型 ZIYOU_VIDEO 参数面板 */}
          {node.type === NodeType.ZIYOU_VIDEO && (
            <div className="space-y-3">
              {/* 引擎选择 - 新增：根据分辨率动态显示/隐藏 SD2 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>生成引擎</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.sd2Engine || 'runninghub'}
                  onChange={(e) => { onUpdateContent({ sd2Engine: e.target.value }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="runninghub">RunningHub（高质量，Seedance 2.0 真人模型）</option>
                  {node.content.resolution !== '480p' && (
                    <option value="sd2">SD2（低成本，文生视频/图生视频）</option>
                  )}
                </select>
                <div className="text-[9px] text-gray-500 mt-1">
                  {node.content.resolution === '480p'
                    ? '480p 分辨率仅支持 RunningHub 引擎'
                    : node.content.sd2Engine === 'runninghub'
                      ? '使用 RunningHub ComfyUI 工作流，支持真人模型、参考视频/音频，画质更高'
                      : '使用 SD2 引擎，价格更低，支持文生视频和图生视频'}
                </div>
              </div>

              {/* SD2 模型选择 - 仅在选择 SD2 引擎时显示 */}
              {node.content.sd2Engine === 'sd2' && (
                <div className={FORM_STYLES.fieldWrapper}>
                  <label className={FORM_STYLES.label}>SD2 模型</label>
                  <select
                    className={FORM_STYLES.select}
                    value={node.content.sd2Model || 'sd2-720p-fast'}
                    onChange={(e) => { onUpdateContent({ sd2Model: e.target.value }); handleParamsInteraction(); }}
                  >
                    {(node.content.resolution === '1080p') ? (
                      <>
                        <option value="sd2-1080p-fast">SD2 1080p 快速（150点/秒，速度优先）</option>
                        <option value="sd2-1080p">SD2 1080p 高质量（200点/秒，画质优先）</option>
                      </>
                    ) : (
                      <>
                        <option value="sd2-720p-fast">SD2 快速（90点/秒，速度优先）</option>
                        <option value="sd2-720p">SD2 高质量（100点/秒，画质优先）</option>
                      </>
                    )}
                  </select>
                </div>
              )}

              {/* 提示词 - 弹窗编辑 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>提示词</label>
                <button
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-gray-900 border border-gray-700 rounded-lg hover:border-amber-500/60 hover:bg-gray-800 transition-all group"
                  onClick={(e) => {
                    e.stopPropagation();
                    setZiyouEditingPrompt(node.content.prompt || '');
                    setShowZiyouPromptEditor(true);
                  }}
                >
                  <span className="text-xs text-gray-400 group-hover:text-gray-200 truncate flex-1 text-left font-mono">
                    {node.content.prompt ? node.content.prompt.substring(0, 50) + '...' : '点击编辑提示词...'}
                  </span>
                  <svg className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
                <div className="text-[9px] text-gray-500 mt-1">
                  推荐用法：梦梦@图片2 手臂伸直；{'{'}梦梦{'}'}说："台词内容"
                </div>
              </div>

              {/* 参考视频URL */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>参考视频URL（可选）</label>
                <input
                  className={FORM_STYLES.input}
                  type="text"
                  value={node.content.referenceVideoUrl || ''}
                  placeholder="输入参考视频的URL地址"
                  onChange={(e) => { onUpdateContent({ referenceVideoUrl: e.target.value }); handleParamsInteraction(); }}
                />
                <div className="text-[9px] text-gray-500 mt-1">用于控制运镜节奏，不填则由AI自主生成</div>
              </div>

              {/* 分辨率 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>分辨率</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.resolution || '480p'}
                  onChange={(e) => {
                    const newRes = e.target.value;
                    const updates: any = { resolution: newRes };
                    // 联动 SD2 模型：切换分辨率时自动匹配对应模型
                    if (node.content.sd2Engine === 'sd2') {
                      const currentModel = node.content.sd2Model || 'sd2-720p-fast';
                      const isFast = currentModel.includes('fast');
                      if (newRes === '1080p') {
                        updates.sd2Model = isFast ? 'sd2-1080p-fast' : 'sd2-1080p';
                      } else {
                        updates.sd2Model = isFast ? 'sd2-720p-fast' : 'sd2-720p';
                      }
                    }
                    onUpdateContent(updates);
                    handleParamsInteraction();
                  }}
                >
                  <option value="480p">480p</option>
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </div>

              {/* 视频时长 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>视频时长（秒）</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.duration || '5'}
                  onChange={(e) => { onUpdateContent({ duration: e.target.value }); handleParamsInteraction(); }}
                >
                  {['4','5','6','7','8','9','10','11','12','13','14','15'].map(s => (
                    <option key={s} value={s}>{s} 秒</option>
                  ))}
                </select>
              </div>

              {/* 画幅比例 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>画幅比例</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.ratio || '16:9'}
                  onChange={(e) => { onUpdateContent({ ratio: e.target.value }); handleParamsInteraction(); }}
                >
                  <option value="16:9">16:9 横屏</option>
                  <option value="9:16">9:16 竖屏短剧</option>
                  <option value="4:3">4:3 标准</option>
                </select>
              </div>

              {/* 风格 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>风格</label>
                <select
                  className={FORM_STYLES.select}
                  value={node.content.videoStyle || ''}
                  onChange={(e) => { onUpdateContent({ videoStyle: e.target.value }); handleParamsInteraction(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <option value="">请选择风格（可选）</option>
                  {STYLES.map(s => <option key={s.id} value={s.id}>{s.icon} {s.label}</option>)}
                </select>
              </div>

              {/* 音频生成开关 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={node.content.generateAudio !== false}
                    onChange={(e) => { onUpdateContent({ generateAudio: e.target.checked }); handleParamsInteraction(); }}
                    className="w-4 h-4 rounded accent-amber-500"
                  />
                  <span className={FORM_STYLES.label}>生成音频</span>
                </label>
              </div>

              {/* 跳过错误开关 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={node.content.skip_error === true}
                    onChange={(e) => { onUpdateContent({ skip_error: e.target.checked }); handleParamsInteraction(); }}
                    className="w-4 h-4 rounded accent-amber-500"
                  />
                  <span className={FORM_STYLES.label}>跳过错误</span>
                </label>
              </div>

              {/* 种子值 */}
              <div className={FORM_STYLES.fieldWrapper}>
                <label className={FORM_STYLES.label}>种子值（0=随机）</label>
                <input
                  className={FORM_STYLES.input}
                  type="number"
                  value={node.content.seed ?? 0}
                  placeholder="0"
                  onChange={(e) => { onUpdateContent({ seed: parseInt(e.target.value) || 0 }); handleParamsInteraction(); }}
                />
              </div>

              {/* 生成按钮 */}
              <GenerateButton
                label="⚡ Seedance 2.0 真人生成"
                disabled={isProcessing || node.content.status === 'processing'}
                onClick={handleAction}
                nodeColor="amber"
              />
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
          onKeyDown={(e) => {
            // 仅阻止会影响画布的全局快捷键（保存、全选），允许复制/剪切/粘贴/撤销/重做等文本编辑操作
            if (e.ctrlKey || e.metaKey) {
              if (['s'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                e.stopPropagation();
              }
            }
          }}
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

      {/* 地表最强节点提示词编辑窗口 - 玫瑰色主题 */}
      {showSeedancePromptEditor && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowSeedancePromptEditor(false)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) {
              if (['z', 'y', 's', 'a', 'c', 'x', 'v'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                e.stopPropagation();
              }
            }
          }}
        >
          <div
            className="w-[700px] bg-[#1a1a1a] border border-rose-500/40 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 bg-rose-500 rounded-full animate-pulse"></div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider">编辑提示词</h3>
                <span className="text-xs text-rose-400 font-bold">地表最强</span>
              </div>
              <button
                onClick={() => setShowSeedancePromptEditor(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div ref={seedancePromptEditorScrollRef} className="flex-1 overflow-y-auto mb-4">
              {/* 引用素材面板 - 常驻显示 */}
              {(() => {
                const pickerUpstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                const pickerImages: Array<{ url: string; label: string }> = [];
                pickerUpstreamNodes.forEach((n, idx) => {
                  const incomingConns = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);
                  if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
                    const urls = n.content.uploadedUrls;
                    if (incomingConns.length > 0) {
                      incomingConns.forEach(conn => {
                        const imgIdx = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                        pickerImages.push({ url: urls[imgIdx], label: `图${pickerImages.length + 1}` });
                      });
                    } else {
                      pickerImages.push({ url: urls[0], label: `图${pickerImages.length + 1}` });
                    }
                  } else if (n.content.outputImage) {
                    pickerImages.push({ url: n.content.outputImage, label: `图${pickerImages.length + 1}` });
                  } else if (getNodeOutputImage(n)) {
                    pickerImages.push({ url: getNodeOutputImage(n)!, label: `图${pickerImages.length + 1}` });
                  }
                });
                const refCount = (seedanceEditingPrompt.match(/\[图\d+\]/g) || []).length;
                const remainingQuotes = 20 - refCount;
                return (
                  <div className="mb-3 bg-gray-800 border border-rose-500/40 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-rose-400">选择引用素材</span>
                      <span className="text-[10px] text-gray-500">已引用 {refCount}/20 次，还可引用 {remainingQuotes} 次</span>
                    </div>
                    {pickerImages.length === 0 ? (
                      <div className="text-[11px] text-gray-500 text-center py-3">暂无上游图片，请先连接上传下载节点</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {pickerImages.slice(0, 9).map((img, imgIdx) => (
                          <div
                            key={imgIdx}
                            className={`relative cursor-pointer rounded-lg overflow-hidden border-2 border-gray-600 hover:border-rose-500 transition-all group ${remainingQuotes <= 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                            style={{ width: 64, height: 64 }}
                            onClick={() => {
                              if (remainingQuotes <= 0) return;
                              const tag = `[${img.label}]`;
                              const before = seedanceEditingPrompt.slice(0, cursorPosition);
                              const after = seedanceEditingPrompt.slice(cursorPosition);
                              const newPrompt = before + tag + after;
                              const newCursorPos = cursorPosition + tag.length;
                              const containerScrollTop = seedancePromptEditorScrollRef.current?.scrollTop ?? 0;
                              const textareaScrollTop = seedanceTextareaRef.current?.scrollTop ?? 0;
                              setSeedanceEditingPrompt(newPrompt);
                              setCursorPosition(newCursorPos);
                              requestAnimationFrame(() => {
                                requestAnimationFrame(() => {
                                  if (seedanceTextareaRef.current) {
                                    seedanceTextareaRef.current.focus();
                                    seedanceTextareaRef.current.selectionStart = newCursorPos;
                                    seedanceTextareaRef.current.selectionEnd = newCursorPos;
                                    seedanceTextareaRef.current.scrollTop = textareaScrollTop;
                                  }
                                  if (seedancePromptEditorScrollRef.current) {
                                    seedancePromptEditorScrollRef.current.scrollTop = containerScrollTop;
                                  }
                                });
                              });
                            }}
                          >
                            <img src={img.url} alt={img.label} className="w-full h-full object-cover" />
                            <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-[9px] text-white font-bold text-center py-0.5">
                              {img.label}
                            </div>
                            <div className="absolute inset-0 bg-rose-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="relative">
                <textarea
                  ref={seedanceTextareaRef}
                  className="w-full h-[300px] bg-gray-900 border border-rose-500/30 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none font-mono"
                  placeholder="描述视频内容，点击上方素材图片可插入引用标签（最多20次）"
                  value={seedanceEditingPrompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pos = e.target.selectionStart ?? 0;
                    setSeedanceEditingPrompt(val);
                    setCursorPosition(pos);
                  }}
                  onKeyUp={(e) => {
                    const el = e.currentTarget;
                    setCursorPosition(el.selectionStart ?? 0);
                  }}
                  onClick={(e) => {
                    const el = e.currentTarget;
                    setCursorPosition(el.selectionStart ?? 0);
                    e.stopPropagation();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                <span>字符数: {seedanceEditingPrompt.length}</span>
                <span>已引用 {(seedanceEditingPrompt.match(/\[图\d+\]/g) || []).length}/20 张素材</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  onUpdateContent({ prompt: seedanceEditingPrompt });
                  setShowSeedancePromptEditor(false);
                }}
                className="flex-1 bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
              >
                保存
              </button>
              <button
                onClick={() => setShowSeedancePromptEditor(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* STORYBOARD节点专属提示词编辑弹窗 - 靛蓝色主题 */}
      {showStoryboardPromptEditor && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowStoryboardPromptEditor(false)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            const target = e.target as HTMLElement;
            // 输入框内：放行全部文本编辑快捷键（复制/粘贴/剪切/全选/撤销/重做）
            if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') return;
            // 遮罩空白处：拦截 Ctrl 快捷键，防止误触画布
            if (e.ctrlKey || e.metaKey) {
              if (['z', 'y', 's', 'a', 'c', 'x', 'v'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                e.stopPropagation();
              }
            }
          }}
        >
          <div
            className="w-[700px] bg-[#1a1a1a] border border-indigo-500/40 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 bg-indigo-500 rounded-full" />
                <h3 className="text-lg font-black text-white uppercase tracking-wider">编辑提示词</h3>
                <span className="text-xs text-indigo-400 font-bold">分镜节点</span>
              </div>
              <button
                onClick={() => setShowStoryboardPromptEditor(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div ref={storyboardPromptEditorScrollRef} className="flex-1 overflow-y-auto mb-4">
              {/* 引用素材选择面板 */}
              {(() => {
                const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                const pickerImages: Array<{ url: string; label: string }> = [];

                upstreamNodes.forEach((n) => {
                  const incomingConns = connections.filter(
                    c => c.targetId === node.id && c.sourceId === n.id
                  );
                  if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
                    const urls = n.content.uploadedUrls;
                    if (incomingConns.length > 0) {
                      incomingConns.forEach(conn => {
                        const imgIdx = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                        pickerImages.push({ url: urls[imgIdx], label: `图${pickerImages.length + 1}` });
                      });
                    } else if (urls.length > 0) {
                      pickerImages.push({ url: urls[0], label: `图${pickerImages.length + 1}` });
                    }
                  } else if (n.content.outputImage) {
                    pickerImages.push({ url: n.content.outputImage, label: `图${pickerImages.length + 1}` });
                  } else if (getNodeOutputImage(n)) {
                    pickerImages.push({ url: getNodeOutputImage(n)!, label: `图${pickerImages.length + 1}` });
                  }
                });

                const refCount = (storyboardEditingPrompt.match(/\[图\d+\]/g) || []).length;
                const remainingQuotes = 9 - refCount;

                return (
                  <div className="mb-3 bg-gray-800 border border-indigo-500/40 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-indigo-400">选择引用素材</span>
                      <span className="text-[10px] text-gray-500">
                        已引用 {refCount}/9 次，还可引用 {remainingQuotes} 次
                      </span>
                    </div>
                    {pickerImages.length === 0 ? (
                      <div className="text-[11px] text-gray-500 text-center py-3">
                        暂无上游图片，请先连接上传下载节点
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {pickerImages.slice(0, 9).map((img, imgIdx) => (
                          <div
                            key={imgIdx}
                            className={`relative cursor-pointer rounded-lg overflow-hidden border-2 border-gray-600 hover:border-indigo-500 transition-all group ${remainingQuotes <= 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                            style={{ width: 64, height: 64 }}
                            onClick={() => {
                              if (remainingQuotes <= 0) return;
                              const tag = `[${img.label}]`;
                              const before = storyboardEditingPrompt.slice(0, storyboardCursorPosition);
                              const after = storyboardEditingPrompt.slice(storyboardCursorPosition);
                              const newPrompt = before + tag + after;
                              const newCursorPos = storyboardCursorPosition + tag.length;
                              const containerScrollTop = storyboardPromptEditorScrollRef.current?.scrollTop ?? 0;
                              const textareaScrollTop = storyboardTextareaRef.current?.scrollTop ?? 0;
                              setStoryboardEditingPrompt(newPrompt);
                              setStoryboardCursorPosition(newCursorPos);
                              requestAnimationFrame(() => {
                                requestAnimationFrame(() => {
                                  if (storyboardTextareaRef.current) {
                                    storyboardTextareaRef.current.focus();
                                    storyboardTextareaRef.current.selectionStart = newCursorPos;
                                    storyboardTextareaRef.current.selectionEnd = newCursorPos;
                                    storyboardTextareaRef.current.scrollTop = textareaScrollTop;
                                  }
                                  if (storyboardPromptEditorScrollRef.current) {
                                    storyboardPromptEditorScrollRef.current.scrollTop = containerScrollTop;
                                  }
                                });
                              });
                            }}
                          >
                            <img src={img.url} alt={img.label} className="w-full h-full object-cover" />
                            <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-[9px] text-white font-bold text-center py-0.5">
                              {img.label}
                            </div>
                            <div className="absolute inset-0 bg-indigo-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="mt-2 text-[10px] text-gray-600">
                      推荐用法：[图1]人物A站立，[图2]背景场景，构图全景，面向镜头
                    </div>
                  </div>
                );
              })()}

              {/* 提示词输入框 */}
              <div className="relative">
                <textarea
                  ref={storyboardTextareaRef}
                  className="w-full h-[260px] bg-gray-900 border border-indigo-500/30 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-mono"
                  placeholder="描述分镜画面内容，点击上方素材图片可插入引用标签（最多9次）&#10;示例：[图1]主角正脸特写，眼神坚定，[图2]背景雨中街道，赛博朋克风格"
                  value={storyboardEditingPrompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pos = e.target.selectionStart ?? 0;
                    setStoryboardEditingPrompt(val);
                    setStoryboardCursorPosition(pos);
                  }}
                  onKeyUp={(e) => {
                    const el = e.currentTarget;
                    setStoryboardCursorPosition(el.selectionStart ?? 0);
                  }}
                  onClick={(e) => {
                    const el = e.currentTarget;
                    setStoryboardCursorPosition(el.selectionStart ?? 0);
                    e.stopPropagation();
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                <span>字符数: {storyboardEditingPrompt.length}</span>
                <span>已引用 {(storyboardEditingPrompt.match(/\[图\d+\]/g) || []).length}/9 张素材</span>
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex gap-3">
              <button
                onClick={() => {
                  onUpdateContent({ prompt: storyboardEditingPrompt });
                  setShowStoryboardPromptEditor(false);
                }}
                className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                保存
              </button>
              <button
                onClick={() => setShowStoryboardPromptEditor(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      

      {/* Seedance 2.0 真人模型提示词编辑弹窗 */}
      {showZiyouPromptEditor && createPortal(
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => setShowZiyouPromptEditor(false)}
          onContextMenu={(e) => e.preventDefault()}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.metaKey) {
              if (['z', 'y', 's', 'a', 'c', 'x', 'v'].includes(e.key.toLowerCase())) {
                e.preventDefault();
                e.stopPropagation();
              }
            }
          }}
        >
          <div
            className="w-[700px] bg-[#1a1a1a] border border-amber-500/40 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-2.5 h-2.5 bg-amber-500 rounded-full animate-pulse"></div>
                <h3 className="text-lg font-black text-white uppercase tracking-wider">编辑提示词</h3>
                <span className="text-xs text-amber-400 font-bold">真人模型</span>
              </div>
              <button
                onClick={() => setShowZiyouPromptEditor(false)}
                className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
              >
                <X size={20} />
              </button>
            </div>

            <div ref={ziyouPromptEditorScrollRef} className="flex-1 overflow-y-auto mb-4">
              {/* 引用素材面板 - 常驻显示 */}
              {(() => {
                const pickerUpstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
                const pickerImages: Array<{ url: string; label: string }> = [];
                pickerUpstreamNodes.forEach((n) => {
                  const incomingConns = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);
                  if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
                    const urls = n.content.uploadedUrls;
                    if (incomingConns.length > 0) {
                      incomingConns.forEach(conn => {
                        const imgIdx = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                        pickerImages.push({ url: urls[imgIdx], label: '图' + (pickerImages.length + 1) });
                      });
                    } else {
                      pickerImages.push({ url: urls[0], label: '图' + (pickerImages.length + 1) });
                    }
                  } else if (n.content.outputImage) {
                    pickerImages.push({ url: n.content.outputImage, label: '图' + (pickerImages.length + 1) });
                  } else if (getNodeOutputImage(n)) {
                    pickerImages.push({ url: getNodeOutputImage(n)!, label: '图' + (pickerImages.length + 1) });
                  }
                });
                const refCount = (ziyouEditingPrompt.match(/\[图\d+\]/g) || []).length;
                const remainingQuotes = 20 - refCount;
                return (
                  <div className="mb-3 bg-gray-800 border border-amber-500/40 rounded-xl p-3">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-amber-400">选择引用素材</span>
                      <span className="text-[10px] text-gray-500">已引用 {refCount}/20 次，还可引用 {remainingQuotes} 次</span>
                    </div>
                    {pickerImages.length === 0 ? (
                      <div className="text-[11px] text-gray-500 text-center py-3">暂无上游图片，请先连接上传下载节点</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {pickerImages.slice(0, 9).map((img, imgIdx) => (
                          <div
                            key={imgIdx}
                            className={`relative cursor-pointer rounded-lg overflow-hidden border-2 border-gray-600 hover:border-amber-500 transition-all group ${remainingQuotes <= 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                            style={{ width: 64, height: 64 }}
                            onClick={() => {
                              if (remainingQuotes <= 0) return;
                              const tag = '[' + img.label + ']';
                              const before = ziyouEditingPrompt.slice(0, ziyouCursorPosition);
                              const after = ziyouEditingPrompt.slice(ziyouCursorPosition);
                              const newPrompt = before + tag + after;
                              const newCursorPos = ziyouCursorPosition + tag.length;
                              const containerScrollTop = ziyouPromptEditorScrollRef.current?.scrollTop ?? 0;
                              const textareaScrollTop = ziyouTextareaRef.current?.scrollTop ?? 0;
                              setZiyouEditingPrompt(newPrompt);
                              setZiyouCursorPosition(newCursorPos);
                              requestAnimationFrame(() => {
                                requestAnimationFrame(() => {
                                  if (ziyouTextareaRef.current) {
                                    ziyouTextareaRef.current.focus();
                                    ziyouTextareaRef.current.selectionStart = newCursorPos;
                                    ziyouTextareaRef.current.selectionEnd = newCursorPos;
                                    ziyouTextareaRef.current.scrollTop = textareaScrollTop;
                                  }
                                  if (ziyouPromptEditorScrollRef.current) {
                                    ziyouPromptEditorScrollRef.current.scrollTop = containerScrollTop;
                                  }
                                });
                              });
                            }}
                          >
                            <img src={img.url} alt={img.label} className="w-full h-full object-cover" />
                            <div className="absolute bottom-0 left-0 right-0 bg-black/70 text-[9px] text-white font-bold text-center py-0.5">
                              {img.label}
                            </div>
                            <div className="absolute inset-0 bg-amber-500/20 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="relative">
                <textarea
                  ref={ziyouTextareaRef}
                  className="w-full h-[300px] bg-gray-900 border border-amber-500/30 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none font-mono"
                  placeholder="描述视频内容，点击上方素材图片可插入引用标签（最多20次）"
                  value={ziyouEditingPrompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pos = e.target.selectionStart ?? 0;
                    setZiyouEditingPrompt(val);
                    setZiyouCursorPosition(pos);
                  }}
                  onKeyUp={(e) => { setZiyouCursorPosition(e.currentTarget.selectionStart ?? 0); }}
                  onClick={(e) => { setZiyouCursorPosition(e.currentTarget.selectionStart ?? 0); e.stopPropagation(); }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                <span>字符数: {ziyouEditingPrompt.length}</span>
                <span>已引用 {(ziyouEditingPrompt.match(/\[图\d+\]/g) || []).length}/20 张素材</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => {
                  onUpdateContent({ prompt: ziyouEditingPrompt });
                  setShowZiyouPromptEditor(false);
                }}
                className="flex-1 bg-amber-600 hover:bg-amber-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
              >
                保存
              </button>
              <button
                onClick={() => setShowZiyouPromptEditor(false)}
                className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
              >
                取消
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* 标注编辑器 */}
      {showAnnotationEditor && (
        <ImageAnnotationEditor
          imageUrl={annotationImageUrl}
          onSave={(annotatedImageUrl, boxes, paths) => {
            console.log('🎨 标注保存:', { boxes, paths, annotatedImageUrl, annotationImageIndex, annotationImageSource });

            const upstreamNodes = allNodes.filter(n => node.inputIds?.includes(n.id));
            let displayRefImages: string[] = [];

            if (annotationImageSource === 'blend') {
              // 溶图节点：使用与UI展示完全一致的图片收集逻辑
              const characterNodes = upstreamNodes.filter(n => n.type === NodeType.CHARACTER && getNodeOutputImage(n));
              const sceneNodes = upstreamNodes.filter(n => n.type === NodeType.SCENE && getNodeOutputImage(n));
              const uploadNodes = upstreamNodes.filter(n =>
                n.type === NodeType.UPLOAD && (n.content.uploadedUrls?.length > 0 || n.content.image)
              );
              displayRefImages = [
                ...characterNodes.map(n => getNodeOutputImage(n)!),
                ...sceneNodes.map(n => getNodeOutputImage(n)!),
                ...uploadNodes.flatMap(n => n.content.uploadedUrls || [n.content.image].filter(Boolean))
              ];
              displayRefImages = displayRefImages.slice(0, 9);
            } else if (node.content.referenceImages && node.content.referenceImages.length > 0) {
              // seedance/ziyou：如果 referenceImages 已存在，直接用它
              displayRefImages = [...node.content.referenceImages];
            } else {
              // 否则从上游节点 + connections 重建（与显示逻辑一致）
              upstreamNodes.forEach(n => {
                const incomingConnections = connections.filter(c => c.targetId === node.id && c.sourceId === n.id);

                if (n.content.uploadedUrls && Array.isArray(n.content.uploadedUrls)) {
                  const urls = n.content.uploadedUrls;
                  if (incomingConnections.length > 0) {
                    incomingConnections.forEach(conn => {
                      const index = Math.min(conn.imageIndex ?? 0, urls.length - 1);
                      displayRefImages.push(urls[index]);
                    });
                  } else {
                    displayRefImages.push(urls[0]);
                  }
                } else if (n.content.outputImage) {
                  displayRefImages.push(n.content.outputImage);
                } else if (getNodeOutputImage(n)) {
                  displayRefImages.push(getNodeOutputImage(n)!);
                }
              });
              displayRefImages = displayRefImages.slice(0, 9);
            }

            console.log('🎨 当前展示的图片数组:', displayRefImages.length, '张');
            console.log('🎨 要替换的索引:', annotationImageIndex);

            // 替换对应索引位置的图片（原图直接替换，不保留）
            if (annotationImageIndex !== null && annotationImageIndex < displayRefImages.length) {
              displayRefImages[annotationImageIndex] = annotatedImageUrl;
              console.log('🎨 替换完成:', annotationImageIndex);
            } else {
              console.warn('🎨 图片索引无效:', annotationImageIndex, displayRefImages.length);
            }

            // 保存完整数组到 referenceImages，同时保存标注数据
            onUpdateContent({ referenceImages: displayRefImages, annotationBoxes: boxes, annotationPaths: paths });

            setShowAnnotationEditor(false);
            setAnnotationImageUrl('');
            setAnnotationImageIndex(null);
            setAnnotationImageSource(null);
          }}
          onClose={() => {
            setShowAnnotationEditor(false);
            setAnnotationImageUrl('');
            setAnnotationImageIndex(null);
            setAnnotationImageSource(null);
          }}
        />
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
