/**
 * 分成通知服务
 *
 * 工作站用户充值成功后，通知分销后台触发分成计算。
 * 两系统在同一台服务器，内部 HTTP 调用零延迟，异步不阻塞充值主流程。
 */
import pool from '../database/pool';

const ADMIN_NOTIFY_URL =
  process.env.ADMIN_COMMISSION_URL || 'http://127.0.0.1:3004/api/commissions/recharge-notify';
const SYNC_SECRET = process.env.INTERNAL_SYNC_SECRET || '';

/**
 * 通知分销后台为某笔充值触发分成。
 * 仅当用户已绑定分销商（users.agent_id 非空）时才通知。
 *
 * @param userId       工作站用户 ID
 * @param rechargeId   工作站充值订单 ID（recharge_orders.id）
 * @param amountYuan   充值金额（元）
 */
export async function notifyCommission(
  userId: number,
  rechargeId: number,
  amountYuan: number
): Promise<void> {
  try {
    // 查用户绑定的分销商子域名前缀
    const result = await pool.query(
      'SELECT agent_id, phone, email FROM users WHERE id = $1',
      [userId]
    );
    const agentSubdomain = result.rows[0]?.agent_id;
    if (!agentSubdomain) return;

    const username = result.rows[0]?.phone || result.rows[0]?.email || String(userId);
    const rechargeAmountFen = Math.round(amountYuan * 100);

    const resp = await fetch(ADMIN_NOTIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': SYNC_SECRET,
      },
      body: JSON.stringify({
        rechargeId,
        userId,
        rechargeAmount: rechargeAmountFen,
        agentSubdomain,
        username,
      }),
    });

    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(
        `⚠️ [CommissionNotify] 分成通知失败 status=${resp.status} agent=${agentSubdomain}: ${text}`
      );
      return;
    }
    console.log(
      `✅ [CommissionNotify] 分成通知成功: user=${userId}, recharge=${rechargeId}, agent=${agentSubdomain}, ${rechargeAmountFen}分`
    );
  } catch (err: any) {
    console.error('⚠️ [CommissionNotify] 分成通知异常:', err.message);
  }
}
