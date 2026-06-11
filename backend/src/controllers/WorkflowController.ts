/**
 * WorkflowController - 工作流业务逻辑层
 * 用于解决localStorage配额超限问题，实现后端存储
 * 创建日期：2026-01-22
 */

import { Request, Response } from 'express';
import { WorkflowModel, CreateWorkflowParams, UpdateWorkflowParams } from '../models/WorkflowModel';
import { AuthRequest } from '../middlewares/auth';

export class WorkflowController {
  /**
   * 创建工作流
   * POST /api/workflows
   */
  static async create(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { name, description, nodes_data, connections_data, thumbnail } = req.body;

      // 验证必需字段
      if (!name) {
        return res.status(400).json({ error: 'Workflow name is required' });
      }

      if (!nodes_data || !Array.isArray(nodes_data)) {
        return res.status(400).json({ error: 'nodes_data must be an array' });
      }

      if (!connections_data || !Array.isArray(connections_data)) {
        return res.status(400).json({ error: 'connections_data must be an array' });
      }

      // 验证数据大小（可选，防止存储过大数据）
      const dataStr = JSON.stringify({ nodes_data, connections_data });
      const dataSizeMB = Buffer.byteLength(dataStr, 'utf8') / (1024 * 1024);

      if (dataSizeMB > 100) { // 限制单个工作流不超过100MB
        return res.status(413).json({
          error: 'Workflow data too large',
          message: `Workflow size (${dataSizeMB.toFixed(2)}MB) exceeds maximum allowed size (100MB)`
        });
      }

      // 创建工作流
      const params: CreateWorkflowParams = {
        user_id: userId,
        name,
        description,
        nodes_data,
        connections_data,
        thumbnail
      };

      const workflow = await WorkflowModel.create(params);

      return res.status(201).json({
        message: 'Workflow created successfully',
        workflow: {
          id: workflow.id,
          name: workflow.name,
          description: workflow.description,
          thumbnail: workflow.thumbnail,
          node_count: workflow.node_count,
          data_size: workflow.data_size,
          created_at: workflow.created_at,
          updated_at: workflow.updated_at
        }
      });
    } catch (error) {
      console.error('Create workflow error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取用户的工作流列表
   * GET /api/workflows
   */
  static async list(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const limit = parseInt(req.query.limit as string) || 50;
      const offset = parseInt(req.query.offset as string) || 0;
      const keyword = req.query.keyword as string;

      // 如果有搜索关键词，使用搜索功能
      let workflows;
      if (keyword) {
        workflows = await WorkflowModel.search(userId, keyword, limit, offset);
      } else {
        workflows = await WorkflowModel.listByUser(userId, limit, offset);
      }

      // 获取总数
      const total = await WorkflowModel.countByUser(userId);

      return res.json({
        workflows,
        pagination: {
          total,
          limit,
          offset,
          has_more: offset + workflows.length < total
        }
      });
    } catch (error) {
      console.error('List workflows error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取单个工作流详情（包含完整数据）
   * GET /api/workflows/:id
   */
  static async getById(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { id } = req.params;

      if (!id) {
        return res.status(400).json({ error: 'Workflow ID is required' });
      }

      // 查询工作流，同时验证用户权限
      const workflow = await WorkflowModel.findById(id, userId);

      if (!workflow) {
        return res.status(404).json({ error: 'Workflow not found' });
      }

      return res.json({
        workflow
      });
    } catch (error) {
      console.error('Get workflow error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 更新工作流
   * PUT /api/workflows/:id
   */
  static async update(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { id } = req.params;
      const { name, description, nodes_data, connections_data, thumbnail } = req.body;

      if (!id) {
        return res.status(400).json({ error: 'Workflow ID is required' });
      }

      // 验证数据大小（如果更新了nodes_data或connections_data）
      if (nodes_data || connections_data) {
        // 获取当前工作流
        const current = await WorkflowModel.findById(id, userId);
        if (!current) {
          return res.status(404).json({ error: 'Workflow not found' });
        }

        const finalNodesData = nodes_data || current.nodes_data;
        const finalConnectionsData = connections_data || current.connections_data;

        const dataStr = JSON.stringify({ nodes_data: finalNodesData, connections_data: finalConnectionsData });
        const dataSizeMB = Buffer.byteLength(dataStr, 'utf8') / (1024 * 1024);

        if (dataSizeMB > 100) {
          return res.status(413).json({
            error: 'Workflow data too large',
            message: `Workflow size (${dataSizeMB.toFixed(2)}MB) exceeds maximum allowed size (100MB)`
          });
        }
      }

      // 更新工作流
      const params: UpdateWorkflowParams = {
        name,
        description,
        nodes_data,
        connections_data,
        thumbnail
      };

      const workflow = await WorkflowModel.update(id, userId, params);

      if (!workflow) {
        return res.status(404).json({ error: 'Workflow not found' });
      }

      return res.json({
        message: 'Workflow updated successfully',
        workflow: {
          id: workflow.id,
          name: workflow.name,
          description: workflow.description,
          thumbnail: workflow.thumbnail,
          node_count: workflow.node_count,
          data_size: workflow.data_size,
          created_at: workflow.created_at,
          updated_at: workflow.updated_at
        }
      });
    } catch (error) {
      console.error('Update workflow error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 删除工作流
   * DELETE /api/workflows/:id
   */
  static async delete(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const { id } = req.params;

      if (!id) {
        return res.status(400).json({ error: 'Workflow ID is required' });
      }

      const success = await WorkflowModel.delete(id, userId);

      if (!success) {
        return res.status(404).json({ error: 'Workflow not found' });
      }

      return res.json({
        message: 'Workflow deleted successfully'
      });
    } catch (error) {
      console.error('Delete workflow error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取用户的工作流统计信息
   * GET /api/workflows/stats
   */
  static async getStats(req: AuthRequest, res: Response) {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const count = await WorkflowModel.countByUser(userId);
      const totalSize = await WorkflowModel.sumSizeByUser(userId);

      return res.json({
        stats: {
          workflow_count: count,
          total_size_bytes: totalSize,
          total_size_mb: (totalSize / (1024 * 1024)).toFixed(2)
        }
      });
    } catch (error) {
      console.error('Get workflow stats error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
