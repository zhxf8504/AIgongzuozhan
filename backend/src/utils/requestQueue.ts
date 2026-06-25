/**
 * 用户请求队列管理器
 * 用于防止同一用户的并发请求导致AI服务商限流
 *
 * 功能：
 * - 为每个用户维护独立的请求队列
 * - 确保同一用户的请求串行执行
 * - 支持不同类型的任务（图片、视频、文字）
 * - 提供队列状态监控
 */

interface QueueTask<T> {
  id: string;
  userId: string;
  type: 'image' | 'video' | 'text';
  execute: () => Promise<T>;
  createdAt: Date;
  resolve: (value: T) => void;
  reject: (error: any) => void;
}

class UserRequestQueue {
  // 每个用户的任务队列
  private queues: Map<string, QueueTask<any>[]> = new Map();

  // 每个用户的处理状态
  private processing: Map<string, boolean> = new Map();

  // 统计信息
  private stats = {
    totalEnqueued: 0,
    totalProcessed: 0,
    totalFailed: 0,
    currentQueueSize: 0
  };

  /**
   * 将任务加入队列
   * @param userId 用户ID
   * @param type 任务类型
   * @param task 要执行的任务函数
   * @returns Promise<T> 任务执行结果
   */
  async enqueue<T>(
    userId: string,
    type: 'image' | 'video' | 'text',
    task: () => Promise<T>
  ): Promise<T> {
    const taskId = `${userId}_${type}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    console.log(`[RequestQueue] 📥 任务入队: ${taskId} (用户: ${userId}, 类型: ${type})`);

    // 初始化用户队列
    if (!this.queues.has(userId)) {
      this.queues.set(userId, []);
      this.processing.set(userId, false);
    }

    return new Promise<T>((resolve, reject) => {
      const queueTask: QueueTask<T> = {
        id: taskId,
        userId,
        type,
        execute: task,
        createdAt: new Date(),
        resolve,
        reject
      };

      this.queues.get(userId)!.push(queueTask);
      this.stats.totalEnqueued++;
      this.updateQueueSize();

      console.log(`[RequestQueue] 📊 用户 ${userId} 队列长度: ${this.queues.get(userId)!.length}`);

      // 触发队列处理
      this.processQueue(userId);
    });
  }

  /**
   * 处理用户的任务队列
   * @param userId 用户ID
   */
  private async processQueue(userId: string) {
    // 如果该用户的队列正在处理中，直接返回
    if (this.processing.get(userId)) {
      console.log(`[RequestQueue] ⏳ 用户 ${userId} 队列处理中，跳过`);
      return;
    }

    const queue = this.queues.get(userId);
    if (!queue || queue.length === 0) {
      return;
    }

    // 标记为处理中
    this.processing.set(userId, true);
    console.log(`[RequestQueue] 🚀 开始处理用户 ${userId} 的队列`);

    while (queue.length > 0) {
      const task = queue.shift()!;
      this.updateQueueSize();

      const startTime = Date.now();
      console.log(`[RequestQueue] ▶️  执行任务: ${task.id} (等待时间: ${startTime - task.createdAt.getTime()}ms)`);

      try {
        const result = await task.execute();
        const duration = Date.now() - startTime;

        console.log(`[RequestQueue] ✅ 任务完成: ${task.id} (耗时: ${duration}ms)`);

        this.stats.totalProcessed++;
        task.resolve(result);
      } catch (error: any) {
        const duration = Date.now() - startTime;

        console.error(`[RequestQueue] ❌ 任务失败: ${task.id} (耗时: ${duration}ms)`, error.message);

        this.stats.totalFailed++;
        task.reject(error);
      }

      // 任务之间添加小延迟，避免触发API限流
      if (queue.length > 0) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // 标记为空闲
    this.processing.set(userId, false);
    console.log(`[RequestQueue] ✨ 用户 ${userId} 队列处理完成`);
  }

  /**
   * 更新队列大小统计
   */
  private updateQueueSize() {
    let total = 0;
    for (const queue of this.queues.values()) {
      total += queue.length;
    }
    this.stats.currentQueueSize = total;
  }

  /**
   * 获取用户队列状态
   * @param userId 用户ID
   */
  getUserQueueStatus(userId: string) {
    const queue = this.queues.get(userId) || [];
    const isProcessing = this.processing.get(userId) || false;

    return {
      queueLength: queue.length,
      isProcessing,
      tasks: queue.map(task => ({
        id: task.id,
        type: task.type,
        waitingTime: Date.now() - task.createdAt.getTime()
      }))
    };
  }

  /**
   * 获取全局统计信息
   */
  getStats() {
    return {
      ...this.stats,
      activeUsers: this.processing.size,
      totalUsers: this.queues.size
    };
  }

  /**
   * 清理空闲用户的队列（定期调用）
   */
  cleanup() {
    const now = Date.now();
    const IDLE_TIMEOUT = 5 * 60 * 1000; // 5分钟

    for (const [userId, queue] of this.queues.entries()) {
      if (queue.length === 0 && !this.processing.get(userId)) {
        // 检查最后一个任务的时间
        const lastTask = queue[queue.length - 1];
        if (!lastTask || (now - lastTask.createdAt.getTime() > IDLE_TIMEOUT)) {
          this.queues.delete(userId);
          this.processing.delete(userId);
          console.log(`[RequestQueue] 🧹 清理用户 ${userId} 的空闲队列`);
        }
      }
    }
  }
}

// 导出单例
export const userRequestQueue = new UserRequestQueue();

// 定期清理（每5分钟）
setInterval(() => {
  userRequestQueue.cleanup();
}, 5 * 60 * 1000);

// 定期输出统计信息（每分钟）
setInterval(() => {
  const stats = userRequestQueue.getStats();
  console.log('[RequestQueue] 📊 统计信息:', stats);
}, 60 * 1000);
