/**
 * 任务队列管理器
 * v3.2.0：支持按节点分组的批量并发
 *
 * 功能：
 * - 任务队列管理（按节点ID分组）
 * - 并发控制（每个节点最多3个并发）
 * - 任务优先级
 * - 自动调度
 */

export type TaskStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export type TaskPriority = 'high' | 'normal' | 'low';

export interface QueuedTask<T = any> {
  id: string;
  type: 'image' | 'video' | 'text';
  priority: TaskPriority;
  status: TaskStatus;

  // 任务执行函数
  execute: () => Promise<T>;

  // 任务元数据
  metadata?: {
    engine?: string;
    model?: string;
    prompt?: string;
    nodeId?: string;
  };

  // 时间信息
  createdAt: number;
  startedAt?: number;
  completedAt?: number;

  // 结果
  result?: T;
  error?: string;

  // 进度回调
  onProgress?: (progress: number) => void;
  onComplete?: (result: T) => void;
  onError?: (error: Error) => void;
}

export interface QueueStats {
  total: number;
  queued: number;
  running: number;
  completed: number;
  failed: number;
  cancelled: number;
}

// 节点队列统计
export interface NodeQueueStats {
  nodeId: string;
  queued: number;
  running: number;
  completed: number;
  failed: number;
  cancelled: number;
}

// 单个节点的队列
interface NodeQueue {
  queue: QueuedTask[];
  runningTasks: Map<string, QueuedTask>;
  completedTasks: QueuedTask[];
  maxConcurrent: number;
  isProcessing: boolean;
}

export class TaskQueueManager {
  // 按节点ID分组的队列
  private nodeQueues: Map<string, NodeQueue> = new Map();
  // 全局队列（用于没有nodeId的任务）
  private globalQueue: NodeQueue = {
    queue: [],
    runningTasks: new Map(),
    completedTasks: [],
    maxConcurrent: 3,
    isProcessing: false
  };
  // 每个节点的最大并发数
  private nodeMaxConcurrent: number = 3;
  private nodeMaxConcurrentOverrides: Map<string, number> = new Map();


  /**
   * 获取或创建节点队列
   */
  private getOrCreateNodeQueue(nodeId: string): NodeQueue {
    if (!this.nodeQueues.has(nodeId)) {
      const overrideMax = this.nodeMaxConcurrentOverrides.get(nodeId);
      this.nodeQueues.set(nodeId, {
        queue: [],
        runningTasks: new Map(),
        completedTasks: [],
        maxConcurrent: overrideMax ?? this.nodeMaxConcurrent,
        isProcessing: false
      });
    }
    return this.nodeQueues.get(nodeId)!;
  }


  /**
   * 添加任务到队列（按节点分组）
   */
  addTask<T>(task: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>): string {
    const queuedTask: QueuedTask<T> = {
      ...task,
      id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      status: 'queued',
      createdAt: Date.now()
    };

    // 根据 nodeId 分组
    const nodeId = task.metadata?.nodeId;
    const nodeQueue = nodeId ? this.getOrCreateNodeQueue(nodeId) : this.globalQueue;

    nodeQueue.queue.push(queuedTask as QueuedTask);

    console.log(`📋 [TaskQueue] 任务已添加: ${queuedTask.id} (${task.type}, 节点: ${nodeId || 'global'}, 优先级: ${task.priority})`);

    // 触发处理
    this.processNodeQueue(nodeQueue, nodeId || 'global');

    return queuedTask.id;
  }

  /**
   * 批量添加任务
   */
  addTasks<T>(tasks: Omit<QueuedTask<T>, 'id' | 'status' | 'createdAt'>[]): string[] {
    const taskIds: string[] = [];

    tasks.forEach(task => {
      const id = this.addTask(task);
      taskIds.push(id);
    });

    console.log(`📋 [TaskQueue] 批量添加 ${tasks.length} 个任务`);

    return taskIds;
  }

