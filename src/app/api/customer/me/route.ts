import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireCustomer } from '@/lib/customer-auth';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function GET(request: NextRequest) {
  const auth = requireCustomer(request);
  if ('denied' in auth) return auth.denied;
  try {
    const r = await pool.query(
      `SELECT id, name, phone, email, "loyaltyPoints", "createdAt", "passwordHash" IS NOT NULL AS "hasPassword"
       FROM "User" WHERE id=$1 LIMIT 1`,
      [auth.session.userId]
    );
    if (!r.rowCount) return NextResponse.json({ error: 'Account not found' }, { status: 404, headers: NO_STORE });
    return NextResponse.json({ user: { ...r.rows[0], id: Number(r.rows[0].id) } }, { headers: NO_STORE });
  } catch (e) {
    console.error('GET /api/customer/me failed', e);
    return NextResponse.json({ error: 'Failed to load account' }, { status: 500, headers: NO_STORE });
  }
}
