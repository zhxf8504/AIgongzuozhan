/**
 * 充值控制器（真实迅虎支付版本）
 * 支付网关：https://api.xunhupay.com/payment/do.html
 */
import crypto from 'crypto';
import { Request, Response } from 'express';
import { AuthRequest } from '../middlewares/auth';
import { RechargeModel } from '../models/RechargeModel';
import { PointsModel } from '../models/PointsModel';
import { notifyCommission } from '../services/commissionNotify';

// 迅虎支付配置（支付宝/微信各自独立账号）
const XUNHU_APPID_ALIPAY  = process.env.XUNHU_APPID_ALIPAY  || '201906178516';
const XUNHU_SECRET_ALIPAY = process.env.XUNHU_SECRET_ALIPAY || '41b20773bbe47ea4d7b8d995a08198c4';
const XUNHU_APPID_WECHAT  = process.env.XUNHU_APPID_WECHAT  || '201906178537';
const XUNHU_SECRET_WECHAT = process.env.XUNHU_SECRET_WECHAT || 'e015952fff143552177a1c3fc0c5be08';
const XUNHU_GATEWAY = 'https://api.xunhupay.com/payment/do.html';
// 回调地址（需是外网可访问的服务器地址）
const NOTIFY_URL = process.env.NOTIFY_URL || 'https://juxian12345.cn/api/recharge/callback';
const RETURN_URL = process.env.RETURN_URL || 'https://juxian12345.cn';

/** 根据支付方式获取对应账号凭据 */
function getXunhuCredentials(paymentMethod: string): { appid: string; secret: string } {
  if (paymentMethod === 'alipay') {
    return { appid: XUNHU_APPID_ALIPAY, secret: XUNHU_SECRET_ALIPAY };
  }
  return { appid: XUNHU_APPID_WECHAT, secret: XUNHU_SECRET_WECHAT };
}

/**
 * 迅虎支付签名
 * 官方规则：所有非空参数（hash字段除外）按 key 字母升序排列，
 * 拼成 key=value&... 后直接拼接 APPSECRET（不加 &key=），取 MD5
 */
function xunhuSign(params: Record<string, string | number>, secret: string): string {
  const sorted = Object.keys(params)
    .filter(k => k !== 'hash' && params[k] !== '' && params[k] !== null && params[k] !== undefined)
    .sort()
    .map(k => `${k}=${params[k]}`)
    .join('&');
  const str = `${sorted}${secret}`;
  return crypto.createHash('md5').update(str).digest('hex');
}

export class RechargeController {
  /**
   * 创建充值订单，调用迅虎支付创建订单，返回支付 URL
   * POST /api/recharge/create
   */
  static async createOrder(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Authentication required' });
      }

      const { amount, points, paymentMethod } = req.body;

      if (!amount || amount < 1 || amount > 10000) {
        return res.status(400).json({ error: 'Invalid amount (1-10000)' });
      }
      if (!points || points <= 0) {
        return res.status(400).json({ error: 'Invalid points' });
      }
      if (!paymentMethod || !['wechat', 'alipay'].includes(paymentMethod)) {
        return res.status(400).json({ error: 'Invalid payment method' });
      }

      // 本地创建订单记录
      const order = await RechargeModel.createOrder(
        req.user.userId,
        amount,
        points,
        paymentMethod
      );

      // 迅虎支付类型：支付宝=alipay，微信=wepay
      const xunhuType = paymentMethod === 'alipay' ? 'alipay' : 'wepay';
      const timestamp = Math.floor(Date.now() / 1000);
      const { appid, secret } = getXunhuCredentials(paymentMethod);

      const params: Record<string, string | number> = {
        version: '1.1',
        appid,
        trade_order_id: order.orderId,
        total_fee: amount,
        title: `微影物语充值${amount}元`,
        time: timestamp,
        notify_url: NOTIFY_URL,
        return_url: RETURN_URL,
        type: xunhuType,
      };
      params.hash = xunhuSign(params, secret);

