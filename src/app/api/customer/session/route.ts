import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { normalizeBdPhone, verifySignedPayload } from '@/lib/booking/utils';
import { CUSTOMER_COOKIE, createCustomerSession } from '@/lib/customer-auth';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const v = body?.verification;
    const phone = normalizeBdPhone(String(v?.phone || ''));
    if (!phone || !v || Number(v.exp) < Date.now() || !verifySignedPayload(`${phone}:${Number(v.exp)}`, String(v.sig || ''))) {
      return NextResponse.json({ error: 'Phone verification required' }, { status: 401, headers: NO_STORE });
    }

    const rawName = String(body?.name || '').trim().slice(0, 120);
    const name = rawName || 'Customer';
    const email = typeof body?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
      ? body.email.trim().toLowerCase().slice(0, 200)
      : null;

    const r = await pool.query(
      `INSERT INTO "User" ("name","phone","email","role","loyaltyPoints","createdAt","updatedAt")
       VALUES ($1,$2,$3,'CUSTOMER',0,NOW(),NOW())
       ON CONFLICT ("phone") DO UPDATE SET
         "name"=CASE WHEN $4::text = '' THEN "User"."name" ELSE EXCLUDED."name" END,
         "email"=COALESCE(EXCLUDED."email","User"."email"),
         "updatedAt"=NOW()
       RETURNING id, name, phone, email, "loyaltyPoints"`,
      [name, phone, email, rawName]
    );
    const user = r.rows[0];
    const token = createCustomerSession(Number(user.id), phone);
    if (!token) return NextResponse.json({ error: 'Customer sessions are not configured' }, { status: 500, headers: NO_STORE });

    const res = NextResponse.json({ ok: true, user: { ...user, id: Number(user.id) } }, { headers: NO_STORE });
    res.cookies.set(CUSTOMER_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 30 * 24 * 60 * 60,
    });
    return res;
  } catch (e) {
    console.error('POST /api/customer/session failed', e);
    return NextResponse.json({ error: 'Failed to sign in' }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true }, { headers: NO_STORE });
  res.cookies.set(CUSTOMER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
