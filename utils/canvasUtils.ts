import { NodeData, Connection } from '../types';

/**
 * 坐标转换：屏幕坐标转换为画布坐标
 * 考虑画布平移(pan)、缩放(scale)、中心点缩放(origin-center)
 */
export const screenToCanvas = (
  clientX: number,
  clientY: number,
  rect: DOMRect,
  pan: { x: number; y: number },
  scale: number
): { x: number; y: number } => {
  const centerX = rect.width / 2;
  const centerY = rect.height / 2;

  const mouseX = clientX - rect.left;
  const mouseY = clientY - rect.top;

  return {
    x: (mouseX - centerX - pan.x) / scale + centerX,
    y: (mouseY - centerY - pan.y) / scale + centerY
  };
};

/**
 * 历史记录状态类型
 */
export interface HistoryState {
  nodes: NodeData[];
  connections: Connection[];
}

/**
 * 保存历史记录的函数
 * 替代原来的 useEffect 自动保存，避免 JSON.stringify 性能开销
 */
export const saveToHistory = (
  currentState: HistoryState,
  history: HistoryState[],
  historyIndex: number,
  maxHistory: number = 50
): { newHistory: HistoryState[]; newIndex: number } => {
  // 检查是否与历史记录最后一项相同（避免重复保存）
  if (historyIndex >= 0 && history[historyIndex]) {
    const lastState = history[historyIndex];
    const isSame =
      JSON.stringify(lastState.nodes) === JSON.stringify(currentState.nodes) &&
      JSON.stringify(lastState.connections) === JSON.stringify(currentState.connections);

    if (isSame) {
      return { newHistory: history, newIndex: historyIndex };
    }
  }

  // 深拷贝当前状态
  const stateCopy: HistoryState = {
    nodes: JSON.parse(JSON.stringify(currentState.nodes)),
    connections: JSON.parse(JSON.stringify(currentState.connections))
  };

  // 截断 historyIndex 之后的历史记录
  let newHistory = history.slice(0, historyIndex + 1);
  newHistory.push(stateCopy);

  // 限制历史记录数量
  if (newHistory.length > maxHistory) {
    newHistory = newHistory.slice(1);
    return { newHistory, newIndex: historyIndex };
  }

  return { newHistory, newIndex: historyIndex + 1 };
};

/**
 * 环路检测：检查新连接是否会形成循环
 * 使用深度优先搜索(DFS)检测有向图中的环
 */
export const detectCycle = (
  connections: Connection[],
  newSourceId: string,
  newTargetId: string
): boolean => {
  // 构建邻接表
  const graph = new Map<string, Set<string>>();

  // 添加现有连接
  connections.forEach(conn => {
    if (!graph.has(conn.sourceId)) {
      graph.set(conn.sourceId, new Set());
    }
    graph.get(conn.sourceId)!.add(conn.targetId);
  });

  // 添加新连接
  if (!graph.has(newSourceId)) {
    graph.set(newSourceId, new Set());
  }
  graph.get(newSourceId)!.add(newTargetId);

  // DFS检测环路
  const visited = new Set<string>();
  const recStack = new Set<string>();

  const dfs = (nodeId: string): boolean => {
    visited.add(nodeId);
    recStack.add(nodeId);

    const neighbors = graph.get(nodeId);
    if (neighbors) {
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          if (dfs(neighbor)) return true;
        } else if (recStack.has(neighbor)) {
          return true; // 发现环路
        }
      }
    }

    recStack.delete(nodeId);
    return false;
  };

  // 检查所有节点
  for (const nodeId of graph.keys()) {
    if (!visited.has(nodeId)) {
      if (dfs(nodeId)) return true;
    }
  }

  return false;
};

/**
 * 计算节点到连接点的距离
 * 用于实现吸附效果
 */
export const distanceToConnectionPoint = (
  mouseX: number,
  mouseY: number,
  nodeX: number,
  nodeY: number,
  nodeWidth: number,
  nodeHeight: number
): { distance: number; point: { x: number; y: number } } => {
  // 节点左侧输入点坐标
  const inputPoint = { x: nodeX, y: nodeY + nodeHeight / 2 };

  const dx = mouseX - inputPoint.x;
  const dy = mouseY - inputPoint.y;
  const distance = Math.sqrt(dx * dx + dy * dy);

  return { distance, point: inputPoint };
};
