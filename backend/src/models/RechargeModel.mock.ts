/**
 * 充值模型 (Mock版本)
 */

export interface RechargeOrder {
  id: string;
  userId: number;
  orderId: string;
  amount: number;
  points: number;
  paymentMethod: 'wechat' | 'alipay';
  status: 'pending' | 'paid' | 'cancelled' | 'failed';
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
}

// Mock database
const mockOrders: Map<string, RechargeOrder> = new Map();
let orderCounter = 1;

export class RechargeModel {
  /**
   * 创建充值订单
   */
  static async createOrder(
    userId: number,
    amount: number,
    points: number,
    paymentMethod: 'wechat' | 'alipay'
  ): Promise<RechargeOrder> {
    const orderId = `RCH${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}${String(new Date().getDate()).padStart(2, '0')}${String(orderCounter++).padStart(4, '0')}`;

    const order: RechargeOrder = {
      id: String(mockOrders.size + 1),
      userId,
      orderId,
      amount,
      points,
      paymentMethod,
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    mockOrders.set(orderId, order);
    return order;
  }

  /**
   * 查询订单状态
   */
  static async getOrderByOrderId(orderId: string): Promise<RechargeOrder | null> {
    return mockOrders.get(orderId) || null;
  }

  /**
   * 更新订单状态
   */
  static async updateOrderStatus(
    orderId: string,
    status: 'pending' | 'paid' | 'cancelled' | 'failed'
  ): Promise<RechargeOrder | null> {
    const order = mockOrders.get(orderId);
    if (!order) return null;

    order.status = status;
    order.updatedAt = new Date().toISOString();

    if (status === 'paid') {
      order.paidAt = new Date().toISOString();
    }

    mockOrders.set(orderId, order);
    return order;
  }

  /**
   * 获取用户充值记录
   */
  static async getUserRechargeHistory(
    userId: number,
    limit: number = 20,
    offset: number = 0
  ): Promise<RechargeOrder[]> {
    const userOrders = Array.from(mockOrders.values())
      .filter((order) => order.userId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return userOrders.slice(offset, offset + limit);
  }

  /**
   * Mock: 模拟支付成功(用于测试)
   */
  static async mockPaymentSuccess(orderId: string): Promise<boolean> {
    const order = await this.updateOrderStatus(orderId, 'paid');
    return !!order;
  }
}
