
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { NodeType, NodeData, Connection, StyleType, EngineType, MaterialItem } from '../types';
import NodeCard from './NodeCard';
import { MaterialPanel } from './MaterialPanel';
import {
  FileText,
  User,
  Map as MapIcon,
  Layers,
  Camera,
  Grid,
  Scissors,
  Maximize,
  Upload,
  Film,
  Download,
  Save,
  MousePointer2,
  Hand,
  Maximize2,
  Minimize2,
  Trash2,
  BookmarkPlus,
  FolderOpen
} from 'lucide-react';
import { consumePoints } from '../services/pointsService';

interface WorkspaceProps {
  initialPoints: number;
  onUpdatePoints: (points: number) => void;
}

const Workspace: React.FC<WorkspaceProps> = ({ initialPoints, onUpdatePoints }) => {
  const [nodes, setNodes] = useState<NodeData[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false); // 追踪空格键状态
  const [isMiddleDragging, setIsMiddleDragging] = useState(false); // 追踪中键拖拽状态
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [scale, setScale] = useState(1);
  const canvasRef = useRef<HTMLDivElement>(null);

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
  const [history, setHistory] = useState<Array<{
    nodes: NodeData[];
    connections: Connection[];
  }>>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // 用于跟踪是否是撤销操作导致的状态更新
  const isUndoing = useRef(false);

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

  // 模板管理状态
  interface PromptTemplate {
    id: string;
    name: string;
    category: NodeType;
    content: string;
    createdAt: number;
  }

  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [showTemplateManager, setShowTemplateManager] = useState(false);
  const [templateCategory, setTemplateCategory] = useState<NodeType | 'ALL'>('ALL');

  // 素材弹窗管理（videoNodeId -> MaterialPanel data）
  interface MaterialPanelData {
    id: string;
    videoNodeId: string;
    position: { x: number; y: number };
    size: { width: number; height: number };
    materials: MaterialItem[];
  }

  const [materialPanels, setMaterialPanels] = useState<Map<string, MaterialPanelData>>(new Map());


  // 从 localStorage 加载模板
  useEffect(() => {
    const savedTemplates = localStorage.getItem('promptTemplates');
    if (savedTemplates) {
      setTemplates(JSON.parse(savedTemplates));
    }
  }, []);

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
  const handleConsumePoints = async (amount: number, description?: string): Promise<boolean> => {
    try {
      const result = await consumePoints({ amount, description });
      // 更新前端显示的点数余额
      onUpdatePoints(result.balanceAfter);
      return true;
    } catch (error: any) {
      console.error('Failed to consume points:', error);
      alert(error.message || '点数扣除失败');
      return false;
    }
  };

  // 撤销操作
  const handleUndo = () => {
    if (historyIndex > 0) {
      isUndoing.current = true;
      const prevState = history[historyIndex - 1];
      setNodes(JSON.parse(JSON.stringify(prevState.nodes)));
      setConnections(JSON.parse(JSON.stringify(prevState.connections)));
      setHistoryIndex(prev => prev - 1);
    }
  };

  // 自动保存历史记录（监听 nodes 和 connections 变化）
  useEffect(() => {
    if (isUndoing.current) {
      isUndoing.current = false;
      return;
    }

    // 跳过初始渲染
    if (nodes.length === 0 && connections.length === 0 && history.length === 0) {
      // 保存初始状态
      setHistory([{ nodes: [], connections: [] }]);
      setHistoryIndex(0);
      return;
    }

    // 保存当前状态
    const currentState = {
      nodes: JSON.parse(JSON.stringify(nodes)),
      connections: JSON.parse(JSON.stringify(connections))
    };

    // 检查是否与历史记录最后一项相同
    if (historyIndex >= 0 && history[historyIndex]) {
      const lastState = history[historyIndex];
      if (JSON.stringify(lastState) === JSON.stringify(currentState)) {
        return; // 状态没有变化，不保存
      }
    }

    // 截断 historyIndex 之后的历史记录
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(currentState);

    // 限制历史记录数量为50
    if (newHistory.length > 50) {
      newHistory.shift();
      setHistory(newHistory);
    } else {
      setHistory(newHistory);
      setHistoryIndex(prev => prev + 1);
    }
  }, [nodes, connections]);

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
    { type: NodeType.BLEND, label: '溶图', icon: <Layers size={20} />, color: 'orange' },
    { type: NodeType.DIRECTOR, label: '导演', icon: <Camera size={20} />, color: 'red' },
    { type: NodeType.STORYBOARD, label: '分镜', icon: <Grid size={20} />, color: 'indigo' },
    { type: NodeType.IMAGE_EDIT, label: '编辑', icon: <Scissors size={20} />, color: 'pink' },
    { type: NodeType.SUPER_RES, label: '超分', icon: <Maximize size={20} />, color: 'yellow' },
    { type: NodeType.UPLOAD, label: '上传下载', icon: <Upload size={20} />, color: 'cyan' },
    { type: NodeType.VIDEO, label: '视频', icon: <Film size={20} />, color: 'emerald' },
  ];

  const getInitialContent = (type: NodeType, overrides: any = {}) => {
    const base = { engine: EngineType.KEGE_AI };
    switch (type) {
      case NodeType.SCRIPT: return { ...base, text: '', parsed: false };
      case NodeType.CHARACTER: return { ...base, name: '', appearance: '', clothing: '', personality: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
      case NodeType.SCENE: return { ...base, name: '', type: '', atmosphere: '', elements: '', style: StyleType.REALISTIC, image: null, prompt: '', ...overrides };
      case NodeType.BLEND: return { ...base, characters: [], scene: null, image: null, prompt: '' };
      case NodeType.DIRECTOR: return { ...base, angle: '平视', shot: '中景', light: '自然光', composition: '三分法', image: null };
      case NodeType.STORYBOARD: return { ...base, mode: '9个不同角度', image: null, storyboard: null };
      case NodeType.VIDEO: return { ...base, inputs: [], videos: [] };
      default: return base;
    }
  };

  const addNode = (type: NodeType, pos?: {x: number, y: number}, content?: any) => {
    let defaultPos;

    // 如果没有指定位置，在最右边的节点右侧创建新节点
    if (!pos) {
      if (nodes.length === 0) {
        // 第一个节点放在画布左侧
        defaultPos = {
          x: (100 - pan.x) / scale,
          y: (100 - pan.y) / scale
        };
      } else {
        // 找到最右边的节点
        const rightmostNode = nodes.reduce((max, node) => {
          return node.position.x > max.position.x ? node : max;
        }, nodes[0]);

        // 新节点放在最右边节点的右侧，间距400px
        defaultPos = {
          x: rightmostNode.position.x + 400,
          y: rightmostNode.position.y
        };
      }
    } else {
      defaultPos = pos;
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
    setNodes(prev => prev.map(n => n.id === id ? { ...n, position: { x, y } } : n));
  }, []);

  const updateNodeContent = useCallback((id: string, content: any) => {
    setNodes(prev => prev.map(n => n.id === id ? { ...n, content: { ...n.content, ...content } } : n));
  }, []);

  const updateNodeSize = useCallback((id: string, width: number, height: number) => {
    setNodes(prev => prev.map(n => n.id === id ? { ...n, size: { width, height } } : n));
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
  };

  const handleConnect = (sourceId: string, targetId: string) => {
    // 创建连接
    const newConnection: Connection = {
      id: Date.now().toString(),
      sourceId,
      targetId
    };
    setConnections(prev => [...prev, newConnection]);

    // 更新节点的 inputIds 和 outputIds
    setNodes(prev => prev.map(n => {
      if (n.id === sourceId) {
        // 源节点：更新 outputIds
        return { ...n, outputIds: [...n.outputIds, targetId] };
      } else if (n.id === targetId) {
        // 目标节点：更新 inputIds
        return { ...n, inputIds: [...n.inputIds, sourceId] };
      }
      return n;
    }));

    // 如果目标节点是视频节点，创建或更新素材弹窗
    const targetNode = nodes.find(n => n.id === targetId);
    console.log('🔗 连接完成 - 目标节点:', targetNode?.type, '目标ID:', targetId);

    if (targetNode && targetNode.type === NodeType.VIDEO) {
      const sourceNode = nodes.find(n => n.id === sourceId);
      console.log('📹 视频节点连接 - 源节点:', sourceNode?.type, '源ID:', sourceId);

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
      } else if (sourceNode?.content?.image) {
        // 单张图片节点（角色、场景、溶图、导演、分镜）
        imageUrls = [sourceNode.content.image];
        console.log('🖼️ 来自单图节点，图片URL存在:', !!sourceNode.content.image);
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
              id: `material-${Date.now()}-${idx}`,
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
              id: `material-${Date.now()}-${idx}`,
              url,
              selected: false,
              order: idx
            }));

            console.log('✨ 创建新素材弹窗 - 位置:', videoNodePos, '素材数量:', materials.length);

            newMap.set(targetId, {
              id: panelId,
              videoNodeId: targetId,
              position: { x: videoNodePos.x + 400, y: videoNodePos.y },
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
    }
  };

  // 开始连线
  const startConnection = (nodeId: string, position: { x: number; y: number }) => {
    setIsConnecting(true);
    setConnectingFrom({ nodeId, position });
    setConnectionMousePos(position);
  };

  // 结束连线
  const endConnection = (targetNodeId?: string) => {
    if (isConnecting && connectingFrom && targetNodeId && targetNodeId !== connectingFrom.nodeId) {
      // 检查是否已存在连接
      const existingConnection = connections.find(
        c => c.sourceId === connectingFrom.nodeId && c.targetId === targetNodeId
      );
      if (!existingConnection) {
        handleConnect(connectingFrom.nodeId, targetNodeId);
      }
    }
    setIsConnecting(false);
    setConnectingFrom(null);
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
    // 检查是否点击在画布空白处(不是节点、不是按钮、不是缩略图容器)
    const isCanvas = !target.closest('[data-node-id]') && !target.closest('button') && !target.closest('[data-preview-container]');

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
        // 考虑 origin-center 的影响：缩放围绕中心点进行
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;

        // 鼠标相对于容器的位置
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        // 转换为画布坐标（考虑中心缩放）
        setConnectionMousePos({
          x: (mouseX - centerX - pan.x) / scale + centerX,
          y: (mouseY - centerY - pan.y) / scale + centerY
        });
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

  const handleMouseUp = () => {
    setIsPanning(false);
    setIsMiddleDragging(false); // 重置中键拖拽状态

    // 如果正在连线但没有找到目标节点，取消连线
    if (isConnecting) {
      endConnection();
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

  const exportWorkflow = () => {
    const data = JSON.stringify({ nodes, connections }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `star-workflow-${Date.now()}.json`;
    a.click();
  };

  const importWorkflow = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e: Event) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const data = JSON.parse(event.target?.result as string);
          if (data.nodes && data.connections) {
            setNodes(data.nodes);
            setConnections(data.connections);
            alert('工作流导入成功');
          } else {
            alert('文件格式错误：缺少 nodes 或 connections 字段');
          }
        } catch (err) {
          alert('文件解析失败：不是有效的 JSON 文件');
          console.error(err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const clearCanvas = () => {
    if (window.confirm("确定要清空画布吗？此操作不可撤销。")) {
      setNodes([]);
      setConnections([]);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a]">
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
          {/* SVG for connections */}
          <svg className="absolute inset-0 w-[10000px] h-[10000px] -translate-x-1/2 -translate-y-1/2">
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

              const x1 = source.position.x + sourceWidth + 5000;
              const y1 = source.position.y + (sourceHeight / 2) + 5000;
              const x2 = target.position.x + 5000;
              const y2 = target.position.y + (targetHeight / 2) + 5000;

              const dx = Math.abs(x2 - x1) / 1.5;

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
                </g>
              );
            })}

            {/* 临时连线 */}
            {isConnecting && connectingFrom && (
              <path
                d={`M ${connectingFrom.position.x + 5000} ${connectingFrom.position.y + 5000} L ${connectionMousePos.x + 5000} ${connectionMousePos.y + 5000}`}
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

              const x1 = videoNode.position.x + videoWidth + 5000;
              const y1 = videoNode.position.y + (videoHeight / 2) + 5000;
              const x2 = panel.position.x + 5000;
              const y2 = panel.position.y + (panel.size.height / 2) + 5000;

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
              onConsumePoints={handleConsumePoints}
              onBatchAddNodes={handleBatchAddNodes}
              onContextMenu={handleNodeContextMenu}
              onImageClick={setPreviewImage}
              onSaveTemplate={addTemplate}
              templates={templates}
              scale={scale}
              materialPanels={materialPanels}
            />
          ))}

          {/* 素材弹窗 */}
          {Array.from(materialPanels.values()).map(panel => (
            <MaterialPanel
              key={panel.id}
              id={panel.id}
              position={panel.position}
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
              onUpdatePosition={(position) => {
                setMaterialPanels(prev => {
                  const newMap = new Map(prev);
                  const existing = newMap.get(panel.videoNodeId);
                  if (existing) {
                    newMap.set(panel.videoNodeId, { ...existing, position });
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

        {/* Floating Controls */}
        <div className="absolute bottom-8 right-8 flex items-center gap-3 p-2 bg-[#1a1a1a]/90 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl z-30">
          <div className="flex items-center gap-1 bg-gray-950 px-3 py-2 rounded-xl border border-white/5">
            <span className="text-[10px] font-black text-gray-500 uppercase tracking-widest mr-2">Zoom</span>
            <span className="text-xs text-blue-400 font-black tabular-nums">{Math.round(scale * 100)}%</span>
          </div>
          <div className="flex gap-1">
            <button onClick={() => setScale(s => Math.min(s + 0.1, 3))} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><Maximize2 size={16}/></button>
            <button onClick={() => setScale(s => Math.max(s - 0.1, 0.2))} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><Minimize2 size={16}/></button>
            <button onClick={() => {setScale(1); setPan({x:0, y:0})}} className="p-2 hover:bg-gray-800 rounded-lg text-gray-400 hover:text-white transition-all"><MousePointer2 size={16}/></button>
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
          >
            <img
              src={previewImage}
              alt="Preview"
              className="max-w-[90vw] max-h-[90vh] object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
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
                  { type: NodeType.DIRECTOR, label: '导演' },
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
                                  [NodeType.DIRECTOR]: '导演',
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
      </div>
    </div>
  );
};

export default Workspace;