  /**
   * 处理节点队列（核心调度逻辑 - 按节点独立处理）
   */
  private async processNodeQueue(nodeQueue: NodeQueue, nodeId: string): Promise<void> {
    // 防止重复处理
    if (nodeQueue.isProcessing) return;

    nodeQueue.isProcessing = true;

    try {
      while (nodeQueue.queue.length > 0 && nodeQueue.runningTasks.size < nodeQueue.maxConcurrent) {
        // 按优先级排序（high > normal > low）
        nodeQueue.queue.sort((a, b) => {
          const priorityOrder: Record<TaskPriority, number> = {
            high: 3,
            normal: 2,
            low: 1
          };

          const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
          if (priorityDiff !== 0) return priorityDiff;

          // 相同优先级，按创建时间排序（先创建先执行）
          return a.createdAt - b.createdAt;
        });

        // 取出第一个任务
        const task = nodeQueue.queue.shift();
        if (!task) break;

        // 开始执行任务
        this.executeNodeTask(task, nodeQueue, nodeId);
      }
    } finally {
      nodeQueue.isProcessing = false;
    }
  }

  /**
   * 执行单个任务（按节点独立执行）
   */
  private async executeNodeTask(task: QueuedTask, nodeQueue: NodeQueue, nodeId: string): Promise<void> {
    task.status = 'running';
    task.startedAt = Date.now();
    nodeQueue.runningTasks.set(task.id, task);

    console.log(`▶️  [TaskQueue] 开始执行: ${task.id} (节点: ${nodeId}, 当前并发: ${nodeQueue.runningTasks.size}/${nodeQueue.maxConcurrent})`);

    try {
      // 执行任务
      const result = await task.execute();

      // 任务成功
      task.status = 'completed';
      task.completedAt = Date.now();
      task.result = result;

      console.log(`✅ [TaskQueue] 任务完成: ${task.id} (节点: ${nodeId}, 耗时: ${((task.completedAt - task.startedAt!) / 1000).toFixed(1)}s)`);

      // 调用完成回调
      if (task.onComplete) {
        task.onComplete(result);
      }
    } catch (error: any) {
      // 任务失败
      task.status = 'failed';
      task.completedAt = Date.now();
      task.error = error.message || String(error);

      console.error(`❌ [TaskQueue] 任务失败: ${task.id} (节点: ${nodeId}) - ${task.error}`);

      // 调用错误回调
      if (task.onError) {
        task.onError(error);
      }
    } finally {
      // 从运行队列移除
      nodeQueue.runningTasks.delete(task.id);

      // 添加到完成队列
      nodeQueue.completedTasks.push(task);

      // 限制完成队列大小（最多保留100个）
      if (nodeQueue.completedTasks.length > 100) {
        nodeQueue.completedTasks = nodeQueue.completedTasks.slice(-100);
      }

      // 继续处理该节点的队列
      this.processNodeQueue(nodeQueue, nodeId);
    }
  }

  /**
   * 取消任务（在所有节点队列中查找）
   */
  cancelTask(taskId: string): boolean {
    // 在全局队列中查找
    const globalIndex = this.globalQueue.queue.findIndex(t => t.id === taskId);
    if (globalIndex !== -1) {
      const task = this.globalQueue.queue[globalIndex];
      task.status = 'cancelled';
      task.completedAt = Date.now();

      this.globalQueue.queue.splice(globalIndex, 1);
      this.globalQueue.completedTasks.push(task);

      console.log(`🚫 [TaskQueue] 任务已取消: ${taskId} (全局队列)`);
      return true;
    }

    // 在各节点队列中查找
    for (const [nodeId, nodeQueue] of this.nodeQueues.entries()) {
      const queueIndex = nodeQueue.queue.findIndex(t => t.id === taskId);
      if (queueIndex !== -1) {
        const task = nodeQueue.queue[queueIndex];
        task.status = 'cancelled';
        task.completedAt = Date.now();

        nodeQueue.queue.splice(queueIndex, 1);
        nodeQueue.completedTasks.push(task);

        console.log(`🚫 [TaskQueue] 任务已取消: ${taskId} (节点: ${nodeId})`);
        return true;
      }

      // 检查是否正在运行
      if (nodeQueue.runningTasks.has(taskId)) {
        console.warn(`⚠️  [TaskQueue] 任务正在运行，无法取消: ${taskId} (节点: ${nodeId})`);
        return false;
      }
    }

    return false;
  }

