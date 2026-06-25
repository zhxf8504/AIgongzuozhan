import pool from '../database/pool';

export class InvitationCodeModel {
  static async create(code: string, feature: string, createdBy: number, expiresAt?: Date) {
    const result = await pool.query(
      `INSERT INTO invitation_codes (code, feature, created_by, expires_at, status)
       VALUES ($1, $2, $3, $4, 'active')
       RETURNING *`,
      [code, feature, createdBy, expiresAt || null]
    );
    return result.rows[0];
  }

  static async findByCode(code: string) {
    const result = await pool.query(
      'SELECT * FROM invitation_codes WHERE code = $1',
      [code]
    );
    return result.rows[0] || null;
  }

  static async markAsUsed(codeId: number, userId: number) {
    await pool.query(
      `UPDATE invitation_codes
       SET used_by = $1, used_at = NOW(), status = 'used', updated_at = NOW()
       WHERE id = $2`,
      [userId, codeId]
    );
  }

  static async list(status?: string, feature?: string) {
    let query = `
      SELECT ic.*,
             u1.email AS created_by_email,
             u2.email AS used_by_email
      FROM invitation_codes ic
      LEFT JOIN users u1 ON ic.created_by = u1.id
      LEFT JOIN users u2 ON ic.used_by = u2.id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (status) {
      query += ` AND ic.status = $${params.length + 1}`;
      params.push(status);
    }
    if (feature) {
      query += ` AND ic.feature = $${params.length + 1}`;
      params.push(feature);
    }

    query += ' ORDER BY ic.created_at DESC';
    const result = await pool.query(query, params);
    return result.rows;
  }

  static async revoke(codeId: number) {
    await pool.query(
      `UPDATE invitation_codes SET status = 'revoked', updated_at = NOW() WHERE id = $1`,
      [codeId]
    );
  }
}
