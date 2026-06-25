
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { NodeType, NodeData, Connection, StyleType, EngineType, MaterialItem, StoryboardExpandPanel as StoryboardExpandPanelType } from '../types';
import NodeCard from './NodeCard';
import { MaterialPanel } from './MaterialPanel';
import StoryboardExpandPanel from './StoryboardExpandPanel';
import { screenToCanvas, saveToHistory, detectCycle, distanceToConnectionPoint, HistoryState } from '../utils/canvasUtils';

// 获取节点的有效输出图片：优先返回生成图，没有则返回参考图（仅角色/场景/物品节点）
function getNodeOutputImage(node: NodeData): string | undefined {
  if (node.content.image) return node.content.image;
  if ((node.type === NodeType.CHARACTER || node.type === NodeType.SCENE || node.type === NodeType.ITEM) && node.content.referenceImage) {
    return node.content.referenceImage;
  }
  return undefined;
}
import {
  FileText,
  Sparkles,
  User,
  Map as MapIcon,
  Layers,
  Camera,
  RotateCcw,
  Grid,
  Scissors,
  Maximize,
  Upload,
  Film,
  Zap,
  Download,
  Save,
  MousePointer2,
  Hand,
  Maximize2,
  Minimize2,
  Trash2,
  BookmarkPlus,
  FolderOpen,
  X,
  Check,
  Wand2
} from 'lucide-react';
import { consumePoints, refundPoints, settlePoints } from '../services/pointsService';
import { downloadImage } from '../utils/downloadImage';
import * as workflowService from '../services/workflowService';
import { getToken } from '../services/backendApi';
import { exportWorkflow as exportWorkflowZip } from '../services/exportService';
import { importWorkflow as importWorkflowZip } from '../services/importService';

interface WorkspaceProps {
  initialPoints: number;
  onUpdatePoints: (points: number) => void;
  user?: any; // 用户信息，用于权限检查
}

// 模板数据结构
interface PromptTemplate {
  id: string;
  name: string;
  category: NodeType;
  content: string;
  createdAt: number;
}

// 素材弹窗数据结构
interface MaterialPanelData {
  id: string;
  videoNodeId: string;
  position: { x: number; y: number }; // 兼容旧数据，新逻辑优先用 userOffset
  userOffset: { x: number; y: number }; // 相对视频节点右侧的用户拖拽偏移量
  size: { width: number; height: number };
  materials: MaterialItem[];
}