  /**
   * 取消某个节点的所有任务（v3.2.0新增）
   */
  cancelNodeTasks(nodeId: string): number {
    const nodeQueue = this.nodeQueues.get(nodeId);
    if (!nodeQueue) {
      console.warn(`⚠️  [TaskQueue] 节点不存在: ${nodeId}`);
      return 0;
    }

    const cancelledCount = nodeQueue.queue.length;

    nodeQueue.queue.forEach(task => {
      task.status = 'cancelled';
      task.completedAt = Date.now();
      nodeQueue.completedTasks.push(task);
    });

    nodeQueue.queue = [];

    console.log(`🗑️  [TaskQueue] 已取消节点 ${nodeId} 的所有任务 (取消了 ${cancelledCount} 个任务)`);
    return cancelledCount;
  }

  /**
   * 清空所有队列（不影响正在运行的任务）
   */
  clearQueue(): void {
    let totalCancelled = 0;

    // 清空全局队列
    this.globalQueue.queue.forEach(task => {
      task.status = 'cancelled';
      task.completedAt = Date.now();
      this.globalQueue.completedTasks.push(task);
    });
    totalCancelled += this.globalQueue.queue.length;
    this.globalQueue.queue = [];

    // 清空所有节点队列
    for (const [nodeId, nodeQueue] of this.nodeQueues.entries()) {
      nodeQueue.queue.forEach(task => {
        task.status = 'cancelled';
        task.completedAt = Date.now();
        nodeQueue.completedTasks.push(task);
      });
      totalCancelled += nodeQueue.queue.length;
      nodeQueue.queue = [];
    }

    console.log(`🗑️  [TaskQueue] 已清空所有队列 (取消了 ${totalCancelled} 个任务)`);
  }

  /**
   * 获取任务状态
   */
  getTaskStatus(taskId: string): TaskStatus | null {
    // 在全局队列中查找
    const queuedTask = this.globalQueue.queue.find(t => t.id === taskId);
    if (queuedTask) return queuedTask.status;

    const runningTask = this.globalQueue.runningTasks.get(taskId);
    if (runningTask) return runningTask.status;

    const completedTask = this.globalQueue.completedTasks.find(t => t.id === taskId);
    if (completedTask) return completedTask.status;

    // 在节点队列中查找
    for (const nodeQueue of this.nodeQueues.values()) {
      const nodeQueuedTask = nodeQueue.queue.find(t => t.id === taskId);
      if (nodeQueuedTask) return nodeQueuedTask.status;

      const nodeRunningTask = nodeQueue.runningTasks.get(taskId);
      if (nodeRunningTask) return nodeRunningTask.status;

      const nodeCompletedTask = nodeQueue.completedTasks.find(t => t.id === taskId);
      if (nodeCompletedTask) return nodeCompletedTask.status;
    }

    return null;
  }

  /**
   * 获取全局队列统计（汇总所有节点）
   */
  getStats(): QueueStats {
    let stats: QueueStats = {
      total: 0,
      queued: 0,
      running: 0,
      completed: 0,
      failed: 0,
      cancelled: 0
    };

    // 汇总全局队列
    stats.queued += this.globalQueue.queue.length;
    stats.running += this.globalQueue.runningTasks.size;
    stats.completed += this.globalQueue.completedTasks.filter(t => t.status === 'completed').length;
    stats.failed += this.globalQueue.completedTasks.filter(t => t.status === 'failed').length;
    stats.cancelled += this.globalQueue.completedTasks.filter(t => t.status === 'cancelled').length;

    // 汇总所有节点队列
    for (const nodeQueue of this.nodeQueues.values()) {
      stats.queued += nodeQueue.queue.length;
      stats.running += nodeQueue.runningTasks.size;
      stats.completed += nodeQueue.completedTasks.filter(t => t.status === 'completed').length;
      stats.failed += nodeQueue.completedTasks.filter(t => t.status === 'failed').length;
      stats.cancelled += nodeQueue.completedTasks.filter(t => t.status === 'cancelled').length;
    }

    stats.total = stats.queued + stats.running + stats.completed + stats.failed + stats.cancelled;

    return stats;
  }

  /**
   * 获取单个节点的队列统计（v3.2.0新增）
   */
  getNodeStats(nodeId: string): NodeQueueStats | null {
    const nodeQueue = this.nodeQueues.get(nodeId);
    if (!nodeQueue) {
      return null;
    }

    return {
      nodeId,
      queued: nodeQueue.queue.length,
      running: nodeQueue.runningTasks.size,
      completed: nodeQueue.completedTasks.filter(t => t.status === 'completed').length,
      failed: nodeQueue.completedTasks.filter(t => t.status === 'failed').length,
      cancelled: nodeQueue.completedTasks.filter(t => t.status === 'cancelled').length
    };
  }

