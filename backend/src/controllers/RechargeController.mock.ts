/**
 * 充值控制器 (Mock版本)
 */
import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { RechargeModel } from '../models/RechargeModel.mock';
import { PointsModel } from '../models/PointsModel.mock';

export class RechargeController {
  /**
   * 创建充值订单
   * POST /api/recharge/create
   */
  static async createOrder(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { amount, points, paymentMethod } = req.body;

      // 验证参数
      if (!amount || amount < 50 || amount > 10000) {
        return res.status(400).json({ error: 'Invalid amount (50-10000)' });
      }

      if (!points || points <= 0) {
        return res.status(400).json({ error: 'Invalid points' });
      }

      if (!paymentMethod || !['wechat', 'alipay'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }

      // 创建订单
      const order = await RechargeModel.createOrder(
        req.user.userId,
        amount,
        points,
        paymentMethod
      );

      // TODO: 真实环境中需要调用YunGouOS API创建支付订单并返回支付二维码

      // Mock: 模拟3秒后自动支付成功(仅用于开发测试)
      setTimeout(async () => {
        await RechargeModel.mockPaymentSuccess(order.orderId);
        // Mock: 支付成功后增加用户点数
        await PointsModel.rechargePoints(req.user!.userId, points, `充值${amount}元`, order.orderId);
        console.log(`[Mock Payment] Order ${order.orderId} auto-paid after 3 seconds`);
      }, 3000);

      return res.status(200).json({
        orderId: order.orderId,
        amount: order.amount,
        points: order.points,
        paymentMethod: order.paymentMethod,
        status: order.status,
        createdAt: order.createdAt,
        // TODO: 返回支付二维码URL
        qrCodeUrl: 'mock://payment-qrcode',
      });
    } catch (error) {
      console.error('Create recharge order error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 查询订单状态
   * GET /api/recharge/query?orderId=xxx
   */
  static async queryOrder(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { orderId } = req.query;

      if (!orderId || typeof orderId !== 'string') {
        return res.status(400).json({ error: 'Order ID required' });
      }

      const order = await RechargeModel.getOrderByOrderId(orderId);

      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // 验证订单所有权
      if (order.userId !== req.user.userId) {
        return res.status(403).json({ error: 'Access denied' });
      }

      return res.status(200).json({
        orderId: order.orderId,
        amount: order.amount,
        points: order.points,
        paymentMethod: order.paymentMethod,
        status: order.status,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        paidAt: order.paidAt,
      });
    } catch (error) {
      console.error('Query order error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 支付回调(YunGouOS)
   * POST /api/recharge/callback
   */
  static async paymentCallback(req: AuthRequest, res: Response) {
    try {
      // TODO: 验证YunGouOS回调签名
      const { orderId, status } = req.body;

      if (!orderId) {
        return res.status(400).json({ error: 'Order ID required' });
      }

      const order = await RechargeModel.getOrderByOrderId(orderId);

      if (!order) {
        return res.status(404).json({ error: 'Order not found' });
      }

      // 更新订单状态
      if (status === 'success') {
        await RechargeModel.updateOrderStatus(orderId, 'paid');
        // 增加用户点数
        await PointsModel.rechargePoints(order.userId, order.points, `充值${order.amount}元`, orderId);
      } else {
        await RechargeModel.updateOrderStatus(orderId, 'failed');
      }

      return res.status(200).json({ message: 'Callback processed' });
    } catch (error) {
      console.error('Payment callback error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 获取充值记录
   * GET /api/recharge/history?limit=20&offset=0
   */
  static async getHistory(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const limit = parseInt(req.query.limit as string) || 20;
      const offset = parseInt(req.query.offset as string) || 0;

      const orders = await RechargeModel.getUserRechargeHistory(req.user.userId, limit, offset);

      return res.status(200).json({
        records: orders.map((order) => ({
          orderId: order.orderId,
          time: order.createdAt,
          amount: order.amount,
          points: order.points,
          status: order.status === 'pending' ? '待支付' :
                  order.status === 'paid' ? '已支付' :
                  order.status === 'cancelled' ? '已取消' : '支付失败',
        })),
        pagination: {
          limit,
          offset,
          count: orders.length,
        },
      });
    } catch (error) {
      console.error('Get recharge history error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
