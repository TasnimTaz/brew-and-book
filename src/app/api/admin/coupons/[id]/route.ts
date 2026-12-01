import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await request.json();
    const sets: string[] = [];
    const vals: unknown[] = [];
    let n = 1;
    if (body.active !== undefined) { sets.push(`"active"=$${n++}`); vals.push(Boolean(body.active)); }
    if (body.value !== undefined) { sets.push(`"value"=$${n++}`); vals.push(Math.max(1, Math.floor(Number(body.value)))); }
    if (body.minSpendBdt !== undefined) { sets.push(`"minSpendBdt"=$${n++}`); vals.push(Math.max(0, Math.floor(Number(body.minSpendBdt)))); }
    if (body.maxUses !== undefined) { sets.push(`"maxUses"=$${n++}`); vals.push(body.maxUses === null || body.maxUses === '' ? null : Math.max(1, Math.floor(Number(body.maxUses)))); }
    if (body.expiresAt !== undefined) { sets.push(`"expiresAt"=$${n++}`); vals.push(body.expiresAt ? new Date(String(body.expiresAt)) : null); }
    if (!sets.length) return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
    sets.push(`"updatedAt"=NOW()`);
    vals.push(Number(id));
    const r = await pool.query(`UPDATE "Coupon" SET ${sets.join(', ')} WHERE id=$${n} RETURNING *`, vals);
    if (!r.rowCount) return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
    return NextResponse.json({ coupon: r.rows[0] });
  } catch (e) {
    console.error('PATCH /api/admin/coupons/[id] failed', e);
    return NextResponse.json({ error: 'Failed to update coupon' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const r = await pool.query(`DELETE FROM "Coupon" WHERE id=$1 RETURNING id`, [Number(id)]);
    if (!r.rowCount) return NextResponse.json({ error: 'Coupon not found' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('DELETE /api/admin/coupons/[id] failed', e);
    return NextResponse.json({ error: 'Failed to delete coupon' }, { status: 500 });
  }
}