const Workspace: React.FC<WorkspaceProps> = ({ initialPoints, onUpdatePoints, user }) => {
  // 工作流ID（用于后端存储）
  const [currentWorkflowId, setCurrentWorkflowId] = useState<string | null>(null);
  const [isLoadingWorkflow, setIsLoadingWorkflow] = useState(true);

  // 🔄 刷新后画布为空（不加载 localStorage 缓存）
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false); // 追踪空格键状态
  const [isMiddleDragging, setIsMiddleDragging] = useState(false); // 追踪中键拖拽状态
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);

  // v3.6.1 防抖定时器 - 工作流自动保存
  const saveNodesTimerRef = useRef<NodeJS.Timeout | null>(null);
  const saveConnectionsTimerRef = useRef<NodeJS.Timeout | null>(null);

  // 右键菜单状态
  const [contextMenu, setContextMenu] = useState<{
    visible: boolean;
    x: number;
    y: number;
    type: 'canvas' | 'node';
    nodeId?: string;
  }>({
    visible: false,
    x: 0,
    y: 0,
    type: 'canvas'
  });

  // 历史记录（撤销/重做）
  const [history, setHistory] = useState<HistoryState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // 框选状态
  const [isSelecting, setIsSelecting] = useState(false);
  const [selectionStart, setSelectionStart] = useState({ x: 0, y: 0 });
  const [selectionEnd, setSelectionEnd] = useState({ x: 0, y: 0 });
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);

  // 图片放大预览状态
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  // 连线拖拽状态
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectingFrom, setConnectingFrom] = useState<{ nodeId: string; position: { x: number; y: number } } | null>(null);
  const [connectionMousePos, setConnectionMousePos] = useState({ x: 0, y: 0 });

  // v3.6.0 上传下载节点多输出选择菜单
  const [imageSelectionMenu, setImageSelectionMenu] = useState<{
    visible: boolean;
    sourceNodeId: string;
    targetNodeId: string;
    images: string[]; // 源节点的图片列表
    position: { x: number; y: number }; // 菜单显示位置（目标节点输入点附近）
    selectedIndices: number[]; // 已选中的图片索引（多选）
  } | null>(null);

  // 🔧 使用 ref 保存最新的连接状态，解决闭包问题
  const connectingFromRef = useRef<{ nodeId: string; position: { x: number; y: number } } | null>(null);

  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [showTemplateManager, setShowTemplateManager] = useState(false);
  const [templateCategory, setTemplateCategory] = useState<NodeType | 'ALL'>('ALL');

  // 素材弹窗管理（videoNodeId -> MaterialPanel data）
  const [materialPanels, setMaterialPanels] = useState<Map<string, MaterialPanelData>>(new Map());

  // v3.0.5 分镜展开面板管理
  const [expandPanels, setExpandPanels] = useState<Map<string, StoryboardExpandPanelType>>(new Map());

  // v3.0.5 展开面板到节点的连接关系
  const [expandPanelConnections, setExpandPanelConnections] = useState<Array<{
    expandPanelId: string;
    targetNodeId: string;
  }>>([]);

  // v3.0.5 递归展开编辑状态
  const [recursiveExpandState, setRecursiveExpandState] = useState<{
    visible: boolean;
    panelId: string;
    cellIndex: number;
    prompt: string;
    gridCount: 4 | 9;
  } | null>(null);

  // 缩略图（Minimap）
  const [showMinimap, setShowMinimap] = useState(true);
  const minimapIsDraggingRef = useRef(false);

  // 强制刷新计数器（用于强制触发重渲染）
  const [, forceUpdate] = useState(0);
  const triggerRender = useCallback(() => {
    forceUpdate(prev => prev + 1);
  }, []);

  // SVG 重绘触发器 - 减少重绘次数，避免破坏 React Diff
  const [svgRenderKey, setSvgRenderKey] = useState(0);

  // 导入工作流进度状态
  const [importProgress, setImportProgress] = useState<{ message: string; current: number; total: number } | null>(null);
  // 导出工作流进度状态
  const [exportProgress, setExportProgress] = useState<{ message: string; current: number; total: number } | null>(null);
  const forceRedrawConnections = useCallback(() => {
    // 单次触发，避免多次重绘
    requestAnimationFrame(() => {
      setSvgRenderKey(prev => prev + 1);
    });
  }, []);

  // 从 localStorage 加载模板
  useEffect(() => {
    const savedTemplates = localStorage.getItem('promptTemplates');
    if (savedTemplates) {
      setTemplates(JSON.parse(savedTemplates));
    }
  }, []);

  // 🔄 初始化：从后端加载工作流（如果已登录）
  useEffect(() => {
    const initWorkflow = async () => {
      const token = getToken();

      if (!token) {
        // 未登录，直接使用localStorage数据
        console.log('📭 未登录，使用本地缓存');
        setIsLoadingWorkflow(false);
        return;
      }

      try {
        // 🔄 优先恢复 localStorage 中已有的画布数据
        const savedNodes = localStorage.getItem('workspace_nodes');
        const savedConnections = localStorage.getItem('workspace_connections');
        const hasSavedData = savedNodes && JSON.parse(savedNodes).length > 0;

        if (hasSavedData) {
          console.log('♻️ 从本地缓存恢复画布数据');
          let restoredNodes = JSON.parse(savedNodes!);

          // 模型名迁移：自动转换旧模型名到新模型名
          restoredNodes = restoredNodes.map((node: any) => {
            if (node.type === 'VIDEO_GENERATION' && node.content?.model) {
              const modelMigration: Record<string, string> = {
                'video-01-hailuo': 'MiniMax-Hailuo-02',
                'video-01': 'MiniMax-Hailuo-02',
                'hailuo-02': 'MiniMax-Hailuo-02'
              };
              const newModel = modelMigration[node.content.model];
              if (newModel && newModel !== node.content.model) {
                console.log(`🔄 模型名迁移: ${node.content.model} → ${newModel}`);
                return { ...node, content: { ...node.content, model: newModel } };
              }
            }
            return node;
          });

          setNodes(restoredNodes);
          if (savedConnections) {
            try { setConnections(JSON.parse(savedConnections)); } catch {}
          }
        }

        // 创建后端工作流（用于持久化，不影响画布显示）
        console.log('➕ 创建后端工作流记录');
        const { workflow } = await workflowService.createWorkflow({
          name: `工作流 ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`,
          description: '空白工作流',
          nodes_data: [],  // 空节点（后续自动保存会同步）
          connections_data: [],
        });
        setCurrentWorkflowId(workflow.id);
        localStorage.setItem('current_workflow_id', workflow.id);
        console.log(`✅ 工作流初始化完成: ${workflow.name}${hasSavedData ? '（已恢复本地画布）' : ''}`);
      } catch (error) {
        console.error('❌ 工作流初始化失败:', error);
      } finally {
        setIsLoadingWorkflow(false);
      }
    };

    initWorkflow();
  }, []); // 只在组件挂载时执行一次

  // ✅ 自动保存画布数据到后端（防抖2秒）
  useEffect(() => {
    // 如果正在加载或未登录，跳过保存
    if (isLoadingWorkflow || !currentWorkflowId) {
      return;
    }

    // 防抖保存到后端
    const timer = setTimeout(async () => {
      try {
        // 🔧 过滤掉 Base64 图片等大字段，只保存节点结构，避免超过后端 10mb 限制
        const nodesForBackend = nodes.map(node => {
          const { content, ...rest } = node;
          const filteredContent: Record<string, any> = {};
          for (const key in content) {
            const val = content[key];
            // 跳过 Base64 图片字段（data:image/ 开头）
            if (typeof val === 'string' && val.startsWith('data:image/')) continue;
            // 跳过 Base64 图片数组
            if (Array.isArray(val) && val.length > 0 && typeof val[0] === 'string' && val[0].startsWith('data:image/')) continue;
            // 跳过超大字符串（>50KB）
            if (typeof val === 'string' && val.length > 50000) continue;
            filteredContent[key] = val;
          }
          return { ...rest, content: filteredContent };
        });

        await workflowService.updateWorkflow(currentWorkflowId, {
          nodes_data: nodesForBackend,
          connections_data: connections,
        });
        console.log('💾 工作流自动保存成功');
      } catch (error) {
        console.error('❌ 工作流自动保存失败:', error);
      }
    }, 2000);

    return () => clearTimeout(timer);
  }, [nodes, connections, currentWorkflowId, isLoadingWorkflow]);

  // ✅ v3.6.1 保留localStorage作为离线缓存（添加500ms防抖，减少频繁写入）
  useEffect(() => {
    // 清除之前的定时器
    if (saveNodesTimerRef.current) {
      clearTimeout(saveNodesTimerRef.current);
    }

    // 设置500ms防抖
    saveNodesTimerRef.current = setTimeout(() => {
      try {
        // ⚡ 激进过滤：只保存节点结构和轻量级状态，不保存任何大字段
        const nodesToSave = nodes.map(node => {
          // 白名单模式：只保留这些核心字段
          const coreFields: Record<string, any> = {
            // 节点元数据
            engine: node.content.engine || null,

            // 任务状态（轻量级）
            status: node.content.status || 'idle',
            taskId: node.content.taskId || null,
            progress: node.content.progress || 0,

            // 配置参数（轻量级）
            intensity: node.content.intensity || null,
            style: node.content.style || null,
            aspectRatio: node.content.aspectRatio || null,

            // 文本内容（如果不太大）
            text: typeof node.content.text === 'string' && node.content.text.length < 1000
              ? node.content.text
              : null,
            name: typeof node.content.name === 'string' && node.content.name.length < 100
              ? node.content.name
              : null,

            // 错误信息
            errorMessage: node.content.errorMessage || null,

            // 图片 URL（HTTPS 地址，轻量，刷新后必须保留）
            uploadedUrls: Array.isArray(node.content.uploadedUrls) && node.content.uploadedUrls.length > 0
              ? node.content.uploadedUrls.filter((u: string) => typeof u === 'string' && u.startsWith('http'))
              : null,
            upscaledImages: Array.isArray(node.content.upscaledImages) && node.content.upscaledImages.length > 0
              ? node.content.upscaledImages.filter((u: string) => typeof u === 'string' && u.startsWith('http'))
              : null,
            croppedImages: Array.isArray(node.content.croppedImages) && node.content.croppedImages.length > 0
              ? node.content.croppedImages.filter((u: string) => typeof u === 'string' && u.startsWith('http'))
              : null,
            outputImage: typeof node.content.outputImage === 'string' && node.content.outputImage.startsWith('http')
              ? node.content.outputImage
              : null,
            image: typeof node.content.image === 'string' && node.content.image.startsWith('http')
              ? node.content.image
              : null,
            successCount: node.content.successCount || null,
            totalCount: node.content.totalCount || null,
          };

          // 移除 null 值以减小大小
          const compactContent: Record<string, any> = {};
          for (const key in coreFields) {
            if (coreFields[key] !== null) {
              compactContent[key] = coreFields[key];
            }
          }

          return {
            id: node.id,
            type: node.type,
            position: node.position,
            size: node.size,
            inputIds: node.inputIds,
            outputIds: node.outputIds,
            status: node.status,
            locked: node.locked,
            content: compactContent
          };
        });

        const saveData = JSON.stringify(nodesToSave);
        const sizeInKB = (saveData.length / 1024).toFixed(2);
        console.log(`💾 [v3.6.1防抖] 保存画布数据: ${nodes.length} 个节点, 大小: ${sizeInKB}KB`);

        localStorage.setItem('workspace_nodes', saveData);
      } catch (error) {
        console.error('保存画布数据失败:', error);
        // 如果仍然超限，清空旧数据
        if (error instanceof DOMException && error.name === 'QuotaExceededError') {
          console.warn('⚠️ localStorage 配额已满，清空旧数据');
          localStorage.removeItem('workspace_nodes');
          alert('画布数据过大，已清空本地缓存。建议使用"导出工作流"功能手动保存。');
        }
      }
    }, 500);

    // 清理函数
    return () => {
      if (saveNodesTimerRef.current) {
        clearTimeout(saveNodesTimerRef.current);
      }
    };
  }, [nodes]);

  // v3.6.1 保存连接数据（添加500ms防抖）
  useEffect(() => {
    // 清除之前的定时器
    if (saveConnectionsTimerRef.current) {
      clearTimeout(saveConnectionsTimerRef.current);
    }

    // 设置500ms防抖
    saveConnectionsTimerRef.current = setTimeout(() => {
      try {
        localStorage.setItem('workspace_connections', JSON.stringify(connections));
        console.log(`💾 [v3.6.1防抖] 保存连接数据: ${connections.length} 个连接`);
      } catch (error) {
        console.error('保存连接数据失败:', error);
      }
    }, 500);

    // 清理函数
    return () => {
      if (saveConnectionsTimerRef.current) {
        clearTimeout(saveConnectionsTimerRef.current);
      }
    };
  }, [connections]);

  // ✅ 页面加载时恢复细节重绘任务状态
  useEffect(() => {
    const restoreDetailRefineTasks = async () => {
      const token = localStorage.getItem('dazzling_star_token');
      if (!token) return;

      for (const node of nodes) {
        // 只处理细节重绘节点
        if (node.type !== NodeType.DETAIL_REFINE) continue;

        // 如果节点有 taskId 但没有 outputImage，说明任务可能已完成但状态未恢复
        if (node.content.taskId && !node.content.outputImage) {
          try {
            console.log(`🔄 恢复细节重绘任务状态: ${node.content.taskId}`);

            const response = await fetch(`/api/render-tasks/${node.content.taskId}`, {
              headers: {
                'Authorization': `Bearer ${token}`
              }
            });

            if (!response.ok) continue;

            const task = await response.json();

            console.log(`📊 任务 ${node.content.taskId} 状态:`, task.status);

            // 如果任务已完成，更新节点状态
            if (task.status === 'succeeded' && task.outputUrl) {
              console.log(`✅ 恢复完成的任务: ${node.content.taskId}`);

              updateNodeContent(node.id, {
                ...node.content,
                outputImage: task.outputUrl,
                status: 'completed',
                progress: 100
              });
            } else if (task.status === 'failed') {
              console.log(`❌ 任务失败: ${node.content.taskId}`);

              updateNodeContent(node.id, {
                ...node.content,
                status: 'failed',
                errorMessage: task.errorMessage || '渲染失败'
              });
            }
          } catch (error) {
            console.error(`恢复任务状态失败:`, error);
          }
        }
      }
    };

    // 延迟执行，确保组件完全加载后再恢复状态
    const timer = setTimeout(() => {
      restoreDetailRefineTasks();
    }, 500);

    return () => clearTimeout(timer);
  }, []); // 只在组件首次加载时执行一次

  // 保存模板到 localStorage
  const saveTemplatesToStorage = (newTemplates: PromptTemplate[]) => {
    localStorage.setItem('promptTemplates', JSON.stringify(newTemplates));
    setTemplates(newTemplates);
  };

  // 添加模板
  const addTemplate = (name: string, category: NodeType, content: string) => {
    const newTemplate: PromptTemplate = {
      id: `template-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name,
      category,
      content,
      createdAt: Date.now()
    };
    const newTemplates = [...templates, newTemplate];
    saveTemplatesToStorage(newTemplates);
  };

  // 删除模板
  const deleteTemplate = (id: string) => {
    const newTemplates = templates.filter(t => t.id !== id);
    saveTemplatesToStorage(newTemplates);
  };

  // 点数消费函数 - 调用后端 API
  // v4.5：成功返回 consume 流水 recordId（用于成功 settle / 兜底退点绑定），失败返回 null
  const handleConsumePoints = async (
    amount: number,
    description?: string,
    billing?: { modelId?: string; quantity?: number }
  ): Promise<number | null> => {
    try {
      const result = await consumePoints({
        amount,
        description,
        relatedId: null,
        modelId: billing?.modelId,
        quantity: billing?.quantity,
        expectedAmount: billing?.modelId ? amount : undefined,
      });
      // 更新前端显示的点数余额
      onUpdatePoints(result.balanceAfter);
      return result.recordId;
    } catch (error: any) {
      console.error('Failed to consume points:', error);
      alert(error.message || '点数扣除失败');
      return null;
    }
  };

  // v4.5：图片生成成功后标记 consume 流水已结算（避免被后端兜底扫描器误退）。失败静默。
  const handleSettlePoints = async (consumeRecordId: number): Promise<void> => {
    await settlePoints(consumeRecordId);
  };

  // 点数退回函数 - 生成失败时补偿
  const handleRefundPoints = async (
    amount: number,
    description?: string,
    taskId?: string
  ): Promise<void> => {
    try {
      const result = await refundPoints({ amount, description, relatedId: taskId });
      onUpdatePoints(result.balanceAfter);
      console.log(`点数退回: ${amount} 点 - ${description || '未说明'}`);
    } catch (error: any) {
      console.error('Failed to refund points:', error);
      // 退点失败：记录节点状态 + 提示用户
      if (taskId) {
        // 更新节点元数据，标记退点失败（用于后续徽标展示）
        updateNodeMeta(taskId as string, {
          refundStatus: 'failed',
          refundError: error.message,
        });
      }
      alert(`退点失败（任务 ${taskId}）：${error.message}\n\n可在节点上查看徽标并点击重试。`);
    }
  };

  // v3.0.5 创建分镜展开面板
  const handleCreateExpandPanel = useCallback((
    sourceNodeId: string,
    sourceGridIndex: number,
    gridCount: 4 | 9,
    imageUrl: string,
    prompt: string
  ): string => { // 返回panelId
    // 生成唯一面板ID
    const panelId = `expand-panel-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

    // 查找源节点位置
    const sourceNode = nodes.find(n => n.id === sourceNodeId);
    if (!sourceNode) {
      console.error('找不到源节点:', sourceNodeId);
      return panelId;
    }

    // v3.2.0 自动排列算法
    const PANEL_WIDTH = 320;
    const PANEL_HEIGHT = 200;
    const HORIZONTAL_SPACING = 20; // 横向间距
    const VERTICAL_SPACING = 20; // 纵向间距
    const FIRST_PANEL_OFFSET = 100; // 第一个面板距离源节点的距离
    const VIEWPORT_MARGIN = 50; // 视口边缘留白

    // 获取同源节点的所有展开面板（按创建时间排序）
    const siblingPanels = Array.from(expandPanels.values())
      .filter(p => p.sourceNodeId === sourceNodeId)
      .sort((a, b) => a.createdAt - b.createdAt);

    const sourceNodeScreenX = sourceNode.position.x * scale + pan.x;
    const sourceNodeScreenY = sourceNode.position.y * scale + pan.y;
    const nodeWidth = sourceNode.size?.width || 320;
    const nodeScreenWidth = nodeWidth * scale;

    let panelPosition: { x: number; y: number };

    if (siblingPanels.length === 0) {
      // 第一个面板：源节点右侧100px
      panelPosition = {
        x: sourceNodeScreenX + nodeScreenWidth + FIRST_PANEL_OFFSET,
        y: sourceNodeScreenY
      };
    } else {
      // 后续面板：横向排列，超出视口换行
      const lastPanel = siblingPanels[siblingPanels.length - 1];
      const nextX = lastPanel.position.x + lastPanel.size.width + HORIZONTAL_SPACING;

      // 检查是否超出视口宽度
      const viewportWidth = window.innerWidth;
      if (nextX + PANEL_WIDTH + VIEWPORT_MARGIN > viewportWidth) {
        // 换行：找到当前行所有面板的最大高度
        let currentRowMaxBottom = lastPanel.position.y + lastPanel.size.height;

        // 向前查找同一行的面板
        for (let i = siblingPanels.length - 2; i >= 0; i--) {
          const panel = siblingPanels[i];
          if (Math.abs(panel.position.y - lastPanel.position.y) < 10) {
            // 同一行
            currentRowMaxBottom = Math.max(currentRowMaxBottom, panel.position.y + panel.size.height);
          } else {
            break;
          }
        }

        // 换行到下一行
        panelPosition = {
          x: sourceNodeScreenX + nodeScreenWidth + FIRST_PANEL_OFFSET,
          y: currentRowMaxBottom + VERTICAL_SPACING
        };
      } else {
        // 继续横向排列
        panelPosition = {
          x: nextX,
          y: lastPanel.position.y
        };
      }
    }

    console.log('📍 展开面板位置计算 (v3.2.0 自动排列):', {
      源节点ID: sourceNodeId,
      同源面板数量: siblingPanels.length,
      是否换行: siblingPanels.length > 0 && panelPosition.x === sourceNodeScreenX + nodeScreenWidth + FIRST_PANEL_OFFSET && panelPosition.y !== sourceNodeScreenY,
      最终位置: panelPosition,
      视口宽度: window.innerWidth
    });

    // 创建新面板数据
    const newPanel: StoryboardExpandPanelType = {
      id: panelId,
      sourceNodeId,
      sourceGridIndex,
      gridCount,
      imageUrl,
      prompt,
      position: panelPosition,
      size: { width: 320, height: 200 }, // 与普通节点大小一致
      createdAt: Date.now()
    };

    // 添加到展开面板集合
    setExpandPanels(prev => {
      const newMap = new Map(prev);
      newMap.set(panelId, newPanel);
      return newMap;
    });

    // 调试信息：检查imageUrl
    const imageUrlType = imageUrl.startsWith('data:') ? 'Base64' : (imageUrl.startsWith('http') ? 'URL' : '未知格式');
    const imageUrlLength = imageUrl.length;
    console.log('✅ 展开面板已创建:', panelId, '来源格子:', sourceGridIndex, '宫格数:', gridCount);
    console.log('   图片URL类型:', imageUrlType, '长度:', imageUrlLength, '字符');
    console.log('   图片URL前100字符:', imageUrl.substring(0, 100) + '...');
    console.log('   面板位置:', panelPosition, '面板大小:', newPanel.size);

    return panelId; // 返回panelId供异步更新使用
  }, [nodes, scale, pan, expandPanels]);

  // v3.0.5 更新展开面板的图片URL（用于异步生成完成后）
  const handleUpdateExpandPanelImage = useCallback((panelId: string, imageUrl: string) => {
    setExpandPanels(prev => {
      const newMap = new Map(prev);
      const panel = newMap.get(panelId);
      if (panel) {
        newMap.set(panelId, {
          ...panel,
          imageUrl
        });
        console.log('✅ 展开面板图片已更新:', panelId, '图片长度:', imageUrl.length);
      } else {
        console.error('❌ 找不到展开面板:', panelId);
      }
      return newMap;
    });
  }, []);

  // v3.0.5 处理递归展开格子点击
  const handleRecursiveExpandClick = useCallback((panelId: string, cellIndex: number) => {
    const panel = expandPanels.get(panelId);
    if (!panel) {
      console.error('找不到展开面板:', panelId);
      return;
    }

    // 打开编辑窗口，初始提示词为父面板的提示词
    setRecursiveExpandState({
      visible: true,
      panelId,
      cellIndex,
      prompt: panel.prompt || '',
      gridCount: 9 // 默认9宫格
    });

    console.log('🔄 打开递归展开编辑窗口: 面板', panelId, '格子', cellIndex);
  }, [expandPanels]);

  // v3.0.5 保存递归展开
  const handleSaveRecursiveExpand = useCallback(async () => {
    if (!recursiveExpandState) return;

    const { panelId, cellIndex, prompt, gridCount } = recursiveExpandState;
    const parentPanel = expandPanels.get(panelId);

    if (!parentPanel) {
      console.error('找不到父面板:', panelId);
      setRecursiveExpandState(null);
      return;
    }

    // ✅ 立即关闭编辑窗口，后台继续生成
    setRecursiveExpandState(null);

    try {
      // 扣除点数
      const success = await handleConsumePoints(10, `递归展开面板${panelId}的第${cellIndex}格`);
      if (!success) {
        return;
      }

      // 获取父面板的完整宫格图
      const fullGridImage = parentPanel.imageUrl;
      if (!fullGridImage) {
        alert('父面板图片丢失，无法展开');
        return;
      }

      // ✂️ 从父面板的宫格图中切割出单个格子的图片
      const { cropGridCell } = await import('../utils/imageCrop');

      // 父面板的宫格配置
      const parentGridCols = parentPanel.gridCount === 4 ? 2 : 3;
      const parentGridRows = parentPanel.gridCount === 4 ? 2 : 3;

      console.log('🔍 递归展开切割参数:', {
        父面板ID: panelId,
        格子索引: cellIndex,
        父面板宫格: `${parentGridCols}x${parentGridRows}`
      });

      // 切割出单个格子的图片
      const singleCellImage = await cropGridCell(
        fullGridImage,
        cellIndex,
        parentGridCols,
        parentGridRows
      );

      console.log('✅ 递归展开单格图片已切割, 大小:', singleCellImage.length, '字符');

      // 构建完整的提示词，包含宫格数量信息
      const fullPrompt = `请根据参考图生成${gridCount}宫格图片（${gridCount === 4 ? '2x2' : '3x3'}），每个格子展示不同的角度或场景。

用户提示词：${prompt}`;

      console.log('🎨 递归展开调用AI生成宫格图:', {
        宫格数: gridCount,
        提示词长度: fullPrompt.length,
        参考图大小: singleCellImage.length
      });

      // 使用切割后的单张图片作为参考图生成新的宫格图
      const { generateStoryboardImage } = await import('../services/geminiService');
      const model = 'gemini-3-pro-image-preview';
      const expandedImage = await generateStoryboardImage(
        fullPrompt, // ✅ 使用完整提示词，明确告知宫格数量
        [singleCellImage], // ✅ 使用切割后的单张图片（数组）
        '16:9',
        model
      );

      console.log('🖼️ 递归展开AI生成完成:', {
        成功: !!expandedImage,
        图片大小: expandedImage?.length || 0
      });

      if (expandedImage) {
        // 生成新面板ID
        const newPanelId = `expand-panel-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;

        // 计算新面板位置：在父面板右侧400px处（屏幕坐标）
        const newPanelPosition = {
          x: parentPanel.position.x + 400,
          y: parentPanel.position.y
        };

        // 创建新面板数据
        const newPanel: StoryboardExpandPanelType = {
          id: newPanelId,
          sourceNodeId: parentPanel.sourceNodeId, // 保留原始节点ID
          sourceGridIndex: cellIndex, // 记录父面板的格子索引
          gridCount,
          imageUrl: expandedImage,
          prompt,
          parentPanelId: panelId, // 设置父面板ID
          position: newPanelPosition,
          size: { width: 500, height: 400 },
          createdAt: Date.now()
        };

        // 添加到展开面板集合
        setExpandPanels(prev => {
          const newMap = new Map(prev);
          newMap.set(newPanelId, newPanel);
          return newMap;
        });

        console.log('✅ 递归展开面板已创建:', newPanelId, '来源面板:', panelId, '格子:', cellIndex);
      }
    } catch (error) {
      console.error('递归展开失败:', error);
      alert('递归展开失败，请重试');
    }
  }, [recursiveExpandState, expandPanels, handleConsumePoints]);

  // 手动保存历史记录
  const saveHistory = useCallback(() => {
    const currentState: HistoryState = { nodes, connections };
    const result = saveToHistory(currentState, history, historyIndex);
    if (result.newHistory !== history) {
      setHistory(result.newHistory);
      setHistoryIndex(result.newIndex);
    }
  }, [nodes, connections, history, historyIndex]);

  // 撤销操作
  const handleUndo = () => {
    if (historyIndex > 0) {
      const prevState = history[historyIndex - 1];
      setNodes(JSON.parse(JSON.stringify(prevState.nodes)));
      setConnections(JSON.parse(JSON.stringify(prevState.connections)));
      setHistoryIndex(prev => prev - 1);
    }
  };

  // 监听空格键状态
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isSpacePressed) {
        setIsSpacePressed(true);
        e.preventDefault(); // 防止页面滚动
      }
      // Ctrl+Z 撤销
      if (e.ctrlKey && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      }
      // ESC键关闭图片预览
      if (e.key === 'Escape') {
        if (previewImage) {
          setPreviewImage(null);
        }
        // v3.0.5 关闭递归展开编辑窗口
        if (recursiveExpandState) {
          setRecursiveExpandState(null);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsSpacePressed(false);
        setIsPanning(false); // 释放空格键时停止拖拽
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isSpacePressed, historyIndex, history, previewImage]);

  const NODE_TYPES = [
    { type: NodeType.SCRIPT, label: '剧本', icon: <FileText size={20} />, color: 'blue' },
    { type: NodeType.CHARACTER, label: '角色', icon: <User size={20} />, color: 'purple' },
    { type: NodeType.SCENE, label: '场景', icon: <MapIcon size={20} />, color: 'green' },
    { type: NodeType.ITEM, label: '物品', icon: <MapIcon size={20} />, color: 'lime' },
    { type: NodeType.POSITION_CONTROL, label: '3D站位控制', icon: <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>, color: 'cyan' },
    { type: NodeType.BLEND, label: '溶图', icon: <Layers size={20} />, color: 'orange' },
    { type: NodeType.MULTI_ANGLE, label: '多角度调整', icon: <RotateCcw size={20} />, color: 'teal' },
    { type: NodeType.STORYBOARD, label: '分镜', icon: <Grid size={20} />, color: 'indigo' },
    { type: NodeType.IMAGE_EDIT, label: '编辑', icon: <Scissors size={20} />, color: 'pink' },
    { type: NodeType.SUPER_RES, label: '超分', icon: <Maximize size={20} />, color: 'yellow' },
    { type: NodeType.DETAIL_REFINE, label: '局部重绘', icon: <Wand2 size={20} />, color: 'violet' },
    { type: NodeType.UPLOAD, label: '上传下载', icon: <Upload size={20} />, color: 'cyan' },
    { type: NodeType.VIDEO, label: '视频', icon: <Film size={20} />, color: 'emerald' },
    { type: NodeType.SEEDANCE_MULTIMODAL, label: '地表最强', icon: <Zap size={20} />, color: 'rose' },
    { type: NodeType.ZIYOU_VIDEO, label: '真人模型', icon: <Film size={20} />, color: 'amber' },
  ];

  // 缩略图节点颜色表（按节点类型）
  const NODE_TYPE_COLORS: Record<string, string> = {
    [NodeType.SCRIPT]:             '#3b82f6',
    [NodeType.CHARACTER]:          '#a855f7',
    [NodeType.SCENE]:              '#22c55e',
    [NodeType.ITEM]:               '#84cc16',
    [NodeType.BLEND]:              '#f97316',
    [NodeType.STORYBOARD]:         '#6366f1',
    [NodeType.IMAGE_EDIT]:         '#ec4899',
    [NodeType.SUPER_RES]:          '#eab308',
    [NodeType.UPLOAD]:             '#06b6d4',
    [NodeType.VIDEO]:              '#10b981',
    [NodeType.DETAIL_REFINE]:      '#8b5cf6',
    [NodeType.MULTI_ANGLE]:        '#14b8a6',
    [NodeType.SEEDANCE_MULTIMODAL]:'#f43f5e',
    [NodeType.ZIYOU_VIDEO]:        '#f59e0b',
    [NodeType.POSITION_CONTROL]:   '#06b6d4',
  };

  const getInitialContent = (type: NodeType, overrides: any = {}) => {
    const base = { engine: EngineType.KEGE_AI };
    switch (type) {
      case NodeType.SCRIPT: return { ...base, text: '', parsed: false };
      case NodeType.CHARACTER: return { ...base, name: '', appearance: '', clothing: '', personality: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
      case NodeType.SCENE: return { ...base, name: '', type: '', atmosphere: '', elements: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
      case NodeType.ITEM: return {
        ...base,
        name: '',
        description: '',
        style: StyleType.REALISTIC,
        image: null,
        prompt: '',
        referenceImage: null,
        model: 'doubao-seedream-5-0-260128',
        aspectRatio: '16:9'
      };
      case NodeType.BLEND: return { ...base, characters: [], scene: null, image: null, prompt: '' };
      case NodeType.STORYBOARD: return { ...base, image: null, storyboard: null };
      case NodeType.VIDEO: return { ...base, inputs: [], videos: [] };
      case NodeType.ZIYOU_VIDEO: return {
        referenceImages: [],    // 参考图片 URL 数组（最多9张）
        referenceVideoUrl: '',  // 参考视频 URL
        prompt: '',             // 提示词（支持 @图片N 和 {角色名} 语法）
        resolution: '480p',     // 分辨率（固定）
        duration: '5',          // 视频时长（4-15秒，单选）
        ratio: '16:9',          // 宽高比（单选）
        generateAudio: true,    // 是否生成音频
        skip_error: false,      // 是否跳过错误
        seed: 0,                // 种子值（0=随机）
        videos: [],             // 生成结果
        status: 'idle',         // idle | processing | completed | failed
        taskId: null,
        progress: 0
      };
      case NodeType.SEEDANCE_MULTIMODAL: return {
        prompt: '',            // 文本提示词
        referenceImages: [],   // 参考图片 URL 数组（最多9张）
        duration: 5,           // 视频时长（4-15秒）
        ratio: '16:9',         // 宽高比
        generateAudio: true,   // 是否生成音频
        model: 'doubao-seedance-2-0-260128', // 默认模型
        videos: [],            // 生成结果
        generatedPrompt: ''    // 最终使用的提示词
      };
      case NodeType.DETAIL_REFINE: return {
        inputImage: null,  // 输入图片
        outputImage: null, // 输出图片
        intensity: 'medium', // 修复强度：light | medium | heavy
        status: 'idle', // idle | submitting | queued | running | completed | failed
        taskId: null, // RunningHub 任务ID
        progress: 0 // 进度 0-100
      };
      case NodeType.MULTI_ANGLE: return {
        inputImage: null,   // 输入图片
        outputImage: null,  // 输出图片
        horizontalAngle: 0,  // 水平角度（front view）
        verticalAngle: 0,    // 垂直角度（eye-level shot）
        zoom: 5.0,           // 缩放/景别（medium shot）
        status: 'idle',      // idle | submitting | queued | running | completed | failed
        taskId: null,
        progress: 0
      };
      case NodeType.POSITION_CONTROL: return {
        nodeType: 'position_control',
        characters: [],
        camera: { position: [0, 2.2, 8], rotation: [0, 0, 0], fov: 45 },
        environment: { groundEnabled: true, gridEnabled: true },
        depthMode: 'near_white',
        exportSettings: {
          width: 1280,
          height: 720,
          aspectRatio: '16:9',
          linkedToBlendAspectRatio: false,
          source: 'manual',
        },
        exports: undefined,
        dirty: false,
        lastEditedAt: new Date().toISOString(),
        lastExportedAt: undefined,
        exportSnapshot: undefined,
      };
      default: return base;
    }
  };

  const addNode = (type: NodeType, pos?: {x: number, y: number}, content?: any) => {
    let defaultPos;
    let autoConnectTarget: string | null = null;

    // POSITION_CONTROL 自动连线逻辑
    if (type === NodeType.POSITION_CONTROL && !pos) {
      const blendNodes = nodes.filter(n => n.type === NodeType.BLEND);

      if (blendNodes.length === 1) {
        // 只有 1 个 BLEND：自动放到其左侧并连线
        const blend = blendNodes[0];
        defaultPos = {
          x: blend.position.x - 420,
          y: blend.position.y,
        };
        autoConnectTarget = blend.id;
      } else if (blendNodes.length > 1) {
        // 多个 BLEND：优先使用当前选中的 BLEND
        const selectedBlend = selectedNodeId
          ? nodes.find(n => n.id === selectedNodeId && n.type === NodeType.BLEND)
          : null;

        if (selectedBlend) {
          defaultPos = {
            x: selectedBlend.position.x - 420,
            y: selectedBlend.position.y,
          };
          autoConnectTarget = selectedBlend.id;
        } else {
          // 未选中时弹窗让用户选择归属 BLEND
          const blendOptions = blendNodes.map((n, idx) => `${idx + 1}. 溶图节点 (${n.id.slice(0, 8)})`).join('\n');
          const choice = prompt(
            `画布上有 ${blendNodes.length} 个溶图节点，请选择 3D站位控制节点归属：\n\n${blendOptions}\n\n请输入编号（1-${blendNodes.length}），或取消（不自动连线）：`
          );
          if (choice) {
            const idx = parseInt(choice, 10) - 1;
            if (idx >= 0 && idx < blendNodes.length) {
              const targetBlend = blendNodes[idx];
              defaultPos = {
                x: targetBlend.position.x - 420,
                y: targetBlend.position.y,
              };
              autoConnectTarget = targetBlend.id;
            }
          }
          // 用户取消：只创建节点，不自动连线（使用默认位置）
          if (!defaultPos) {
            const rightmostNode = nodes.reduce((max, node) =>
              node.position.x > max.position.x ? node : max, nodes[0]);
            defaultPos = {
              x: rightmostNode.position.x + 400,
              y: rightmostNode.position.y,
            };
          }
        }
      }
    }

    // 如果没有指定位置，在最右边的节点右侧创建新节点
    if (!pos && !defaultPos) {
      if (nodes.length === 0) {
        defaultPos = {
          x: (100 - pan.x) / scale,
          y: (100 - pan.y) / scale
        };
      } else {
        const rightmostNode = nodes.reduce((max, node) =>
          node.position.x > max.position.x ? node : max, nodes[0]);
        defaultPos = {
          x: rightmostNode.position.x + 400,
          y: rightmostNode.position.y
        };
      }
    }

    const newNode: NodeData = {
      id: `node-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      type,
      position: pos || defaultPos,
      content: content || getInitialContent(type),
      inputIds: [],
      outputIds: [],
      status: 'idle',
    };
    setNodes(prev => [...prev, newNode]);

    // 自动连线：POSITION_CONTROL → BLEND
    if (autoConnectTarget) {
      const blendNode = nodes.find(n => n.id === autoConnectTarget);
      if (blendNode) {
        // 检查 BLEND 是否已有 position_control 输入
        const existingPCConn = connections.find(c =>
          c.targetId === blendNode.id &&
          c.targetPort === 'position_control'
        );

        if (existingPCConn) {
          // 已有 position_control 连接，询问是否替换
          if (!confirm('该溶图节点已连接一个 3D站位控制节点，是否替换？')) {
            return newNode;
          }
          // 删除旧连接
          setConnections(prev => prev.filter(c => c.id !== existingPCConn.id));
          // 更新旧源节点的 outputIds
          setNodes(prev => prev.map(n => {
            if (n.id === existingPCConn.sourceId) {
              return { ...n, outputIds: n.outputIds.filter(id => id !== existingPCConn.id) };
            }
            return n;
          }));
        }

        // 创建新连接
        const newConnId = `conn-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
        const newConnection: Connection = {
          id: newConnId,
          sourceId: newNode.id,
          targetId: blendNode.id,
          sourcePort: 'position_control',
          targetPort: 'position_control',
        };
        setConnections(prev => [...prev, newConnection]);

        // 更新节点 inputIds/outputIds
        setNodes(prev => prev.map(n => {
          if (n.id === newNode.id) {
            return { ...n, outputIds: [...n.outputIds, newConnId], version: (n.version || 1) + 1 };
          }
          if (n.id === blendNode.id) {
            return { ...n, inputIds: [...n.inputIds, newConnId], version: (n.version || 1) + 1 };
          }
          return n;
        }));
      }
    }

    return newNode;
  };

  const handleBatchAddNodes = (characters: any[], scenes: any[], basePos: {x: number, y: number}) => {
    const newNodes: NodeData[] = [];

    characters.forEach((char, i) => {
      const pos = { x: basePos.x + 400, y: basePos.y + (i * 250) - (characters.length * 125) };

      // 构建角色提示词，将AI提取的信息预填到模板中
      const characterPrompt = `身份: ${char.identity || ''}
性别：${char.gender || ''}
年龄：${char.age || ''}
身高: ${char.height || ''}
体型: ${char.bodyType || ''}
发型: ${char.hairstyle || ''}
发色: ${char.hairColor || ''}
脸型: ${char.faceShape || ''}
眼睛瞳孔: ${char.eyes || ''}
肤色: ${char.skinTone || ''}
服装: ${char.clothing || ''}
饰品: ${char.accessories || ''}
性格: ${char.personality || ''}`;

      const content = getInitialContent(NodeType.CHARACTER, {
        name: char.name,
        appearance: char.appearance || `${char.gender || ''}，${char.age || ''}，${char.bodyType || ''}`,
        clothing: char.clothing || '',
        personality: char.personality || '',
        prompt: characterPrompt // 使用预填的提示词
      });
      addNode(NodeType.CHARACTER, pos, content);
    });

    scenes.forEach((scene, i) => {
      const pos = { x: basePos.x + 800, y: basePos.y + (i * 250) - (scenes.length * 125) };

      // 构建场景提示词，将AI提取的信息预填到模板中
      const scenePrompt = `时间: ${scene.time || ''}
天气: ${scene.weather || ''}
光源: ${scene.lightSource || ''}
空间类型: ${scene.spaceType || ''}
空间尺度: ${scene.spaceScale || ''}
高度: ${scene.height || ''}
主体: ${scene.subject || ''}
前景: ${scene.foreground || ''}
氛围: ${scene.atmosphere || ''}`;

      const content = getInitialContent(NodeType.SCENE, {
        name: scene.name,
        type: scene.type || '',
        atmosphere: scene.atmosphere || '',
        elements: scene.elements || '',
        prompt: scenePrompt // 使用预填的提示词
      });
      addNode(NodeType.SCENE, pos, content);
    });
  };

  const updateNodePosition = useCallback((id: string, x: number, y: number) => {
    setNodes(prev => {
      // 查找被拖动的节点
      const draggedNode = prev.find(n => n.id === id);
      if (!draggedNode) return prev;

      // 检查被拖动的节点是否在选中列表中
      const isInSelection = selectedNodeIds.includes(id);

      let newNodes: typeof prev;

      if (isInSelection && selectedNodeIds.length > 1) {
        // 批量拖动
        const dx = x - draggedNode.position.x;
        const dy = y - draggedNode.position.y;
        newNodes = prev.map(n => {
          if (selectedNodeIds.includes(n.id)) {
            return { ...n, position: { x: n.position.x + dx, y: n.position.y + dy } };
          }
          return n;
        });
      } else {
        // 单个节点拖动
        newNodes = prev.map(n => n.id === id ? { ...n, position: { x, y } } : n);
      }

      return newNodes;
    });
  }, [selectedNodeIds]);

  const updateNodeContent = useCallback((id: string, content: any) => {
    // 第一步：更新节点内容
    setNodes(prev => {
      const newNodes = prev.map(n => n.id === id ? { ...n, content: { ...n.content, ...content } } : n);
      return newNodes;
    });

    // 第二步：延迟到下一个事件循环，确保节点状态更新完成后再同步素材弹窗
    setTimeout(() => {
      setNodes(currentNodes => {
        // 🔄 同步更新素材弹窗：如果更新的节点连接到视频节点，且有新的图片数据，同步到素材弹窗
        const updatedNode = currentNodes.find(n => n.id === id);
        if (updatedNode && updatedNode.outputIds.length > 0) {
          // 上传下载节点不向视频节点同步缩略图（由素材面板独立管理）
          if (updatedNode.type === NodeType.UPLOAD) {
            return currentNodes;
          }

          // 检查是否有视频节点连接到这个节点
          const connectedVideoNodes = updatedNode.outputIds
            .map(outputId => currentNodes.find(n => n.id === outputId))
            .filter(n => n && n.type === NodeType.VIDEO);

          if (connectedVideoNodes.length > 0) {
            // ✅ 从更新后的完整 content 中获取图片URL
            let imageUrls: string[] = [];
            const fullContent = updatedNode.content;

            if (fullContent.uploadedUrls && Array.isArray(fullContent.uploadedUrls)) {
              imageUrls = fullContent.uploadedUrls;
              console.log(`📤 [同步检测] 上传节点更新，图片数量: ${imageUrls.length}`);
            } else if (fullContent.upscaledImages && Array.isArray(fullContent.upscaledImages)) {
              imageUrls = fullContent.upscaledImages;
              console.log(`🔍 [同步检测] 超分节点更新，图片数量: ${imageUrls.length}`);
            } else if (fullContent.croppedImages && Array.isArray(fullContent.croppedImages)) {
              imageUrls = fullContent.croppedImages;
              console.log(`✂️ [同步检测] 编辑节点更新，图片数量: ${imageUrls.length}`);
            } else if (fullContent.outputImage) {
              // 🆕 细节重绘节点：输出图片（outputImage）
              imageUrls = [fullContent.outputImage];
              console.log(`🖌️ [同步检测] 细节重绘节点更新，输出图片存在`);
            } else if (fullContent.image) {
              imageUrls = [fullContent.image];
              console.log(`🖼️ [同步检测] 单图节点更新`);
            }

            // 如果有新图片，更新所有连接的视频节点的素材弹窗
            if (imageUrls.length > 0) {
              setMaterialPanels(prevPanels => {
                const newMap = new Map(prevPanels);

                connectedVideoNodes.forEach(videoNode => {
                  if (!videoNode) return;

                  const existing = newMap.get(videoNode.id);
                  if (existing) {
                    // 素材弹窗已存在，追加新图片（去重）
                    const existingUrls = existing.materials.map(m => m.url);
                    const newImages = imageUrls.filter(url => !existingUrls.includes(url));

                    if (newImages.length > 0) {
                      const nextOrder = existing.materials.length;
                      const newMaterials: MaterialItem[] = newImages.map((url, idx) => ({
                        id: `material-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 6)}`,
                        url,
                        selected: false,
                        order: nextOrder + idx
                      }));

                      console.log(`🔄 [同步更新] 节点 ${id} 更新后，向视频节点 ${videoNode.id} 的素材弹窗追加 ${newImages.length} 张图片`);

                      newMap.set(videoNode.id, {
                        ...existing,
                        materials: [...existing.materials, ...newMaterials]
                      });
                    }
                  } else {
                    // 素材弹窗不存在，创建新的
                    const panelId = `panel-${videoNode.id}-${Date.now()}`;
                    const materials: MaterialItem[] = imageUrls.map((url, idx) => ({
                      id: `material-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 6)}`,
                      url,
                      selected: false,
                      order: idx
                    }));

                    console.log(`✨ [同步创建] 节点 ${id} 更新后，为视频节点 ${videoNode.id} 创建素材弹窗，包含 ${materials.length} 张图片`);

                    newMap.set(videoNode.id, {
                      id: panelId,
                      videoNodeId: videoNode.id,
                      position: { x: videoNode.position.x + (videoNode.size?.width ?? 320) + 20, y: videoNode.position.y },
                      userOffset: { x: 0, y: 0 },
                      size: { width: 350, height: 400 },
                      materials
                    });
                  }
                });

                return newMap;
              });
            }
          }
        }

        return currentNodes; // 返回当前节点状态，不再修改
      });
    }, 0);
  }, []);

  const updateNodeSize = useCallback((id: string, width: number, height: number) => {
    setNodes(prev => prev.map(n => n.id === id ? { ...n, size: { width, height } } : n));
  }, []);

  // 更新节点元数据（用于退点失败徽标等状态）
  const updateNodeMeta = useCallback((id: string, meta: Record<string, any>) => {
    setNodes(prev => prev.map(n => n.id === id ? { ...n, meta: { ...(n.meta || {}), ...meta } } : n));
  }, []);

  const removeNode = (id: string) => {
    // 清理受影响节点的 inputIds 和 outputIds
    setNodes(prev => prev
      .filter(n => n.id !== id)
      .map(n => ({
        ...n,
        inputIds: n.inputIds.filter(inputId => inputId !== id),
        outputIds: n.outputIds.filter(outputId => outputId !== id)
      }))
    );
    setConnections(prev => prev.filter(c => c.sourceId !== id && c.targetId !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);

    // 如果删除的是视频节点，同时删除对应的素材弹窗
    const nodeToDelete = nodes.find(n => n.id === id);
    if (nodeToDelete && nodeToDelete.type === NodeType.VIDEO) {
      setMaterialPanels(prev => {
        const newMap = new Map(prev);
        newMap.delete(id);
        return newMap;
      });
    }
  };

  const copyNode = (id: string) => {
    const nodeToCopy = nodes.find(n => n.id === id);
    if (!nodeToCopy) return;

    // 创建副本，偏移位置避免重叠
    const newNode: NodeData = {
      ...nodeToCopy,
      id: `node-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      position: {
        x: nodeToCopy.position.x + 50,
        y: nodeToCopy.position.y + 50
      },
      inputIds: [],
      outputIds: []
    };
    setNodes(prev => [...prev, newNode]);
  };

  const toggleNodeLock = (id: string) => {
    setNodes(prev => prev.map(n =>
      n.id === id ? { ...n, locked: !n.locked } : n
    ));
  };

  // 删除连接
  const removeConnection = (connectionId: string) => {
    setConnections(prev => prev.filter(c => c.id !== connectionId));
    // 更新相关节点的 inputIds 和 outputIds
    const conn = connections.find(c => c.id === connectionId);
    if (conn) {
      setNodes(prev => prev.map(n => {
        if (n.id === conn.sourceId) {
          return { ...n, outputIds: n.outputIds.filter(id => id !== conn.targetId) };
        } else if (n.id === conn.targetId) {
          return { ...n, inputIds: n.inputIds.filter(id => id !== conn.sourceId) };
        }
        return n;
      }));
    }

    // 手动保存历史记录
    setTimeout(() => saveHistory(), 0);
  };

  const handleConnect = (sourceId: string, targetId: string) => {
    console.log('🔗 [handleConnect] 开始创建连接:', { sourceId, targetId });

    // 🛡️ 环路检测：防止形成循环连接
    if (detectCycle(connections, sourceId, targetId)) {
      console.warn('⚠️ 检测到环路，无法创建连接');
      alert('无法创建连接：此连接会形成循环依赖');
      return;
    }

    // 创建连接
    const newConnection: Connection = {
      id: Date.now().toString(),
      sourceId,
      targetId
    };
    console.log('✅ [handleConnect] 连接对象已创建:', newConnection);

    // 🔄 同时更新 connections 和 nodes，确保状态同步
    let updatedNodes: NodeData[] = [];
    flushSync(() => {
      // 第一步：更新 connections
      setConnections(prev => [...prev, newConnection]);

      // 第二步：更新 nodes 的 inputIds、outputIds 和 version
      setNodes(prev => {
        updatedNodes = prev.map(n => {
          if (n.id === sourceId) {
            // 源节点：更新 outputIds 和 version
            return {
              ...n,
              outputIds: [...n.outputIds, targetId],
              version: (n.version || 0) + 1 // 递增版本号
            };
          } else if (n.id === targetId) {
            // 目标节点：更新 inputIds 和 version
            return {
              ...n,
              inputIds: [...n.inputIds, sourceId],
              version: (n.version || 0) + 1 // 递增版本号
            };
          }
          return n;
        });
        return updatedNodes;
      });
    });

    // 🎨 在状态全部更新后，强制重绘连接线（使用双重RAF确保DOM已更新）
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        forceRedrawConnections();
      });
    });

    // ⏰ 延迟到下一个事件循环，确保节点状态更新完成后再创建素材弹窗
    setTimeout(() => {
      // ✅ 使用最新的节点状态（从 updatedNodes 或重新读取）
      setNodes(currentNodes => {
        // 如果目标节点是视频节点，创建或更新素材弹窗
        const targetNode = currentNodes.find(n => n.id === targetId);
        console.log('🔗 连接完成 - 目标节点:', targetNode?.type, '目标ID:', targetId);

        if (targetNode && targetNode.type === NodeType.VIDEO) {
          const sourceNode = currentNodes.find(n => n.id === sourceId);
          console.log('📹 视频节点连接 - 源节点:', sourceNode?.type, '源ID:', sourceId);

          // 上传下载节点不向视频节点传输缩略图（由素材面板独立管理）
          if (sourceNode?.type === NodeType.UPLOAD) {
            console.log('⏭️ 上传节点连接视频节点，跳过缩略图同步');
            return currentNodes;
          }

          // 获取源节点的图片URL
          let imageUrls: string[] = [];
          if (sourceNode?.content?.uploadedUrls && Array.isArray(sourceNode.content.uploadedUrls)) {
            // 上传节点：有多个URL
            imageUrls = sourceNode.content.uploadedUrls;
            console.log('📤 来自上传节点，图片数量:', imageUrls.length);
          } else if (sourceNode?.content?.upscaledImages && Array.isArray(sourceNode.content.upscaledImages)) {
            // 超分节点：有多个超分后的图片
            imageUrls = sourceNode.content.upscaledImages;
            console.log('🔍 来自超分节点，图片数量:', imageUrls.length);
          } else if (sourceNode?.content?.croppedImages && Array.isArray(sourceNode.content.croppedImages)) {
            // 图片编辑节点：有多个裁切后的图片
            imageUrls = sourceNode.content.croppedImages;
            console.log('✂️ 来自编辑节点，图片数量:', imageUrls.length);
          } else if (sourceNode?.content?.outputImage) {
            // 🆕 细节重绘节点：输出图片（outputImage）
            imageUrls = [sourceNode.content.outputImage];
            console.log('🖌️ 来自细节重绘节点，输出图片URL存在:', !!sourceNode.content.outputImage);
          } else if (sourceNode && getNodeOutputImage(sourceNode)) {
            // 单张图片节点（角色、场景、物品、溶图、导演、分镜），角色/场景/物品支持回退参考图
            const effectiveImg = getNodeOutputImage(sourceNode)!;
            imageUrls = [effectiveImg];
            console.log('🖼️ 来自单图节点，图片URL存在:', !!effectiveImg);
          }

          console.log('📊 总共获取到图片数量:', imageUrls.length);

          if (imageUrls.length > 0) {
            setMaterialPanels(prev => {
              const newMap = new Map(prev);
              const existing = newMap.get(targetId);

              if (existing) {
                // 素材弹窗已存在，追加新图片
                const existingUrls = existing.materials.map(m => m.url);
                const newImages = imageUrls.filter(url => !existingUrls.includes(url));
                const nextOrder = existing.materials.length;

                const newMaterials: MaterialItem[] = newImages.map((url, idx) => ({
                  id: `material-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 6)}`,
                  url,
                  selected: false,
                  order: nextOrder + idx
                }));

                console.log('➕ 素材弹窗已存在，追加图片:', newImages.length);

                newMap.set(targetId, {
                  ...existing,
                  materials: [...existing.materials, ...newMaterials]
                });
              } else {
                // 创建新素材弹窗
                const videoNodePos = targetNode.position;
                const panelId = `panel-${targetId}-${Date.now()}`;

                const materials: MaterialItem[] = imageUrls.map((url, idx) => ({
                  id: `material-${Date.now()}-${idx}-${Math.random().toString(36).substr(2, 6)}`,
                  url,
                  selected: false,
                  order: idx
                }));

                console.log('✨ 创建新素材弹窗 - 位置:', videoNodePos, '素材数量:', materials.length);

                newMap.set(targetId, {
                  id: panelId,
                  videoNodeId: targetId,
                  position: { x: videoNodePos.x + (targetNode.size?.width ?? 320) + 20, y: videoNodePos.y },
                  userOffset: { x: 0, y: 0 },
                  size: { width: 350, height: 400 },
                  materials
                });
              }

              console.log('🗺️ 素材弹窗总数:', newMap.size);
              return newMap;
            });
          } else {
            console.warn('⚠️ 未获取到图片URL，无法创建素材弹窗');
          }
        } else if (targetNode && targetNode.type === NodeType.DETAIL_REFINE) {
          // 🎨 细节重绘节点连接：自动传递上游图片到inputImage
          const sourceNode = currentNodes.find(n => n.id === sourceId);
          console.log('🖌️ 细节重绘节点连接 - 源节点:', sourceNode?.type, '源ID:', sourceId);

          // 🔧 获取源节点的图片（支持多种数据源）
          let inputImageUrl: string | null = null;

          if (sourceNode?.content?.uploadedUrls && Array.isArray(sourceNode.content.uploadedUrls) && sourceNode.content.uploadedUrls.length > 0) {
            // 上传下载节点：取第一张图片
            inputImageUrl = sourceNode.content.uploadedUrls[0];
            console.log('📤 来自上传下载节点，使用第一张图片');
          } else if (sourceNode?.content?.upscaledImages && Array.isArray(sourceNode.content.upscaledImages) && sourceNode.content.upscaledImages.length > 0) {
            // 超分节点：取第一张图片
            inputImageUrl = sourceNode.content.upscaledImages[0];
            console.log('🔍 来自超分节点，使用第一张图片');
          } else if (sourceNode?.content?.croppedImages && Array.isArray(sourceNode.content.croppedImages) && sourceNode.content.croppedImages.length > 0) {
            // 图片编辑节点：取第一张图片
            inputImageUrl = sourceNode.content.croppedImages[0];
            console.log('✂️ 来自图片编辑节点，使用第一张图片');
          } else if (sourceNode?.content?.outputImage) {
            // 细节重绘节点：使用输出图片
            inputImageUrl = sourceNode.content.outputImage;
            console.log('🖌️ 来自细节重绘节点，使用输出图片');
          } else if (sourceNode && getNodeOutputImage(sourceNode)) {
            // 单图节点，角色/场景/物品支持回退参考图
            inputImageUrl = getNodeOutputImage(sourceNode)!;
            console.log('🖼️ 来自单图节点');
          }

          if (inputImageUrl) {
            // 更新细节重绘节点的inputImage
            return currentNodes.map(n => {
              if (n.id === targetId) {
                console.log('✅ 设置细节重绘节点的inputImage:', inputImageUrl!.substring(0, 50) + '...');
                return {
                  ...n,
                  content: {
                    ...n.content,
                    inputImage: inputImageUrl
                  }
                };
              }
              return n;
            });
          } else {
            console.warn('⚠️ 源节点没有图片，无法传递到细节重绘节点');
          }
        } else if (targetNode && targetNode.type === NodeType.STORYBOARD) {
          // 🎬 分镜节点连接：自动传递上游图片到image
          const sourceNode = currentNodes.find(n => n.id === sourceId);
          console.log('🎬 分镜节点连接 - 源节点:', sourceNode?.type, '源ID:', sourceId);
          console.log('🔍 源节点内容:', {
            hasUploadedUrls: !!sourceNode?.content?.uploadedUrls,
            uploadedUrlsLength: sourceNode?.content?.uploadedUrls?.length,
            hasImage: !!sourceNode?.content?.image,
            imageValue: sourceNode?.content?.image?.substring(0, 50)
          });

          // 🔧 获取源节点的图片（支持多种数据源）
          let imageUrl: string | null = null;

          if (sourceNode?.content?.uploadedUrls && Array.isArray(sourceNode.content.uploadedUrls) && sourceNode.content.uploadedUrls.length > 0) {
            // 上传下载节点：取第一张图片
            imageUrl = sourceNode.content.uploadedUrls[0];
            console.log('📤 来自上传下载节点，使用第一张图片:', imageUrl?.substring(0, 50));
          } else if (sourceNode?.content?.upscaledImages && Array.isArray(sourceNode.content.upscaledImages) && sourceNode.content.upscaledImages.length > 0) {
            // 超分节点：取第一张图片
            imageUrl = sourceNode.content.upscaledImages[0];
            console.log('🔍 来自超分节点，使用第一张图片');
          } else if (sourceNode?.content?.croppedImages && Array.isArray(sourceNode.content.croppedImages) && sourceNode.content.croppedImages.length > 0) {
            // 图片编辑节点：取第一张图片
            imageUrl = sourceNode.content.croppedImages[0];
            console.log('✂️ 来自图片编辑节点，使用第一张图片');
          } else if (sourceNode?.content?.outputImage) {
            // 细节重绘节点：使用输出图片
            imageUrl = sourceNode.content.outputImage;
            console.log('🖌️ 来自细节重绘节点，使用输出图片');
          } else if (sourceNode && getNodeOutputImage(sourceNode)) {
            // 单图节点，角色/场景/物品支持回退参考图
            imageUrl = getNodeOutputImage(sourceNode)!;
            console.log('🖼️ 来自单图节点:', imageUrl?.substring(0, 50));
          }

          if (imageUrl) {
            // 更新分镜节点的image
            console.log('✅ 准备设置分镜节点的image:', imageUrl?.substring(0, 50));
            return currentNodes.map(n => {
              if (n.id === targetId) {
                console.log('✅ 正在设置分镜节点的image');
                return {
                  ...n,
                  content: {
                    ...n.content,
                    image: imageUrl
                  }
                };
              }
              return n;
            });
          } else {
            console.warn('⚠️ 源节点没有图片，无法传递到分镜节点');
            console.warn('⚠️ 源节点完整内容:', sourceNode?.content);
          }
        }

        return currentNodes; // 返回当前节点状态，不再修改
      });

      // 📝 手动保存历史记录
      setTimeout(() => saveHistory(), 100);
    }, 50); // 增加延迟到50ms，确保状态完全更新
  };

  // v3.6.0 处理带 imageIndex 的连接创建（上传下载节点多输出选择）
  const handleConnectWithImageIndex = (sourceId: string, targetId: string, imageIndex: number) => {
    // 🛡️ 环路检测：防止形成循环连接
    if (detectCycle(connections, sourceId, targetId)) {
      console.warn('⚠️ 检测到环路，无法创建连接');
      alert('无法创建连接：此连接会形成循环依赖');
      return;
    }

    // 创建带 imageIndex 的连接
    const newConnection: Connection = {
      id: Date.now().toString(),
      sourceId,
      targetId,
      imageIndex // v3.6.0 新增字段
    };

    console.log('✅ 创建多输出连接:', sourceId, '->', targetId, 'imageIndex:', imageIndex);

    // 🔄 同时更新 connections 和 nodes，确保状态同步
    let updatedNodes: NodeData[] = [];
    flushSync(() => {
      // 第一步：更新 connections
      setConnections(prev => [...prev, newConnection]);

      // 第二步：更新 nodes 的 inputIds、outputIds 和 version
      setNodes(prev => {
        updatedNodes = prev.map(n => {
          if (n.id === sourceId) {
            // 源节点：更新 outputIds 和 version
            return {
              ...n,
              outputIds: [...n.outputIds, targetId],
              version: (n.version || 0) + 1 // 递增版本号
            };
          } else if (n.id === targetId) {
            // 目标节点：更新 inputIds 和 version
            return {
              ...n,
              inputIds: [...n.inputIds, sourceId],
              version: (n.version || 0) + 1 // 递增版本号
            };
          }
          return n;
        });
        return updatedNodes;
      });
    });

    // 🎨 在状态全部更新后，强制重绘连接线
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        forceRedrawConnections();
      });
    });

    // ⏰ 延迟到下一个事件循环，处理数据传递
    setTimeout(() => {
      setNodes(currentNodes => {
        const targetNode = currentNodes.find(n => n.id === targetId);
        const sourceNode = currentNodes.find(n => n.id === sourceId);

        if (targetNode && sourceNode && sourceNode.type === NodeType.UPLOAD) {
          // 从上传下载节点获取指定索引的图片
          // 🔧 修复：同时支持 uploadedUrls（URL）、downloadedImages（下载的Base64）和 inputImages（Base64）
          const sourceImages = sourceNode.content.uploadedUrls || sourceNode.content.downloadedImages || sourceNode.content.inputImages || sourceNode.content.outputImages || sourceNode.content.images || [];
          const selectedImage = sourceImages[imageIndex];

          if (selectedImage) {
            console.log(`📸 传递第 ${imageIndex + 1} 张图片到目标节点`);
            console.log(`📸 图片格式:`, selectedImage.startsWith('data:') ? 'Base64' : selectedImage.startsWith('http') ? 'URL' : 'unknown');

            // 根据目标节点类型传递数据
            if (targetNode.type === NodeType.VIDEO) {
              // 视频节点：创建或更新素材弹窗
              setMaterialPanels(prev => {
                const newMap = new Map(prev);
                const existing = newMap.get(targetId);

                if (existing) {
                  // 追加图片
                  const existingUrls = existing.materials.map(m => m.url);
                  if (!existingUrls.includes(selectedImage)) {
                    const nextOrder = existing.materials.length;
                    const newMaterial: MaterialItem = {
                      id: `material-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                      url: selectedImage,
                      selected: false,
                      order: nextOrder
                    };
                    console.log(`➕ 向视频节点素材弹窗追加图片 #${imageIndex + 1}`);
                    newMap.set(targetId, {
                      ...existing,
                      materials: [...existing.materials, newMaterial]
                    });
                  }
                } else {
                  // 创建新素材弹窗
                  const panelId = `panel-${targetId}-${Date.now()}`;
                  const material: MaterialItem = {
                    id: `material-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                    url: selectedImage,
                    selected: false,
                    order: 0
                  };
                  console.log(`✨ 为视频节点创建素材弹窗，包含图片 #${imageIndex + 1}`);
                  newMap.set(targetId, {
                    id: panelId,
                    videoNodeId: targetId,
                    position: { x: targetNode.position.x + (targetNode.size?.width ?? 320) + 20, y: targetNode.position.y },
                    userOffset: { x: 0, y: 0 },
                    size: { width: 350, height: 400 },
                    materials: [material]
                  });
                }
                return newMap;
              });
            } else if (targetNode.type === NodeType.DETAIL_REFINE) {
              // 🎨 细节重绘节点：传递到 inputImage 字段
              updateNodeContent(targetId, {
                inputImage: selectedImage
              });
              console.log(`✅ 向细节重绘节点传递图片 #${imageIndex + 1} 到 inputImage`);
            } else if (targetNode.type === NodeType.STORYBOARD) {
              // 🎬 分镜节点：传递到 image 字段（单数）
              console.log(`🎬 [多输出选择] 向分镜节点传递图片 #${imageIndex + 1}`);
              console.log(`🔍 [多输出选择] 图片URL:`, selectedImage?.substring(0, 50));
              updateNodeContent(targetId, {
                image: selectedImage
              });
              console.log(`✅ [多输出选择] 向分镜节点传递图片 #${imageIndex + 1} 到 image`);
            } else {
              // 其他节点：传递单张图片（数组形式，但只有一个元素）
              updateNodeContent(targetId, {
                images: [selectedImage]
              });
              console.log(`✅ 向节点传递图片 #${imageIndex + 1}`);
            }
          } else {
            console.error(`❌ 无法获取图片，imageIndex: ${imageIndex}, 可用图片数量: ${sourceImages.length}`);
          }
        }

        return currentNodes;
      });

      // 📝 手动保存历史记录
      setTimeout(() => saveHistory(), 100);
    }, 50);
  };

  // 开始连线
  const startConnection = (nodeId: string, position: { x: number; y: number }) => {
    console.log('🟢 开始连线 from:', nodeId, 'position:', position);
    const connectionData = { nodeId, position };
    setIsConnecting(true);
    setConnectingFrom(connectionData);
    connectingFromRef.current = connectionData; // 同步保存到 ref
    setConnectionMousePos(position);
  };

  // 结束连线
  const endConnection = async (targetNodeId?: string) => {
    // 使用 ref 获取最新的连接状态，避免闭包问题
    const currentConnectingFrom = connectingFromRef.current;

    console.log('🔵 尝试结束连线 to:', targetNodeId, 'connectingFromRef:', currentConnectingFrom);

    if (currentConnectingFrom && targetNodeId && targetNodeId !== currentConnectingFrom.nodeId) {
      const sourceId = currentConnectingFrom.nodeId;

      // 🆕 检查源是否是展开面板
      const isExpandPanel = sourceId.startsWith('expand-panel-');

      if (isExpandPanel) {
        // 展开面板连接到节点
        console.log('📌 展开面板连接到节点:', sourceId, '->', targetNodeId);

        // 记录连接关系（用于绘制连接线）
        setExpandPanelConnections(prev => {
          // 去重
          const exists = prev.find(conn =>
            conn.expandPanelId === sourceId && conn.targetNodeId === targetNodeId
          );
          if (exists) return prev;

          return [...prev, {
            expandPanelId: sourceId,
            targetNodeId: targetNodeId
          }];
        });

        // 获取展开面板数据
        const expandPanel = expandPanels.get(sourceId);
        const targetNode = nodes.find(n => n.id === targetNodeId);

        if (expandPanel && targetNode) {
          // ✅ 直接传递整张宫格图，不裁切
          const fullGridImage = expandPanel.imageUrl;

          console.log(`✅ 从展开面板传递完整宫格图到节点，图片大小: ${fullGridImage.length} 字符`);

          // 根据目标节点类型处理
          if (targetNode.type === NodeType.VIDEO) {
            // 连接到视频节点：创建或更新素材弹窗
            setMaterialPanels(prev => {
              const newMap = new Map(prev);
              const existing = newMap.get(targetNodeId);

              if (existing) {
                // 追加图片
                const existingUrls = existing.materials.map(m => m.url);
                if (!existingUrls.includes(fullGridImage)) {
                  const nextOrder = existing.materials.length;

                  const newMaterial: MaterialItem = {
                    id: `material-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                    url: fullGridImage,
                    selected: false,
                    order: nextOrder
                  };

                  console.log(`➕ 向视频节点素材弹窗追加宫格图`);

                  newMap.set(targetNodeId, {
                    ...existing,
                    materials: [...existing.materials, newMaterial]
                  });
                }
              } else {
                // 创建新素材弹窗
                const panelId = `panel-${targetNodeId}-${Date.now()}`;
                const material: MaterialItem = {
                  id: `material-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
                  url: fullGridImage,
                  selected: false,
                  order: 0
                };

                console.log(`✨ 为视频节点创建素材弹窗，包含宫格图`);

                newMap.set(targetNodeId, {
                  id: panelId,
                  videoNodeId: targetNodeId,
                  position: { x: targetNode.position.x + (targetNode.size?.width ?? 320) + 20, y: targetNode.position.y },
                  userOffset: { x: 0, y: 0 },
                  size: { width: 350, height: 400 },
                  materials: [material]
                });
              }

              return newMap;
            });
          } else if (targetNode.type === NodeType.IMAGE_EDIT) {
            // 连接到编辑节点：直接传递完整宫格图
            updateNodeContent(targetNodeId, {
              image: fullGridImage
            });
            console.log(`✅ 向编辑节点传递完整宫格图`);
          } else {
            // 其他节点：传递完整宫格图
            updateNodeContent(targetNodeId, {
              image: fullGridImage
            });
            console.log(`✅ 向节点传递完整宫格图`);
          }
        }

        // 清空连接状态
        setIsConnecting(false);
        setConnectingFrom(null);
        connectingFromRef.current = null;
      } else {
        // 普通节点之间的连接
        const sourceNode = nodes.find(n => n.id === sourceId);
        const targetNode = nodes.find(n => n.id === targetNodeId);

        // v3.6.0 检测源节点是否为上传下载节点
        if (sourceNode && sourceNode.type === NodeType.UPLOAD) {
          console.log('🔍 检测到上传下载节点，检查图片数据');
          console.log('🔍 sourceNode.content:', sourceNode.content);

          // 上传下载节点：显示图片选择菜单
          // 🔧 修复：同时支持 uploadedUrls（URL）、inputImages（Base64）和 downloadedImages（下载的Base64）
          const sourceImages = sourceNode.content.uploadedUrls || sourceNode.content.downloadedImages || sourceNode.content.inputImages || sourceNode.content.outputImages || sourceNode.content.images || [];

          console.log('🔍 sourceImages:', sourceImages);
          console.log('🔍 sourceImages.length:', sourceImages.length);
          console.log('🔍 图片格式:', sourceImages[0]?.startsWith('data:') ? 'Base64' : sourceImages[0]?.startsWith('http') ? 'URL' : 'unknown');

          if (sourceImages.length > 0) {
            console.log('📸 上传下载节点多输出选择，图片数量:', sourceImages.length);

            // 计算目标节点的输入连接点位置（屏幕坐标）
            const targetPos = {
              x: targetNode!.position.x * scale + pan.x,
              y: targetNode!.position.y * scale + pan.y + 60 // 节点中心偏移
            };

            // 显示图片选择菜单
            setImageSelectionMenu({
              visible: true,
              sourceNodeId: sourceId,
              targetNodeId: targetNodeId,
              images: sourceImages,
              position: targetPos,
              selectedIndices: [] // 初始无选中
            });

            // 不清空连接状态，等待用户选择图片
            return;
          } else {
            console.log('⚠️ 上传下载节点没有图片，无法创建多输出连接');
            // 清空连接状态
            setIsConnecting(false);
            setConnectingFrom(null);
            connectingFromRef.current = null;
            return;
          }
        }

        // 普通节点：直接创建连接
        const existingConnection = connections.find(
          c => c.sourceId === sourceId && c.targetId === targetNodeId
        );
        if (!existingConnection) {
          console.log('✅ 创建连接:', sourceId, '->', targetNodeId);
          handleConnect(sourceId, targetNodeId);
        } else {
          console.log('⚠️ 连接已存在');
        }
        // 成功创建连接后清空状态
        setIsConnecting(false);
        setConnectingFrom(null);
        connectingFromRef.current = null;
      }
    } else if (!targetNodeId) {
      // 只有在没有目标节点时（取消连线）才清空状态
      console.log('❌ 取消连线');
      setIsConnecting(false);
      setConnectingFrom(null);
      connectingFromRef.current = null;
    } else {
      console.log('❌ 连接条件不满足:', {
        hasConnectingFrom: !!currentConnectingFrom,
        targetNodeId,
        sameNode: targetNodeId === currentConnectingFrom?.nodeId
      });
    }
  };

  const onWheel = (e: React.WheelEvent) => {
    if (e.shiftKey) {
      // Shift + 滚轮：缩放画布
      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      setScale(Math.min(Math.max(scale * delta, 0.2), 3));
    } else {
      // 纯滚轮：上下移动画布
      setPan(prev => ({ x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    // 检查是否点击在画布空白处(不是节点、不是按钮、不是缩略图容器、不是输入框、不是下拉框)
    const isCanvas = !target.closest('[data-node-id]') &&
                     !target.closest('button') &&
                     !target.closest('[data-preview-container]') &&
                     !target.closest('input') &&
                     !target.closest('select') &&
                     !target.closest('textarea');

    // 中键拖拽:移动画布
    if (e.button === 1) {
      setIsMiddleDragging(true);
      e.preventDefault();
    }
    // 空格 + 左键:移动画布
    else if (isSpacePressed && e.button === 0) {
      setIsPanning(true);
      e.preventDefault();
    }
    // 纯左键点击画布空白处:开始框选
    else if (e.button === 0 && isCanvas) {
      setIsSelecting(true);
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        setSelectionStart({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        });
        setSelectionEnd({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        });
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    // 空格+左键拖拽或中键拖拽:移动画布
    if (isPanning || isMiddleDragging) {
      setPan(prev => ({ x: prev.x + e.movementX, y: prev.y + e.movementY }));
    }
    // 连线拖拽时更新鼠标位置
    if (isConnecting) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        // 🔧 使用封装的坐标转换函数
        const canvasPos = screenToCanvas(e.clientX, e.clientY, rect, pan, scale);
        setConnectionMousePos(canvasPos);
      }
    }
    // 框选时更新选区终点
    if (isSelecting) {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (rect) {
        setSelectionEnd({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top
        });
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    setIsPanning(false);
    setIsMiddleDragging(false); // 重置中键拖拽状态

    // 如果正在连线，检查是否点击了画布空白处（不是节点或连接点）
    if (isConnecting) {
      const target = e.target as HTMLElement;
      const isCanvasOrSvg = target.classList.contains('canvas-grid') ||
                            target.tagName === 'svg' ||
                            target.tagName === 'SVG' ||
                            target.closest('.canvas-grid') !== null;

      console.log('🖱️ Workspace handleMouseUp:', {
        isConnecting,
        isCanvasOrSvg,
        targetTag: target.tagName,
        targetClass: target.className
      });

      // 只有点击画布空白处才取消连线，给连接点事件足够的执行时间
      if (isCanvasOrSvg) {
        console.log('⏱️ 将在50ms后取消连线');
        setTimeout(() => {
          if (isConnecting) {
            console.log('⏰ 50ms后取消连线');
            endConnection();
          }
        }, 50); // 增加延迟到 50ms
      }
    }

    // 框选结束，计算选中的节点
    if (isSelecting) {
      const minX = Math.min(selectionStart.x, selectionEnd.x);
      const maxX = Math.max(selectionStart.x, selectionEnd.x);
      const minY = Math.min(selectionStart.y, selectionEnd.y);
      const maxY = Math.max(selectionStart.y, selectionEnd.y);

      // 转换选区坐标到画布坐标系
      const canvasMinX = (minX - pan.x) / scale;
      const canvasMaxX = (maxX - pan.x) / scale;
      const canvasMinY = (minY - pan.y) / scale;
      const canvasMaxY = (maxY - pan.y) / scale;

      // 查找在选区内的节点
      const selectedIds = nodes
        .filter(node => {
          const nodeRight = node.position.x + 320; // 节点默认宽度
          const nodeBottom = node.position.y + 200; // 节点默认高度

          // 判断节点是否与选区相交
          return !(
            node.position.x > canvasMaxX ||
            nodeRight < canvasMinX ||
            node.position.y > canvasMaxY ||
            nodeBottom < canvasMinY
          );
        })
        .map(node => node.id);

      setSelectedNodeIds(selectedIds);
      setIsSelecting(false);
    }
  };

  // 画布右键菜单
  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const target = e.target as HTMLElement;
    // 只有在画布空白处（不是节点）才显示画布菜单
    if (target.closest('[data-node-id]')) {
      return; // 节点上的右键由 NodeCard 组件处理
    }
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      type: 'canvas'
    });
  };

  // 缩略图：点击/拖拽定位视口
  const handleMinimapPointer = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const MMAP_W = 200, MMAP_H = 150;

    const containerW = canvasRef.current?.offsetWidth ?? window.innerWidth;
    const containerH = canvasRef.current?.offsetHeight ?? window.innerHeight;

    // 重新计算世界包围盒（与 render 时逻辑一致）
    let wLeft = -1000, wTop = -750, wRight = 1000, wBottom = 750;
    if (nodes.length > 0) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      nodes.forEach(n => {
        const nw = (n as any).size?.width ?? 320;
        const nh = (n as any).size?.height ?? 200;
        minX = Math.min(minX, n.position.x);
        minY = Math.min(minY, n.position.y);
        maxX = Math.max(maxX, n.position.x + nw);
        maxY = Math.max(maxY, n.position.y + nh);
      });
      const pad = 200;
      minX -= pad; minY -= pad; maxX += pad; maxY += pad;
      const wW = Math.max(maxX - minX, 400);
      const wH = Math.max(maxY - minY, 300);
      const wCX = (minX + maxX) / 2;
      const wCY = (minY + maxY) / 2;
      wLeft = wCX - wW / 2; wTop = wCY - wH / 2;
      wRight = wCX + wW / 2; wBottom = wCY + wH / 2;
    }

    // 缩略图像素 → 世界坐标
    const targetCX = wLeft + (mx / MMAP_W) * (wRight - wLeft);
    const targetCY = wTop  + (my / MMAP_H) * (wBottom - wTop);

    // 世界坐标 → pan（使视口中心对准目标点）
    const centerX = containerW / 2;
    const centerY = containerH / 2;
    setPan({ x: -(targetCX - centerX) * scale, y: -(targetCY - centerY) * scale });
  }, [nodes, scale, canvasRef]);

  // 节点右键菜单
  const handleNodeContextMenu = (e: React.MouseEvent, nodeId: string) => {
    setContextMenu({
      visible: true,
      x: e.clientX,
      y: e.clientY,
      type: 'node',
      nodeId: nodeId
    });
  };

  // 从右键菜单创建节点
  const handleCreateNodeFromMenu = (type: NodeType) => {
    // 将屏幕坐标转换为画布坐标
    const canvasX = (contextMenu.x - pan.x) / scale;
    const canvasY = (contextMenu.y - pan.y) / scale;
    addNode(type, { x: canvasX, y: canvasY });
    setContextMenu({ ...contextMenu, visible: false });
  };

  // 关闭右键菜单
  useEffect(() => {
    const handleClickOutside = () => {
      if (contextMenu.visible) {
        setContextMenu({ ...contextMenu, visible: false });
      }
    };
    if (contextMenu.visible) {
      document.addEventListener('click', handleClickOutside);
    }
    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [contextMenu]);

  const exportWorkflow = async () => {
    try {
      const storyboardChatData = {
        scriptText: localStorage.getItem('storyboard_scriptText'),
        visualStyle: localStorage.getItem('storyboard_visualStyle'),
        targetMedium: localStorage.getItem('storyboard_targetMedium'),
        aspectRatio: localStorage.getItem('storyboard_aspectRatio'),
        beatBreakdown: localStorage.getItem('storyboard_beatBreakdown'),
        beatBoardPrompt: localStorage.getItem('storyboard_beatBoardPrompt'),
        sequenceBoardPrompt: localStorage.getItem('storyboard_sequenceBoardPrompt'),
        motionPromptResult: localStorage.getItem('storyboard_motionPromptResult'),
      };

      await exportWorkflowZip({
        nodes,
        connections,
        materialPanels,
        expandPanels,
        expandPanelConnections,
        storyboardChatData,
        onProgress: (progress) => {
          if (progress.stage === 'done') {
            setExportProgress(null);
            const { stats } = {} as any;
            const failMsg = '' // handled by service
            alert(`✅ 工作流导出成功！（ZIP 格式）\n\n请在下载的文件中查找。\nZIP 包包含 workflow.json + 所有图片/视频。`);
          } else {
            setExportProgress({
              message: progress.message,
              current: progress.current,
              total: progress.total
            });
          }
        }
      });
    } catch (err) {
      setExportProgress(null);
      console.error('❌ 导出工作流失败:', err);
      alert('❌ 导出失败，请重试\n\n错误信息: ' + (err instanceof Error ? err.message : '未知错误'));
    }
  };

  // ── 导入（ZIP 格式，兼容旧 JSON 格式）──────────────────────────────────────

  const importWorkflow = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,.json';
    input.onchange = async (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      // 判断文件格式
      const isZip = file.name.endsWith('.zip');
      const isJson = file.name.endsWith('.json');

      // ── 旧 JSON 格式：兼容导入 ──
      if (isJson && !isZip) {
        const confirmOld = window.confirm(
          '检测到旧格式（.json）工程文件。\n\n建议使用新版 .zip 格式导出/导入以获得最佳体验。\n\n是否仍要导入此文件？'
        );
        if (!confirmOld) return;

        // 走旧逻辑：解析 JSON → Base64 上传
        try {
          const reader = new FileReader();
          reader.onload = async (event) => {
            try {
              const data = JSON.parse(event.target?.result as string);
              if (!data.nodes || !data.connections) {
                alert('文件格式错误：缺少 nodes 或 connections 字段');
                return;
              }

              // 统计 Base64 图片
              let base64Count = 0;
              const countB64 = (obj: any): number => {
                if (!obj || typeof obj !== 'object') return 0;
                if (typeof obj === 'string') return obj.startsWith('data:image') ? 1 : 0;
                let c = 0;
                if (Array.isArray(obj)) obj.forEach(item => { c += countB64(item); });
                else Object.values(obj).forEach(val => { c += countB64(val); });
                return c;
              };
              data.nodes.forEach((n: any) => { if (n.content) base64Count += countB64(n.content); });

              // 直接设置画布（旧格式的图片已在 JSON 中为 Base64 或 URL）
              setNodes(data.nodes);
              setConnections(data.connections);

              if (data.materialPanels && Array.isArray(data.materialPanels)) {
                setMaterialPanels(new Map(data.materialPanels.map((item: { key: string; value: any }) => [item.key, item.value])));
              }
              if (data.expandPanels && Array.isArray(data.expandPanels)) {
                setExpandPanels(new Map(data.expandPanels.map((item: { key: string; value: any }) => [item.key, item.value])));
              }
              if (data.expandPanelConnections && Array.isArray(data.expandPanelConnections)) {
                setExpandPanelConnections(data.expandPanelConnections);
              }
              if (data.storyboardChatData) {
                const chatData = data.storyboardChatData;
                ['scriptText', 'visualStyle', 'targetMedium', 'aspectRatio', 'beatBreakdown', 'beatBoardPrompt', 'sequenceBoardPrompt', 'motionPromptResult'].forEach(key => {
                  if (chatData[key]) localStorage.setItem(`storyboard_${key}`, chatData[key]);
                });
              }

              alert(`✅ 工作流导入成功！（旧格式 .json）\n\n- 节点: ${data.nodes.length}个\n- 连接: ${data.connections.length}条\n- Base64图片: ${base64Count}张\n\n⚠️ 建议下次使用新版 .zip 格式导出。`);
            } catch (err) {
              alert('文件解析失败：不是有效的 JSON 文件');
              console.error(err);
            }
          };
          reader.readAsText(file);
        } catch (err) {
          alert('导入失败：' + (err instanceof Error ? err.message : '未知错误'));
        }
        return;
      }

      // ── 新 ZIP 格式 ──
      if (!isZip) {
        alert('请选择 .zip 或 .json 格式的工程文件');
        return;
      }

      try {
        const result = await importWorkflowZip(file, (progress) => {
          setImportProgress({
            message: progress.message,
            current: progress.current,
            total: progress.total
          });
        });

        // 设置画布数据
        setNodes(result.nodes);
        setConnections(result.connections);

        if (result.materialPanels && Array.isArray(result.materialPanels)) {
          setMaterialPanels(new Map(result.materialPanels.map((item: { key: string; value: any }) => [item.key, item.value])));
        }
        if (result.expandPanels && Array.isArray(result.expandPanels)) {
          setExpandPanels(new Map(result.expandPanels.map((item: { key: string; value: any }) => [item.key, item.value])));
        }
        if (result.expandPanelConnections && Array.isArray(result.expandPanelConnections)) {
          setExpandPanelConnections(result.expandPanelConnections);
        }
        if (result.storyboardChatData) {
          const chatData = result.storyboardChatData;
          ['scriptText', 'visualStyle', 'targetMedium', 'aspectRatio', 'beatBreakdown', 'beatBoardPrompt', 'sequenceBoardPrompt', 'motionPromptResult'].forEach(key => {
            if (chatData[key]) localStorage.setItem(`storyboard_${key}`, chatData[key]);
          });
        }

        setImportProgress(null);
        await new Promise(resolve => setTimeout(resolve, 300));

        const { stats } = result;
        const failInfo = stats.imageFailed + stats.videoFailed > 0
          ? `\n\n⚠️ ${stats.imageFailed} 张图片上传失败，${stats.videoFailed} 个视频上传失败\n请在对应节点中重新上传这些资源。`
          : '';

        alert(`✅ 工作流导入成功！（ZIP 格式）\n\n- 节点: ${result.nodes.length}个\n- 连接: ${result.connections.length}条\n- 图片: ${stats.imageUploaded} 张\n- 视频: ${stats.videoUploaded} 个${failInfo}`);
      } catch (err) {
        setImportProgress(null);
        alert('导入失败：' + (err instanceof Error ? err.message : '未知错误'));
        console.error('❌ ZIP 导入失败:', err);
      }
    };
    input.click();
  };

  const clearCanvas = () => {
    if (window.confirm("确定要清空画布吗？此操作不可撤销。")) {
      setNodes([]);
      setConnections([]);
    }
  };

  // ── 缩略图推导变量（纯计算，每次 render 更新）─────────────────────────
  const MMAP_W = 200, MMAP_H = 150;
  const mmapContainerW = canvasRef.current?.offsetWidth  ?? window.innerWidth;
  const mmapContainerH = canvasRef.current?.offsetHeight ?? window.innerHeight;
  const mmapCenterX = mmapContainerW / 2;
  const mmapCenterY = mmapContainerH / 2;

  // 所有节点的世界坐标包围盒（无节点时用默认范围）
  let mmapWLeft = -1000, mmapWTop = -750, mmapWRight = 1000, mmapWBottom = 750;
  if (nodes.length > 0) {
    let _minX = Infinity, _minY = Infinity, _maxX = -Infinity, _maxY = -Infinity;
    nodes.forEach(n => {
      const nw = (n as any).size?.width  ?? 320;
      const nh = (n as any).size?.height ?? 200;
      _minX = Math.min(_minX, n.position.x);
      _minY = Math.min(_minY, n.position.y);
      _maxX = Math.max(_maxX, n.position.x + nw);
      _maxY = Math.max(_maxY, n.position.y + nh);
    });
    const _pad = 200;
    _minX -= _pad; _minY -= _pad; _maxX += _pad; _maxY += _pad;
    const _wW = Math.max(_maxX - _minX, 400);
    const _wH = Math.max(_maxY - _minY, 300);
    const _wCX = (_minX + _maxX) / 2;
    const _wCY = (_minY + _maxY) / 2;
    mmapWLeft  = _wCX - _wW / 2; mmapWTop    = _wCY - _wH / 2;
    mmapWRight = _wCX + _wW / 2; mmapWBottom = _wCY + _wH / 2;
  }
  const mmapWorldW = mmapWRight - mmapWLeft;
  const mmapWorldH = mmapWBottom - mmapWTop;

  // 世界坐标 → 缩略图像素坐标
  const toMmapX = (cx: number) => ((cx - mmapWLeft) / mmapWorldW) * MMAP_W;
  const toMmapY = (cy: number) => ((cy - mmapWTop)  / mmapWorldH) * MMAP_H;

  // 当前视口四边（世界坐标）
  const mmapVpLeft   = (0              - mmapCenterX - pan.x) / scale + mmapCenterX;
  const mmapVpRight  = (mmapContainerW - mmapCenterX - pan.x) / scale + mmapCenterX;
  const mmapVpTop    = (0              - mmapCenterY - pan.y) / scale + mmapCenterY;
  const mmapVpBottom = (mmapContainerH - mmapCenterY - pan.y) / scale + mmapCenterY;

  // 视口框在缩略图中的像素位置（clamp 到缩略图边界）
  const mmapVpX = Math.max(0, Math.min(toMmapX(mmapVpLeft),  MMAP_W - 4));
  const mmapVpY = Math.max(0, Math.min(toMmapY(mmapVpTop),   MMAP_H - 4));
  const mmapVpW = Math.max(4, Math.min(toMmapX(mmapVpRight)  - mmapVpX, MMAP_W - mmapVpX));
  const mmapVpH = Math.max(4, Math.min(toMmapY(mmapVpBottom) - mmapVpY, MMAP_H - mmapVpY));
  // ────────────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a]">
      {/* 导入工作流进度覆盖层 */}
      {importProgress && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-[#1a1a1a] border border-gray-700 rounded-2xl p-8 w-96 shadow-2xl">
            <div className="text-white text-sm font-medium mb-4 leading-relaxed">{importProgress.message}</div>
            {importProgress.total > 0 && (
              <>
                <div className="w-full bg-gray-800 rounded-full h-2 mb-2 overflow-hidden">
                  <div
                    className="bg-blue-500 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${Math.round((importProgress.current / importProgress.total) * 100)}%` }}
                  />
                </div>
                <div className="text-gray-400 text-xs text-right">
                  {importProgress.current}/{importProgress.total}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* 导出工作流进度覆盖层 */}
      {exportProgress && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm">
          <div className="bg-[#1a1a1a] border border-gray-700 rounded-2xl p-8 w-96 shadow-2xl">
            <div className="text-white text-sm font-medium mb-4 leading-relaxed">{exportProgress.message}</div>
            {exportProgress.total > 0 && (
              <>
                <div className="w-full bg-gray-800 rounded-full h-2 mb-2 overflow-hidden">
                  <div
                    className="bg-green-500 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${Math.round((exportProgress.current / exportProgress.total) * 100)}%` }}
                  />
                </div>
                <div className="text-gray-400 text-xs text-right">
                  {exportProgress.current}/{exportProgress.total}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Node Library / Toolbar */}
      <div className="h-24 bg-[#141414] border-b border-gray-800 flex items-center gap-3 px-6 overflow-x-auto shadow-2xl z-20">
        <div className="flex items-center gap-3 border-r border-gray-800 pr-6 mr-3">
          <button
            onClick={exportWorkflow}
            className="flex flex-col items-center justify-center w-14 h-14 bg-gray-900 border border-gray-800 rounded-xl hover:bg-gray-800 hover:border-gray-600 transition-all text-gray-400 hover:text-white"
            title="导出工作流"
          >
            <Download size={18} />
            <span className="text-[9px] font-black uppercase mt-1">导出</span>
          </button>
          <button
            onClick={importWorkflow}
            className="flex flex-col items-center justify-center w-14 h-14 bg-gray-900 border border-gray-800 rounded-xl hover:bg-gray-800 hover:border-gray-600 transition-all text-gray-400 hover:text-white"
            title="导入工作流"
          >
            <FolderOpen size={18} />
            <span className="text-[9px] font-black uppercase mt-1">导入</span>
          </button>
          <button
            onClick={clearCanvas}
            className="flex flex-col items-center justify-center w-14 h-14 bg-gray-900 border border-gray-800 rounded-xl hover:bg-red-900/30 hover:border-red-500/50 transition-all text-gray-400 hover:text-red-400"
            title="清空画布"
          >
            <Trash2 size={18} />
            <span className="text-[9px] font-black uppercase mt-1">清空</span>
          </button>
          <button
            onClick={() => setShowTemplateManager(true)}
            className="flex flex-col items-center justify-center w-14 h-14 bg-gray-900 border border-gray-800 rounded-xl hover:bg-gray-800 hover:border-gray-600 transition-all text-gray-400 hover:text-white"
            title="模板管理"
          >
            <BookmarkPlus size={18} />
            <span className="text-[9px] font-black uppercase mt-1">模板</span>
          </button>
        </div>

        <div className="flex items-center gap-3">
          {NODE_TYPES.map((node) => (
            <button
              key={node.type}
              onClick={() => addNode(node.type)}
              className="flex flex-row items-center justify-center gap-2 px-4 h-16 bg-gray-900/40 border border-gray-800/60 rounded-2xl hover:bg-gray-800 hover:border-gray-500 hover:shadow-lg transition-all group"
            >
              <div className={`text-gray-500 group-hover:scale-110 transition-transform`}>
                {node.icon}
              </div>
              <span className="text-[10px] font-black text-gray-500 group-hover:text-gray-200 uppercase tracking-widest whitespace-nowrap">
                {node.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className={`flex-1 relative overflow-hidden canvas-grid select-none ${
          isPanning || isMiddleDragging
            ? 'cursor-grabbing'
            : (isSpacePressed || isMiddleDragging)
              ? 'cursor-grab'
              : 'cursor-default'
        }`}
        onWheel={onWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onContextMenu={handleCanvasContextMenu}
      >
        <div 
          className="absolute inset-0 origin-center"
          style={{ 
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` 
          }}
        >
          {/* SVG for connections - 使用 svgRenderKey 强制连接线立即重绘 */}
          <svg
            key={`svg-redraw-${svgRenderKey}`}
            className="absolute inset-0 w-[30000px] h-[30000px] -translate-x-1/2 -translate-y-1/2"
          >
            <defs>
              <linearGradient id="grad-line" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.4" />
                <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.4" />
              </linearGradient>
            </defs>
            {connections.map(conn => {
              const source = nodes.find(n => n.id === conn.sourceId);
              const target = nodes.find(n => n.id === conn.targetId);
              if (!source || !target) return null;

              // 使用真实的节点尺寸而不是硬编码值
              const sourceWidth = source.size?.width || 320;
              const sourceHeight = source.size?.height || 200;
              const targetHeight = target.size?.height || 200;

              const x1 = source.position.x + sourceWidth + 15000;
              const y1 = source.position.y + (sourceHeight / 2) + 15000;
              const x2 = target.position.x + 15000;
              const y2 = target.position.y + (targetHeight / 2) + 15000;

              const dx = Math.abs(x2 - x1) / 1.5;

              // v3.6.0 计算连接线中点位置（用于显示标签）
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;

              return (
                <g key={conn.id}>
                  {/* 可点击区域(更宽,方便右键) */}
                  <path
                    d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                    stroke="transparent"
                    strokeWidth="20"
                    fill="none"
                    style={{ cursor: 'context-menu', pointerEvents: 'stroke' }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeConnection(conn.id);
                    }}
                  />
                  {/* 实际显示的线(实线+淡入动画) */}
                  <path
                    d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                    stroke="url(#grad-line)"
                    strokeWidth="3"
                    fill="none"
                    style={{ pointerEvents: 'none' }}
                    className="animate-in fade-in duration-300"
                  />

                  {/* v3.6.0 连接线标签（显示图片编号） */}
                  {conn.imageIndex !== undefined && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      {/* 背景矩形 */}
                      <rect
                        x="-20"
                        y="-10"
                        width="40"
                        height="20"
                        rx="10"
                        fill="rgba(31, 41, 55, 0.9)"
                        stroke="rgba(59, 130, 246, 1)"
                        strokeWidth="1"
                      />
                      {/* 编号文本 */}
                      <text
                        x="0"
                        y="5"
                        textAnchor="middle"
                        fontSize="12"
                        fontWeight="bold"
                        fill="rgb(96, 165, 250)"
                        style={{ userSelect: 'none', pointerEvents: 'none' }}
                      >
                        #{conn.imageIndex + 1}
                      </text>
                    </g>
                  )}

                  {/* v3.6.0 旧版连接警告（上传下载节点但无imageIndex） */}
                  {conn.imageIndex === undefined && source.type === NodeType.UPLOAD && (
                    <g transform={`translate(${midX}, ${midY})`}>
                      {/* 警告背景 */}
                      <rect
                        x="-35"
                        y="-10"
                        width="70"
                        height="20"
                        rx="10"
                        fill="rgba(239, 68, 68, 0.9)"
                        stroke="rgba(239, 68, 68, 1)"
                        strokeWidth="1"
                      />
                      {/* 警告文本 */}
                      <text
                        x="0"
                        y="5"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="bold"
                        fill="white"
                        style={{ userSelect: 'none', pointerEvents: 'none' }}
                      >
                        需重选
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* 临时连线 */}
            {isConnecting && connectingFrom && (
              <path
                d={`M ${connectingFrom.position.x + 15000} ${connectingFrom.position.y + 15000} L ${connectionMousePos.x + 15000} ${connectionMousePos.y + 15000}`}
                stroke="#22d3ee"
                strokeWidth="3"
                fill="none"
                strokeDasharray="5,5"
                className="pointer-events-none"
              />
            )}

            {/* 素材弹窗与视频节点的连线 */}
            {Array.from(materialPanels.values()).map(panel => {
              const videoNode = nodes.find(n => n.id === panel.videoNodeId);
              if (!videoNode) return null;

              const videoWidth = videoNode.size?.width || 320;
              const videoHeight = videoNode.size?.height || 200;

              // 使用与渲染时相同的动态计算逻辑，保证连接线终点与面板位置一致
              const userOffset = panel.userOffset ?? { x: 0, y: 0 };
              const panelPosX = videoNode.position.x + videoWidth + 20 + userOffset.x;
              const panelPosY = videoNode.position.y + userOffset.y;

              const x1 = videoNode.position.x + videoWidth + 15000;
              const y1 = videoNode.position.y + (videoHeight / 2) + 15000;
              const x2 = panelPosX + 15000;
              const y2 = panelPosY + (panel.size.height / 2) + 15000;

              return (
                <line
                  key={`panel-line-${panel.id}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#10b981"
                  strokeWidth="2"
                  strokeDasharray="4,4"
                  fill="none"
                  opacity="0.6"
                  className="pointer-events-none"
                />
              );
            })}

            {/* v3.0.5 分镜展开面板的紫色连接线 */}
            {Array.from(expandPanels.values()).map(panel => {
              // 如果面板有父面板ID，连接到父面板的格子
              if (panel.parentPanelId) {
                const parentPanel = expandPanels.get(panel.parentPanelId);
                if (!parentPanel) return null;

                // 计算父面板图片区域的位置和尺寸
                const panelWidth = parentPanel.size.width;
                const panelHeight = parentPanel.size.height;

                // 面板内容区域（扣除标题栏40px + 内边距）
                const contentTop = parentPanel.position.y + 40 + 12; // 标题40px + 上内边距12px
                const contentLeft = parentPanel.position.x + 12; // 左内边距12px
                const contentWidth = panelWidth - 24; // 扣除左右内边距
                const contentHeight = panelHeight - 40 - 24; // 扣除标题和上下内边距

                // 计算父面板的宫格尺寸
                const gridCols = parentPanel.gridCount === 4 ? 2 : 3;
                const gridRows = parentPanel.gridCount === 4 ? 2 : 3;
                const cellWidth = contentWidth / gridCols;
                const cellHeight = contentHeight / gridRows;

                // 计算被点击格子的行列位置（sourceGridIndex是1-based）
                const cellIndex = panel.sourceGridIndex - 1;
                const row = Math.floor(cellIndex / gridCols);
                const col = cellIndex % gridCols;

                // 格子中心点坐标
                const cellCenterX = contentLeft + (col + 0.5) * cellWidth;
                const cellCenterY = contentTop + (row + 0.5) * cellHeight;

                // 当前面板左侧中心点
                const panelX = panel.position.x + 15000;
                const panelY = panel.position.y + (panel.size.height / 2) + 15000;

                // 父面板格子中心点
                const sourceX = cellCenterX + 15000;
                const sourceY = cellCenterY + 15000;

                return (
                  <line
                    key={`expand-line-${panel.id}`}
                    x1={sourceX}
                    y1={sourceY}
                    x2={panelX}
                    y2={panelY}
                    stroke="#a855f7"
                    strokeWidth="2"
                    strokeDasharray="5,5"
                    fill="none"
                    opacity="0.7"
                    className="pointer-events-none"
                  />
                );
              }

              // 否则，连接到源节点的格子
              const sourceNode = nodes.find(n => n.id === panel.sourceNodeId);
              if (!sourceNode || sourceNode.type !== NodeType.STORYBOARD || !sourceNode.content.image) {
                return null;
              }

              // 计算源节点图片区域的位置和尺寸
              const nodeWidth = sourceNode.size?.width || 320;
              const nodeHeight = sourceNode.size?.height || 200;

              // 分镜图片显示区域（假设图片占据节点主体的大部分，扣除标题和内边距）
              const imageTop = sourceNode.position.y + 60; // 标题 + 内边距
              const imageLeft = sourceNode.position.x + 16; // 左内边距
              const imageWidth = nodeWidth - 32; // 扣除左右内边距
              const imageHeight = (imageWidth * 9) / 16; // 16:9 比例

              // 计算 3×3 宫格中特定格子的中心位置
              const gridCols = 3;
              const gridRows = 3;
              const cellWidth = imageWidth / gridCols;
              const cellHeight = imageHeight / gridRows;

              // sourceGridIndex 是 1-9，转换为 0-based row/col
              const cellIndex = panel.sourceGridIndex - 1;
              const row = Math.floor(cellIndex / gridCols);
              const col = cellIndex % gridCols;

              // 格子中心点坐标
              const cellCenterX = imageLeft + (col + 0.5) * cellWidth;
              const cellCenterY = imageTop + (row + 0.5) * cellHeight;

              // 展开面板左侧中心点
              const panelX = panel.position.x + 15000;
              const panelY = panel.position.y + (panel.size.height / 2) + 15000;

              // 源格子中心点（需要加偏移量）
              const sourceX = cellCenterX + 15000;
              const sourceY = cellCenterY + 15000;

              return (
                <line
                  key={`expand-line-${panel.id}`}
                  x1={sourceX}
                  y1={sourceY}
                  x2={panelX}
                  y2={panelY}
                  stroke="#a855f7"
                  strokeWidth="2"
                  strokeDasharray="5,5"
                  fill="none"
                  opacity="0.7"
                  className="pointer-events-none"
                />
              );
            })}

            {/* v3.0.6 展开面板到节点的连接线 - 橙色实线 */}
            {expandPanelConnections.map((conn, index) => {
              const expandPanel = expandPanels.get(conn.expandPanelId);
              const targetNode = nodes.find(n => n.id === conn.targetNodeId);

              if (!expandPanel || !targetNode) return null;

              // ✅ 展开面板和节点都使用画布逻辑坐标，直接计算连接点
              // 展开面板右侧输出点
              const panelX = expandPanel.position.x + expandPanel.size.width + 15000;
              const panelY = expandPanel.position.y + (expandPanel.size.height / 2) + 15000;

              // 目标节点左侧输入点
              const targetHeight = targetNode.size?.height || 200;
              const nodeX = targetNode.position.x + 15000;
              const nodeY = targetNode.position.y + (targetHeight / 2) + 15000;

              return (
                <g key={`expand-to-node-${index}`}>
                  {/* 可点击区域(更宽,方便右键) */}
                  <line
                    x1={panelX}
                    y1={panelY}
                    x2={nodeX}
                    y2={nodeY}
                    stroke="transparent"
                    strokeWidth="20"
                    fill="none"
                    style={{ cursor: 'context-menu', pointerEvents: 'stroke' }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      // 删除这条展开面板连接并清空目标节点的输入内容
                      setExpandPanelConnections(prev =>
                        prev.filter((c, i) => i !== index)
                      );
                      // 清空目标节点的图片内容
                      if (conn.targetNodeId) {
                        updateNodeContent(conn.targetNodeId, { image: '' });
                      }
                    }}
                  />
                  {/* 实际显示的线 */}
                  <line
                    x1={panelX}
                    y1={panelY}
                    x2={nodeX}
                    y2={nodeY}
                    stroke="#fb923c"
                    strokeWidth="2"
                    fill="none"
                    opacity="1.0"
                    className="pointer-events-none"
                  />
                </g>
              );
            })}
          </svg>

          {nodes.map(node => (
            <NodeCard
              key={node.id}
              node={node}
              isSelected={selectedNodeId === node.id || selectedNodeIds.includes(node.id)}
              onSelect={() => setSelectedNodeId(node.id)}
              onUpdatePosition={(x, y) => updateNodePosition(node.id, x, y)}
              onUpdateSize={(width, height) => updateNodeSize(node.id, width, height)}
              onUpdateContent={(content) => updateNodeContent(node.id, content)}
              onRemove={() => removeNode(node.id)}
              onConnect={(targetId) => handleConnect(node.id, targetId)}
              onStartConnection={(pos) => startConnection(node.id, pos)}
              onEndConnection={() => endConnection(node.id)}
              allNodes={nodes}
              connections={connections} // ✨ 传递连接数据
              onConsumePoints={handleConsumePoints}
              onRefundPoints={handleRefundPoints}
              onSettlePoints={handleSettlePoints}
              onBatchAddNodes={handleBatchAddNodes}
              onContextMenu={handleNodeContextMenu}
              onImageClick={setPreviewImage}
              onSaveTemplate={addTemplate}
              templates={templates}
              scale={scale}
              materialPanels={materialPanels}
              onCreateExpandPanel={handleCreateExpandPanel}
              onUpdateExpandPanelImage={handleUpdateExpandPanelImage}
              user={user}
            />
          ))}

          {/* 素材弹窗 - 位置由视频节点位置动态推算，不依赖存储的绝对坐标 */}
          {Array.from(materialPanels.values()).map(panel => {
            const videoNode = nodes.find(n => n.id === panel.videoNodeId);
            if (!videoNode) return null;
            const nodeWidth = videoNode.size?.width ?? 320;
            const userOffset = panel.userOffset ?? { x: 0, y: 0 };
            // 始终从视频节点实时位置推算，用户偏移叠加其上
            const computedPosition = {
              x: videoNode.position.x + nodeWidth + 20 + userOffset.x,
              y: videoNode.position.y + userOffset.y
            };
            return (
            <MaterialPanel
              key={panel.id}
              id={panel.id}
              position={computedPosition}
              size={panel.size}
              materials={panel.materials}
              videoNodeId={panel.videoNodeId}
              onUpdateMaterials={(materials) => {
                setMaterialPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.videoNodeId);
                  if (existing) {
                    newMap.set(panel.videoNodeId, { ...existing, materials });
                  }
                  return newMap;
                });
              }}
              onUpdatePosition={(newPos) => {
                // 将新位置换算成相对视频节点的偏移量存储
                const vNode = nodes.find(n => n.id === panel.videoNodeId);
                if (!vNode) return;
                const nw = vNode.size?.width ?? 320;
                const newOffset = {
                  x: newPos.x - (vNode.position.x + nw + 20),
                  y: newPos.y - vNode.position.y
                };
                setMaterialPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.videoNodeId);
                  if (existing) {
                    newMap.set(panel.videoNodeId, { ...existing, userOffset: newOffset, position: newPos });
                  }
                  return newMap;
                });
              }}
              onUpdateSize={(size) => {
                setMaterialPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.videoNodeId);
                  if (existing) {
                    newMap.set(panel.videoNodeId, { ...existing, size });
                  }
                  return newMap;
                });
              }}
              onDelete={() => {
                setMaterialPanels(prev => {
                  const newMap = new Map(prev);
                  newMap.delete(panel.videoNodeId);
                  return newMap;
                });
              }}
              scale={scale}
              offset={pan}
            />
            );
          })}

          {/* v3.0.5 分镜展开面板 */}
          {Array.from(expandPanels.values()).map(panel => (
            <StoryboardExpandPanel
              key={panel.id}
              id={panel.id}
              sourceNodeId={panel.sourceNodeId}
              sourceGridIndex={panel.sourceGridIndex}
              gridCount={panel.gridCount}
              imageUrl={panel.imageUrl}
              prompt={panel.prompt}
              position={panel.position}
              size={panel.size}
              scale={scale}
              offset={pan}
              onUpdatePosition={(position) => {
                setExpandPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.id);
                  if (existing) {
                    newMap.set(panel.id, { ...existing, position });
                  }
                  return newMap;
                });
              }}
              onUpdateSize={(size) => {
                setExpandPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.id);
                  if (existing) {
                    newMap.set(panel.id, { ...existing, size });
                  }
                  return newMap;
                });
              }}
              onDelete={() => {
                setExpandPanels(prev => {
                  const newMap = new Map(prev);
                  newMap.delete(panel.id);
                  return newMap;
                });
              }}
              onImageClick={setPreviewImage}
              onGridCellClick={(cellIndex) => {
                // v3.0.5 递归展开：右键展开面板的格子，继续展开
                handleRecursiveExpandClick(panel.id, cellIndex);
              }}
              onStartConnection={(pos) => startConnection(panel.id, pos)}
              onEndConnection={() => endConnection(panel.id)}
            />
          ))}
        </div>

        {/* 框选矩形 */}
        {isSelecting && (
          <div
            className="absolute border-2 border-blue-500 bg-blue-500/10 pointer-events-none z-[200]"
            style={{
              left: `${Math.min(selectionStart.x, selectionEnd.x)}px`,
              top: `${Math.min(selectionStart.y, selectionEnd.y)}px`,
              width: `${Math.abs(selectionEnd.x - selectionStart.x)}px`,
              height: `${Math.abs(selectionEnd.y - selectionStart.y)}px`
            }}
          />
        )}

        {/* Floating Controls + Minimap（同一容器，缩略图居中在控制栏正上方）*/}
        <div className="absolute bottom-8 right-8 flex flex-col items-center gap-3 z-30">

          {/* Minimap 缩略图导航 */}
          {showMinimap && (
            <div
              className="select-none"
              style={{ width: MMAP_W, height: MMAP_H }}
            >
              <div
                className="relative w-full h-full bg-gray-900/90 border border-white/10 rounded-xl overflow-hidden shadow-2xl cursor-crosshair"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  minimapIsDraggingRef.current = true;
                  handleMinimapPointer(e);
                }}
                onMouseMove={(e) => {
                  e.stopPropagation();
                  if (minimapIsDraggingRef.current) handleMinimapPointer(e);
                }}
                onMouseUp={(e) => {
                  e.stopPropagation();
                  minimapIsDraggingRef.current = false;
                }}
                onMouseLeave={() => { minimapIsDraggingRef.current = false; }}
              >
                {/* 节点色块 */}
                {nodes.map(node => {
                  const nw = (node as any).size?.width  ?? 320;
                  const nh = (node as any).size?.height ?? 200;
                  const mx = toMmapX(node.position.x);
                  const my = toMmapY(node.position.y);
                  const mw = Math.max(toMmapX(node.position.x + nw) - mx, 3);
                  const mh = Math.max(toMmapY(node.position.y + nh) - my, 2);
                  const color = NODE_TYPE_COLORS[node.type] ?? '#3b82f6';
                  return (
                    <div
                      key={node.id}
                      className="absolute rounded-[1px]"
                      style={{ left: mx, top: my, width: mw, height: mh, backgroundColor: color, opacity: 0.85 }}
                    />
                  );
                })}

                {/* 视口指示框 */}
                <div
                  className="absolute border border-white/60 rounded-[2px] pointer-events-none"
                  style={{
                    left: mmapVpX, top: mmapVpY, width: mmapVpW, height: mmapVpH,
                    backgroundColor: 'rgba(255,255,255,0.06)'
                  }}
                />

                {/* 标签 */}
                <div className="absolute top-1 left-2 text-[8px] font-black text-gray-500 uppercase tracking-widest pointer-events-none">
                  Map
                </div>
              </div>
            </div>
          )}

          {/* 控制栏 */}
          <div className="flex items-center gap-3 p-2 bg-[#1a1a1a]/90 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl">
            <div className="flex items-center gap-1 bg-gray-950 px-3 py-2 rounded-xl border border-white/5">
              <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest mr-2">Zoom</span>
              <span className="text-xs text-blue-400 font-black tabular-nums">{Math.round(scale * 100)}%</span>
            </div>
            <div className="flex gap-1">
              <button onClick={() => setScale(s => Math.min(s + 0.1, 3))} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><Maximize2 size={16}/></button>
              <button onClick={() => setScale(s => Math.max(s - 0.1, 0.2))} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><Minimize2 size={16}/></button>
              <button onClick={() => {setScale(1); setPan({x:0, y:0})}} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><MousePointer2 size={16}/></button>
            </div>
            <div className="w-px h-6 bg-white/10" />
            <button
              onClick={() => setShowMinimap(s => !s)}
              className={`p-2 rounded-lg transition-all ${showMinimap ? 'text-blue-400 bg-blue-500/20' : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800'}`}
              title={showMinimap ? '隐藏缩略图' : '显示缩略图'}
            >
              <MapIcon size={16} />
            </button>
          </div>

        </div>

        {/* Context Menu */}
        {contextMenu.visible && (
          <div
            className="fixed bg-[#1a1a1a] border border-gray-700 rounded-lg shadow-2xl py-1 z-[1000] min-w-[180px]"
            style={{
              left: `${contextMenu.x}px`,
              top: `${contextMenu.y}px`
            }}
          >
            {contextMenu.type === 'canvas' ? (
              // 画布右键菜单：创建节点
              <>
                <div className="px-3 py-1.5 text-[10px] text-gray-500 font-black uppercase tracking-wider border-b border-gray-800">
                  创建节点
                </div>
                {NODE_TYPES.map((nodeType) => (
                  <button
                    key={nodeType.type}
                    onClick={() => handleCreateNodeFromMenu(nodeType.type)}
                    className="w-full px-3 py-2 text-left text-sm text-gray-300 hover:bg-gray-800 transition-colors flex items-center gap-2"
                  >
                    <span className="text-gray-500">{nodeType.icon}</span>
                    <span>{nodeType.label}</span>
                  </button>
                ))}
              </>
            ) : (
              // 节点右键菜单：复制、删除、锁定
              <>
                <button
                  onClick={() => {
                    if (contextMenu.nodeId) {
                      copyNode(contextMenu.nodeId);
                    }
                    setContextMenu({ ...contextMenu, visible: false });
                  }}
                  className="w-full px-3 py-2 text-left text-sm text-gray-300 hover:bg-gray-800 transition-colors"
                >
                  复制节点
                </button>
                <button
                  onClick={() => {
                    if (contextMenu.nodeId) {
                      removeNode(contextMenu.nodeId);
                    }
                    setContextMenu({ ...contextMenu, visible: false });
                  }}
                  className="w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-red-900/30 transition-colors"
                >
                  删除节点
                </button>
                <button
                  onClick={() => {
                    if (contextMenu.nodeId) {
                      toggleNodeLock(contextMenu.nodeId);
                    }
                    setContextMenu({ ...contextMenu, visible: false });
                  }}
                  className="w-full px-3 py-2 text-left text-sm text-gray-300 hover:bg-gray-800 transition-colors"
                >
                  {contextMenu.nodeId && nodes.find(n => n.id === contextMenu.nodeId)?.locked ? '解锁位置' : '锁定位置'}
                </button>
              </>
            )}
          </div>
        )}

        {/* Image Preview Overlay */}
        {previewImage && (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center"
            onClick={() => setPreviewImage(null)}
            onContextMenu={(e) => {
              // 阻止冒泡到画布，避免触发画布的右键菜单
              e.stopPropagation();
            }}
          >
            <img
              src={previewImage}
              alt="Preview"
              className="max-w-[90vw] max-h-[90vh] object-contain cursor-pointer"
              onClick={(e) => e.stopPropagation()}
              onContextMenu={(e) => {
                // 允许浏览器默认右键菜单（图片另存为）
                e.stopPropagation(); // 只阻止冒泡，不阻止默认行为
              }}
            />
          </div>
        )}

        {/* v3.6.0 Image Selection Menu - 上传下载节点多输出选择（支持多选，最多9张） */}
        {imageSelectionMenu && imageSelectionMenu.visible && (
          <>
            {/* 遮罩层 - 点击外部取消 */}
            <div
              className="fixed inset-0 bg-transparent z-[9998]"
              onClick={() => {
                setImageSelectionMenu(null);
                setIsConnecting(false);
                setConnectingFrom(null);
                connectingFromRef.current = null;
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            />

            {/* 图片选择菜单 */}
            <div
              className="fixed z-[9999] bg-gray-900 border-2 border-gray-700 rounded-xl shadow-2xl p-3"
              style={{
                left: `${imageSelectionMenu.position.x}px`,
                top: `${imageSelectionMenu.position.y}px`,
                transform: 'translate(-50%, -50%)',
                maxWidth: '400px',
                minWidth: '320px'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* 标题栏 */}
              <div className="flex items-center justify-between mb-1.5 px-1">
                <div className="text-xs font-bold text-gray-300">选择要传递的图片</div>
                <div className="text-[10px] text-gray-500">
                  共 {imageSelectionMenu.images.length} 张
                </div>
              </div>

              {/* 提示信息 */}
              <div className="text-[10px] text-gray-500 mb-2 px-1">
                💡 点击图片切换选中 / 最多选 9 张 / 已选 <span className={`font-bold ${imageSelectionMenu.selectedIndices.length > 0 ? 'text-blue-400' : 'text-gray-500'}`}>{imageSelectionMenu.selectedIndices.length}</span> 张
              </div>

              {/* 缩略图网格 - 4列，最多显示9张 */}
              <div className="grid grid-cols-4 gap-1.5">
                {imageSelectionMenu.images.slice(0, 9).map((imageUrl, index) => {
                  const isSelected = imageSelectionMenu.selectedIndices.includes(index);
                  const selectedOrder = imageSelectionMenu.selectedIndices.indexOf(index) + 1;
                  const isMaxed = imageSelectionMenu.selectedIndices.length >= 9 && !isSelected;
                  return (
                    <div
                      key={index}
                      className={`relative cursor-pointer ${isMaxed ? 'opacity-40 cursor-not-allowed' : ''}`}
                      onClick={() => {
                        if (isMaxed) return;
                        setImageSelectionMenu(prev => {
                          if (!prev) return prev;
                          const newIndices = isSelected
                            ? prev.selectedIndices.filter(i => i !== index)
                            : [...prev.selectedIndices, index];
                          return { ...prev, selectedIndices: newIndices };
                        });
                      }}
                    >
                      {/* 缩略图容器 */}
                      <div
                        className={`relative w-[78px] h-[78px] rounded-lg border-2 overflow-hidden transition-all duration-150 bg-gray-800
                          ${isSelected
                            ? 'border-blue-500 scale-[1.03] shadow-lg shadow-blue-500/30'
                            : 'border-gray-600 hover:border-gray-400'
                          }`}
                      >
                        <img
                          src={imageUrl}
                          alt={`Image ${index + 1}`}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                            const parent = e.currentTarget.parentElement;
                            if (parent) {
                              const errorDiv = document.createElement('div');
                              errorDiv.className = 'absolute inset-0 flex items-center justify-center text-red-400 text-[9px] text-center px-1';
                              errorDiv.textContent = '加载失败';
                              parent.appendChild(errorDiv);
                            }
                          }}
                        />

                        {/* 编号标签 */}
                        <div className="absolute top-0.5 left-0.5 bg-black/70 text-white text-[9px] font-bold px-1 py-0.5 rounded leading-none">
                          #{index + 1}
                        </div>

                        {/* 选中时：蓝色半透明遮罩 + 顺序角标 */}
                        {isSelected && (
                          <div className="absolute inset-0 bg-blue-500/20 flex items-center justify-center">
                            <div className="w-6 h-6 bg-blue-500 rounded-full flex items-center justify-center text-white text-xs font-black shadow-lg">
                              {selectedOrder}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 超出9张时提示 */}
              {imageSelectionMenu.images.length > 9 && (
                <div className="text-[10px] text-gray-500 text-center mt-1.5 px-1">
                  仅显示前 9 张，共 {imageSelectionMenu.images.length} 张
                </div>
              )}

              {/* 底部操作按钮 */}
              <div className="flex gap-2 mt-3">
                <button
                  onClick={() => {
                    const { sourceNodeId, targetNodeId, selectedIndices } = imageSelectionMenu;
                    if (selectedIndices.length === 0) {
                      // 未选择时取消
                      setImageSelectionMenu(null);
                      setIsConnecting(false);
                      setConnectingFrom(null);
                      connectingFromRef.current = null;
                      return;
                    }
                    // 按选中顺序依次创建连接
                    selectedIndices.forEach(idx => {
                      handleConnectWithImageIndex(sourceNodeId, targetNodeId, idx);
                    });
                    setImageSelectionMenu(null);
                    setIsConnecting(false);
                    setConnectingFrom(null);
                    connectingFromRef.current = null;
                  }}
                  disabled={imageSelectionMenu.selectedIndices.length === 0}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg transition-colors
                    ${imageSelectionMenu.selectedIndices.length > 0
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-gray-800 text-gray-600 cursor-not-allowed'
                    }`}
                >
                  {imageSelectionMenu.selectedIndices.length > 0
                    ? `确认传递 ${imageSelectionMenu.selectedIndices.length} 张`
                    : '请选择图片'
                  }
                </button>
                <button
                  onClick={() => {
                    setImageSelectionMenu(null);
                    setIsConnecting(false);
                    setConnectingFrom(null);
                    connectingFromRef.current = null;
                  }}
                  className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-gray-400 text-xs font-bold rounded-lg transition-colors"
                >
                  取消
                </button>
              </div>
            </div>
          </>
        )}

        {/* Template Manager Modal */}
        {showTemplateManager && (
          <div
            className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[9999] flex items-center justify-center"
            onClick={() => setShowTemplateManager(false)}
          >
            <div
              className="bg-[#1a1a1a] border border-gray-700 rounded-2xl shadow-2xl w-[800px] max-h-[80vh] overflow-hidden flex flex-col"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between p-6 border-b border-gray-800">
                <div className="flex items-center gap-3">
                  <BookmarkPlus size={24} className="text-blue-500" />
                  <h2 className="text-xl font-black text-white uppercase tracking-wider">提示词模板库</h2>
                </div>
                <button
                  onClick={() => setShowTemplateManager(false)}
                  className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
                >
                  <Trash2 size={20} />
                </button>
              </div>

              {/* Category Filter */}
              <div className="flex gap-2 p-4 border-b border-gray-800 overflow-x-auto">
                <button
                  onClick={() => setTemplateCategory('ALL')}
                  className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                    templateCategory === 'ALL'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                  }`}
                >
                  全部
                </button>
                {[
                  { type: NodeType.CHARACTER, label: '角色' },
                  { type: NodeType.SCENE, label: '场景' },
                  { type: NodeType.BLEND, label: '溶图' },
                  { type: NodeType.MULTI_ANGLE, label: '多角度调整' },
                  { type: NodeType.STORYBOARD, label: '分镜' },
                  { type: NodeType.VIDEO, label: '视频' }
                ].map((cat) => (
                  <button
                    key={cat.type}
                    onClick={() => setTemplateCategory(cat.type)}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      templateCategory === cat.type
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              {/* Template List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {templates
                  .filter((t) => templateCategory === 'ALL' || t.category === templateCategory)
                  .map((template) => (
                    <div
                      key={template.id}
                      className="bg-gray-900/50 border border-gray-800 rounded-xl p-4 hover:border-gray-700 transition-all"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex-1">
                          <h3 className="text-sm font-bold text-white mb-1">{template.name}</h3>
                          <div className="flex items-center gap-2 text-[10px] text-gray-500">
                            <span className="px-2 py-0.5 bg-gray-800 rounded uppercase font-black">
                              {
                                {
                                  [NodeType.CHARACTER]: '角色',
                                  [NodeType.SCENE]: '场景',
                                  [NodeType.BLEND]: '溶图',
                                  [NodeType.MULTI_ANGLE]: '多角度调整',
                                  [NodeType.STORYBOARD]: '分镜',
                                  [NodeType.VIDEO]: '视频'
                                }[template.category]
                              }
                            </span>
                            <span>{new Date(template.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                        <button
                          onClick={() => deleteTemplate(template.id)}
                          className="p-1.5 hover:bg-red-900/30 rounded-lg text-gray-500 hover:text-red-400 transition-all"
                          title="删除模板"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <p className="text-xs text-gray-400 leading-relaxed line-clamp-2">
                        {template.content}
                      </p>
                    </div>
                  ))}

                {templates.filter((t) => templateCategory === 'ALL' || t.category === templateCategory)
                  .length === 0 && (
                  <div className="flex flex-col items-center justify-center py-12 text-gray-600">
                    <BookmarkPlus size={48} strokeWidth={1} />
                    <p className="mt-4 text-sm">暂无模板</p>
                    <p className="text-xs mt-1">在节点中点击"保存为模板"按钮添加</p>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="p-4 border-t border-gray-800 bg-gray-900/30">
                <p className="text-[10px] text-gray-500 text-center">
                  共 {templates.length} 个模板 · 模板保存在浏览器本地存储
                </p>
              </div>
            </div>
          </div>
        )}

        {/* v3.0.5 递归展开提示词编辑窗口 */}
        {recursiveExpandState && (
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm"
            onClick={() => setRecursiveExpandState(null)}
          >
            <div
              className="w-[700px] bg-[#1a1a1a] border border-purple-500/50 rounded-2xl shadow-2xl p-6 flex flex-col max-h-[80vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 bg-purple-500 rounded-full animate-pulse"></div>
                  <h3 className="text-lg font-black text-white uppercase tracking-wider">
                    递归展开 - 第{recursiveExpandState.cellIndex}格
                  </h3>
                </div>
                <button
                  onClick={() => setRecursiveExpandState(null)}
                  className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"
                >
                  <X size={20} />
                </button>
              </div>

              {/* 宫格数量选择器 */}
              <div className="mb-4 p-4 bg-purple-500/10 border border-purple-500/30 rounded-xl">
                <div className="flex items-center gap-3 mb-3">
                  <span className="text-sm text-purple-400 font-bold">展开配置</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="text-xs text-gray-400 font-bold">宫格数量:</label>
                  <select
                    className="flex-1 bg-gray-900 border border-purple-500/50 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    value={recursiveExpandState.gridCount}
                    onChange={(e) => setRecursiveExpandState({
                      ...recursiveExpandState,
                      gridCount: Number(e.target.value) as 4 | 9
                    })}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <option value={4}>4宫格 (2×2)</option>
                    <option value={9}>9宫格 (3×3)</option>
                  </select>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto mb-4">
                {/* 提示词编辑 */}
                <textarea
                  className="w-full h-[400px] bg-gray-900 border border-purple-500/30 rounded-lg px-4 py-3 text-sm text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-purple-500 resize-none font-mono"
                  placeholder="在此输入或编辑提示词内容..."
                  value={recursiveExpandState.prompt}
                  onChange={(e) => setRecursiveExpandState({
                    ...recursiveExpandState,
                    prompt: e.target.value
                  })}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  autoFocus
                />
                <div className="mt-2 text-xs text-gray-500">
                  字符数: {recursiveExpandState.prompt.length}
                </div>
              </div>

              <div className="flex gap-3">
                <button
                  onClick={handleSaveRecursiveExpand}
                  className="flex-1 bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all shadow-lg"
                >
                  生成展开面板
                </button>
                <button
                  onClick={() => setRecursiveExpandState(null)}
                  className="flex-1 bg-gray-800 hover:bg-gray-700 text-gray-400 text-sm font-bold py-3 rounded-xl uppercase tracking-wider transition-all"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Workspace;