  /**
   * 获取所有任务（汇总所有节点）
   */
  getAllTasks(): {
    queued: QueuedTask[];
    running: QueuedTask[];
    completed: QueuedTask[];
  } {
    let queued: QueuedTask[] = [...this.globalQueue.queue];
    let running: QueuedTask[] = Array.from(this.globalQueue.runningTasks.values());
    let completed: QueuedTask[] = [...this.globalQueue.completedTasks];

    // 汇总所有节点的任务
    for (const nodeQueue of this.nodeQueues.values()) {
      queued.push(...nodeQueue.queue);
      running.push(...Array.from(nodeQueue.runningTasks.values()));
      completed.push(...nodeQueue.completedTasks);
    }

    return { queued, running, completed };
  }

  /**
   * 设置每个节点的最大并发数
   */
  setMaxConcurrent(max: number): void {
    if (max < 1) {
      console.warn(`⚠️  [TaskQueue] 最大并发数必须 >= 1`);
      return;
    }

    this.nodeMaxConcurrent = max;
    this.globalQueue.maxConcurrent = max;

    // 更新所有节点的并发数（不覆盖有自定义并发的节点）
    for (const [nodeId, nodeQueue] of this.nodeQueues.entries()) {
      if (!this.nodeMaxConcurrentOverrides.has(nodeId)) {
        nodeQueue.maxConcurrent = max;
      }
    }

    console.log(`⚙️  [TaskQueue] 每个节点的最大并发数已设置为: ${max}`);

    // 触发所有节点的处理（可能有更多任务可以执行了）
    this.processNodeQueue(this.globalQueue, 'global');
    for (const [nodeId, nodeQueue] of this.nodeQueues.entries()) {
      this.processNodeQueue(nodeQueue, nodeId);
    }
  }


  /**
   * 设置指定节点的最大并发数
   */
  setNodeMaxConcurrent(nodeId: string, max: number): void {
    if (max < 1) {
      console.warn(`⚠️  [TaskQueue] 节点 ${nodeId} 最大并发数必须 >= 1`);
      return;
    }

    this.nodeMaxConcurrentOverrides.set(nodeId, max);

    const nodeQueue = this.nodeQueues.get(nodeId);
    if (nodeQueue) {
      nodeQueue.maxConcurrent = max;
      this.processNodeQueue(nodeQueue, nodeId);
    }

    console.log(`⚙️  [TaskQueue] 节点 ${nodeId} 最大并发数已设置为: ${max}`);
  }

  /**
   * 获取每个节点的最大并发数
   */
  getMaxConcurrent(): number {
    return this.nodeMaxConcurrent;
  }


  /**
   * 打印队列状态（显示所有节点的统计）
   */
  printStatus(): void {
    const stats = this.getStats();

    console.log('\n📊 ========== 任务队列状态 ==========');
    console.log(`总任务数: ${stats.total}`);
    console.log(`队列中: ${stats.queued}`);
    console.log(`运行中: ${stats.running}`);
    console.log(`已完成: ${stats.completed}`);
    console.log(`已失败: ${stats.failed}`);
    console.log(`已取消: ${stats.cancelled}`);
    console.log(`\n节点数: ${this.nodeQueues.size + 1} (含全局队列)`);
    console.log(`每节点最大并发: ${this.nodeMaxConcurrent}`);

    // 显示各节点统计
    console.log('\n--- 各节点统计 ---');
    console.log(`全局队列: 队列${this.globalQueue.queue.length} | 运行${this.globalQueue.runningTasks.size}`);
    for (const [nodeId, nodeQueue] of this.nodeQueues.entries()) {
      console.log(`节点 ${nodeId}: 队列${nodeQueue.queue.length} | 运行${nodeQueue.runningTasks.size}`);
    }
    console.log('=====================================\n');
  }
}

// 创建全局单例
export const taskQueue = new TaskQueueManager();

// 在开发环境下暴露到 window 对象方便调试
if (import.meta.env.DEV) {
  (window as any).taskQueue = taskQueue;
}
