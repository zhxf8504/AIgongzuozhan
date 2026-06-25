/**
 * Workflow Service - 工作流后端存储服务
 * 用于解决localStorage配额超限问题
 * 创建日期：2026-01-22
 */

import { request } from './backendApi';

export interface WorkflowNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  size: { width: number; height: number };
  content: any;
  inputIds: string[];
  outputIds: string[];
  status: string;
  locked: boolean;
}

export interface WorkflowConnection {
  id: string;
  sourceNodeId: string;
  targetNodeId: string;
  sourcePosition: string;
  targetPosition: string;
}

export interface Workflow {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  nodes_data: WorkflowNode[];
  connections_data: WorkflowConnection[];
  thumbnail?: string;
  node_count: number;
  data_size: number;
  created_at: string;
  updated_at: string;
}

export interface WorkflowListItem {
  id: string;
  user_id: number;
  name: string;
  description?: string;
  thumbnail?: string;
  node_count: number;
  data_size: number;
  created_at: string;
  updated_at: string;
}

export interface CreateWorkflowParams {
  name: string;
  description?: string;
  nodes_data: WorkflowNode[];
  connections_data: WorkflowConnection[];
  thumbnail?: string;
}

export interface UpdateWorkflowParams {
  name?: string;
  description?: string;
  nodes_data?: WorkflowNode[];
  connections_data?: WorkflowConnection[];
  thumbnail?: string;
}

export interface WorkflowStats {
  workflow_count: number;
  total_size_bytes: number;
  total_size_mb: string;
}

/**
 * 创建工作流
 */
export async function createWorkflow(params: CreateWorkflowParams): Promise<{ workflow: WorkflowListItem }> {
  return request('/api/workflows', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

/**
 * 获取工作流列表
 */
export async function listWorkflows(
  limit: number = 50,
  offset: number = 0,
  keyword?: string
): Promise<{
  workflows: WorkflowListItem[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
}> {
  const params = new URLSearchParams({
    limit: limit.toString(),
    offset: offset.toString(),
  });

  if (keyword) {
    params.append('keyword', keyword);
  }

  return request(`/api/workflows?${params.toString()}`);
}

/**
 * 获取单个工作流详情（包含完整数据）
 */
export async function getWorkflow(id: string): Promise<{ workflow: Workflow }> {
  return request(`/api/workflows/${id}`);
}

/**
 * 更新工作流
 */
export async function updateWorkflow(
  id: string,
  params: UpdateWorkflowParams
): Promise<{ workflow: WorkflowListItem }> {
  return request(`/api/workflows/${id}`, {
    method: 'PUT',
    body: JSON.stringify(params),
  });
}

/**
 * 删除工作流
 */
export async function deleteWorkflow(id: string): Promise<{ message: string }> {
  return request(`/api/workflows/${id}`, {
    method: 'DELETE',
  });
}

/**
 * 获取工作流统计信息
 */
export async function getWorkflowStats(): Promise<{ stats: WorkflowStats }> {
  return request('/api/workflows/stats');
}

/**
 * 自动保存工作流（防抖）
 * 用于替代localStorage的自动保存功能
 */
let autoSaveTimer: NodeJS.Timeout | null = null;
let currentWorkflowId: string | null = null;

export function enableAutoSave(
  workflowId: string,
  getDataCallback: () => { nodes: WorkflowNode[]; connections: WorkflowConnection[] },
  debounceMs: number = 2000
) {
  currentWorkflowId = workflowId;

  return () => {
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
    }

    autoSaveTimer = setTimeout(async () => {
      try {
        const { nodes, connections } = getDataCallback();
        await updateWorkflow(workflowId, {
          nodes_data: nodes,
          connections_data: connections,
        });
        console.log('✅ 工作流自动保存成功');
      } catch (error) {
        console.error('❌ 工作流自动保存失败:', error);
      }
    }, debounceMs);
  };
}

/**
 * 禁用自动保存
 */
export function disableAutoSave() {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
  currentWorkflowId = null;
}