      // 请求迅虎支付
      const xunhuRes = await fetch(XUNHU_GATEWAY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(
          Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)]))
        ).toString(),
      });

      const xunhuData: any = await xunhuRes.json();

      if (!xunhuData || xunhuData.errcode !== 0) {
        console.error('[Xunhu] Create order failed:', xunhuData);
        return res.status(502).json({
          error: '支付平台创建订单失败',
          detail: xunhuData?.errmsg || '未知错误',
        });
      }

      console.log(`[Xunhu Create] paymentMethod=${paymentMethod} xunhuType=${xunhuType} | url=${(xunhuData.url || '').substring(0, 120)} | url_qrcode=${(xunhuData.url_qrcode || '').substring(0, 80)}`);

      return res.status(200).json({
        orderId: order.orderId,
        amount: order.amount,
        points: order.points,
        paymentMethod: order.paymentMethod,
        status: order.status,
        createdAt: order.createdAt,
        payUrl: xunhuData.url,           // 手机H5跳转链接
        qrCodeUrl: xunhuData.url_qrcode, // PC端二维码图片链接
      });
    } catch (error) {
      console.error('Create recharge order error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }

  /**
   * 查询订单状态
   * GET /api/recharge/query?orderId=xxx
   * 若本地是 pending，主动向迅虎查单，同步状态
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
      if (order.userId !== req.user.userId) {
        return res.status(403).json({ error: 'Access denied' });
      }

      // 若本地仍是 pending，主动查迅虎订单状态
      if (order.status === 'pending') {
        try {
          const ts = Math.floor(Date.now() / 1000);
          const nonceStr = Math.random().toString(36).slice(2, 18);
          const { appid: qAppid, secret: qSecret } = getXunhuCredentials(order.paymentMethod);
          const queryParams: Record<string, string | number> = {
            appid: qAppid,
            out_trade_order: orderId,
            time: ts,
            nonce_str: nonceStr,
          };
          queryParams.hash = xunhuSign(queryParams, qSecret);

          const body = new URLSearchParams(
            Object.fromEntries(Object.entries(queryParams).map(([k, v]) => [k, String(v)]))
          ).toString();

          const xunhuRes = await fetch('https://api.xunhupay.com/payment/query.html', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body,
          });
          const xunhuData: any = await xunhuRes.json();
          console.log(`[Xunhu Query] ${orderId}:`, xunhuData);

          // errcode=0 且 status=OD 表示已支付
          if (xunhuData?.errcode === 0 && xunhuData?.data?.status === 'OD') {
            // 原子幂等更新：只有从 pending 变为 paid 时才发放积分
            const updated = await RechargeModel.updateOrderStatusIfPending(orderId, 'paid');
            if (updated) {
              await PointsModel.addPoints(
                order.userId,
                order.points,
                'recharge',
                `充值${order.amount}元`,
                orderId
              );
              console.log(`[Xunhu Query] Order ${orderId} paid, +${order.points} points`);
              // 通知分销后台触发分成（异步不阻塞）
              notifyCommission(order.userId, order.id, order.amount).catch(() => {});
            } else {
              console.log(`[Xunhu Query] Order ${orderId} already processed, skipping`);
            }
            // 重新读取最新状态
            const updatedOrder = await RechargeModel.getOrderByOrderId(orderId);
            return res.status(200).json({
              orderId: updatedOrder!.orderId,
              amount: updatedOrder!.amount,
              points: updatedOrder!.points,
              paymentMethod: updatedOrder!.paymentMethod,
              status: updatedOrder!.status,
              createdAt: updatedOrder!.createdAt,
              updatedAt: updatedOrder!.updatedAt,
              paidAt: updatedOrder!.paidAt,
            });
          }
        } catch (queryErr) {
          // 查单失败不影响返回本地状态
          console.error('[Xunhu Query] Error:', queryErr);
        }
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
   * 迅虎支付异步回调
   * POST /api/recharge/callback
   * 无需 JWT 鉴权，通过签名验证
   */
  static async paymentCallback(req: Request, res: Response) {
    try {
      const body = req.body as Record<string, string>;
      const { hash, ...rest } = body;
      const { trade_order_id, status } = body;

      if (!trade_order_id) {
        return res.status(400).send('fail');
      }

      // 先查订单，确定支付方式，再用对应密钥验签
      const order = await RechargeModel.getOrderByOrderId(trade_order_id);
      if (!order) {
        console.error('[Xunhu Callback] Order not found:', trade_order_id);
        return res.status(404).send('fail');
      }

      const { secret: cbSecret } = getXunhuCredentials(order.paymentMethod);
      const expectedHash = xunhuSign(rest as Record<string, string | number>, cbSecret);
      if (hash !== expectedHash) {
        console.error('[Xunhu Callback] Signature mismatch', { hash, expectedHash, paymentMethod: order.paymentMethod });
        return res.status(400).send('fail');
      }

      if (status === 'OD') {
        // 原子幂等更新：只有从 pending 变为 paid 时才发放积分
        const updated = await RechargeModel.updateOrderStatusIfPending(trade_order_id, 'paid');
        if (!updated) {
          console.log(`[Xunhu Callback] Order ${trade_order_id} already processed, skipping`);
          return res.send('success');
        }
        // 支付成功
        await PointsModel.addPoints(
          order.userId,
          order.points,
          'recharge',
          `充值${order.amount}元`,
          trade_order_id
        );
        console.log(`[Xunhu Callback] Order ${trade_order_id} paid, +${order.points} points`);
        // 通知分销后台触发分成（异步不阻塞）
        notifyCommission(order.userId, order.id, order.amount).catch(() => {});
      } else {
        await RechargeModel.updateOrderStatus(trade_order_id, 'failed');
        console.log(`[Xunhu Callback] Order ${trade_order_id} failed, status: ${status}`);
      }

      // 迅虎要求回复 success
      return res.send('success');
    } catch (error) {
      console.error('Payment callback error:', error);
      return res.status(500).send('fail');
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
          status:
            order.status === 'pending' ? '待支付' :
            order.status === 'paid' ? '已支付' :
            order.status === 'cancelled' ? '已取消' : '支付失败',
        })),
        pagination: { limit, offset, count: orders.length },
      });
    } catch (error) {
      console.error('Get recharge history error:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
