import { Pool } from 'pg';
import { PointsRefundService } from './PointsRefundService';

/**
 * 孤儿扣点兜底退点扫描器（保守模式）
 *
 * 解决问题：
 *   角色/场景/物品图片、分镜、溶图生成走「前端直扣点、不建任务表」路径。生成失败时前端只
 *   弹窗提示，不主动退点。退点统一由本扫描器兜底执行——这是这些路径唯一的退点收口。
 *
 * 退点判定（必须全部满足，保守）：
 *   1) type='consume'
 *   2) description LIKE ANY(图片生成描述集合)（默认：'生成%图片'/'生成分镜%'/'生成溶图%'，
 *      仅这些前端直扣点的图片生成路径，不误伤其它扣点）
 *   3) settled_at IS NULL（未被成功结算：生成成功的会被前端 /api/points/settle 标记）
 *   4) created_at < NOW() - 超时窗口（默认 15 分钟，ORPHAN_REFUND_TIMEOUT_MINUTES 可覆盖）
 *   5) 不存在 type='refund' AND source_consume_record_id = 该 consume.id 的退点流水
 *
 * 保守性保证：
 *   - 成功的生成会在保存后被前端 settle 标记 settled_at，绝不会被误退。
 *   - 仍在进行中的生成（<15 分钟）不会被退，给慢生成留足时间。
 *   - 退点幂等由 PointsRefundService + DB 唯一索引保证，重复扫描不会重复退钱。
 */
export class OrphanConsumeRefundChecker {
  private pool: Pool;
  private intervalId: NodeJS.Timeout | null = null;
  private timeoutMinutes: number;
  private descriptionPatterns: string[];

  constructor(pool: Pool) {
    this.pool = pool;

    const parsed = parseInt(process.env.ORPHAN_REFUND_TIMEOUT_MINUTES || '15', 10);
    this.timeoutMinutes = Number.isInteger(parsed) && parsed > 0 ? parsed : 15;

    // 匹配范围可由环境变量覆盖（默认仅覆盖「前端直扣点 + 前端结算(settle)」的 Category 1 路径）。
    // 多个模式用英文逗号分隔。
    //
    // 覆盖的节点（消费描述 → 模式）：
    //   角色/场景/物品图片  生成%图片
    //   分镜               生成分镜%
    //   溶图               生成溶图%
    //   分镜展开           分镜展开%
    //   超分（清晰度提升）  清晰度提升%
    //   视频（同步生成）    生成%视频%（如「生成3个视频」「生成视频」，前端同步生成并 settle）
    //   真人模型视频        生成真人模型视频%（前端异步轮询，成功 settle / 失败·超时不 settle → 兜底退点）
    //
    // ⚠️ 故意不纳入以下路径（Category 2：走任务表/厂商退点接口，且页面刷新后用 resume 轮询恢复，
    //    成功时无法在前端 settle —— 若纳入兜底会把"成功但未结算"的扣点误退）：
    //   - 细节重绘 / 多角度调整（render_tasks，UnifiedRefundService 负责退点）
    //   - SD2 生成视频（…）       （/api/sd2/request-refund 负责退点）
    //   - {model}生成视频（…）Seedance（任务表轮询恢复，成功无 settle）
    //   注：真人模型已改为「生成真人模型视频(…)」前缀并纳入兜底（前端轮询上限10分钟 < 兜底窗口15分钟，
    //       确保成功必先 settle，不会误退）。以 `生成` 开头的同步/真人模型视频描述不会匹配带前缀
    //       （SD2 /{model}）的任务表退点描述。
    //
    // 退点幂等由 PointsRefundService + 唯一索引 uq_points_refund_source_consume 保证。
    const raw =
      process.env.ORPHAN_REFUND_DESC_PATTERN ||
      [
        '生成%图片',
        '生成分镜%',
        '生成溶图%',
        '分镜展开%',
        '清晰度提升%',
        '生成%视频%',
      ].join(',');
    this.descriptionPatterns = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    console.log(
      `[OrphanRefund] 兜底退点扫描器配置：超时=${this.timeoutMinutes}分钟（ORPHAN_REFUND_TIMEOUT_MINUTES 可覆盖），` +
      `匹配描述=[${this.descriptionPatterns.join(' | ')}]（ORPHAN_REFUND_DESC_PATTERN 逗号分隔可覆盖）`
    );
  }

  start(intervalMs: number = 60000) {
    if (this.intervalId) return;
    this.intervalId = setInterval(() => {
      this.scanOnce().catch((err) => {
        console.error('[OrphanRefund] 扫描异常:', err?.message || err);
      });
    }, intervalMs);
    console.log(`[OrphanRefund] 已启动，扫描间隔 ${intervalMs}ms`);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /**
   * 单轮扫描：只读挑选候选孤儿扣点，逐个交退点服务幂等退点。
   * 退点本身的锁/事务收口在 PointsRefundService，本方法不持有长事务。
   */
  private async scanOnce(): Promise<void> {
    const candidates = await this.pool.query(
      `SELECT pr.id, pr.user_id, pr.amount, pr.description
       FROM points_records pr
       WHERE pr.type = 'consume'
         AND pr.settled_at IS NULL
         AND pr.description LIKE ANY($1::text[])
         AND pr.created_at < NOW() - ($2 || ' minutes')::interval
         AND NOT EXISTS (
           SELECT 1 FROM points_records r
           WHERE r.type = 'refund'
             AND r.source_consume_record_id = pr.id
         )
       ORDER BY pr.created_at ASC
       LIMIT 50`,
      [this.descriptionPatterns, this.timeoutMinutes]
    );

    if (candidates.rows.length === 0) return;

    console.log(`[OrphanRefund] 发现 ${candidates.rows.length} 笔孤儿扣点待兜底退点`);

    for (const row of candidates.rows) {
      const reason = `生成失败自动退点（兜底）: ${row.description || '生成图片'}`;
      const res = await PointsRefundService.refundByConsumeRecord(
        this.pool,
        row.id,
        reason,
        row.user_id
      );

      if (res.success) {
        console.log(`[OrphanRefund] 退点成功: consume_id=${row.id} user_id=${row.user_id} amount=${res.refunded ?? Math.abs(row.amount)}`);
      } else {
        console.warn(`[OrphanRefund] 退点跳过: consume_id=${row.id} ${res.message}`);
      }
    }
  }
}
