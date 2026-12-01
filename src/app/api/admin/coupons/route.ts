import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const r = await pool.query(`SELECT * FROM "Coupon" ORDER BY "createdAt" DESC, id DESC LIMIT 200`);
    return NextResponse.json({ coupons: r.rows });
  } catch (e) {
    console.error('GET /api/admin/coupons failed', e);
    return NextResponse.json({ error: 'Failed to load coupons' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const body = await request.json();
    const code = String(body?.code || '').trim().toUpperCase();
    const type = String(body?.type || 'FIXED').toUpperCase();
    const value = Math.floor(Number(body?.value));
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return NextResponse.json({ error: 'Code must be 3-40 letters, numbers, - or _' }, { status: 400 });
    if (!['PERCENT', 'FIXED'].includes(type)) return NextResponse.json({ error: 'Invalid coupon type' }, { status: 400 });
    if (!Number.isFinite(value) || value <= 0 || (type === 'PERCENT' && value > 100)) {
      return NextResponse.json({ error: 'Invalid coupon value' }, { status: 400 });
    }
    const minSpend = Math.max(0, Math.floor(Number(body?.minSpendBdt || 0)));
    const maxUses = body?.maxUses === null || body?.maxUses === '' ? null : Math.max(1, Math.floor(Number(body.maxUses)));
    const expiresAt = body?.expiresAt ? new Date(String(body.expiresAt)) : null;
    if (expiresAt && Number.isNaN(expiresAt.getTime())) return NextResponse.json({ error: 'Invalid expiry date' }, { status: 400 });

    const r = await pool.query(
      `INSERT INTO "Coupon" ("code","type","value","minSpendBdt","maxUses","usedCount","expiresAt","active","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,0,$6,$7,NOW(),NOW()) RETURNING *`,
      [code, type, value, minSpend, Number.isFinite(maxUses as number) ? maxUses : null, expiresAt, body?.active !== false]
    );
    return NextResponse.json({ coupon: r.rows[0] }, { status: 201 });
  } catch (e) {
    const err = e as { code?: string };
    if (err.code === '23505') return NextResponse.json({ error: 'That coupon code already exists' }, { status: 409 });
    console.error('POST /api/admin/coupons failed', e);
    return NextResponse.json({ error: 'Failed to create coupon' }, { status: 500 });
  }
}
