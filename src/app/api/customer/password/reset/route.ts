import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { normalizeBdPhone, verifySignedPayload } from '@/lib/booking/utils';
import { createCustomerSession, setCustomerCookie } from '@/lib/customer-auth';
import { hashPassword, validatePassword } from '@/lib/password';
import { clientIp, hitLimit } from '@/lib/rate-limit';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

/** Resets a password after a verified OTP and signs the customer in. */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const v = body?.verification;
    const phone = normalizeBdPhone(String(v?.phone || ''));
    if (!phone || !v || Number(v.exp) < Date.now() || !verifySignedPayload(`${phone}:${Number(v.exp)}`, String(v.sig || ''))) {
      return NextResponse.json({ error: 'Phone verification required.' }, { status: 401, headers: NO_STORE });
    }

    const ip = clientIp(request.headers);
    if (!hitLimit(`customer-reset:ip:${ip}`, 10, 15 * 60_000) || !hitLimit(`customer-reset:phone:${phone}`, 5, 15 * 60_000)) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429, headers: NO_STORE });
    }

    const password = typeof body?.password === 'string' ? body.password : '';
    const invalid = validatePassword(password);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400, headers: NO_STORE });

    const found = await pool.query(
      `SELECT id, name, phone, email, "loyaltyPoints" FROM "User" WHERE phone=$1 LIMIT 1`,
      [phone]
    );
    if (!found.rowCount) {
      return NextResponse.json({ error: 'No account found for this phone number.' }, { status: 404, headers: NO_STORE });
    }

    const row = found.rows[0];
    const hash = await hashPassword(password);
    await pool.query(`UPDATE "User" SET "passwordHash"=$1, "updatedAt"=NOW() WHERE id=$2`, [hash, row.id]);

    const token = createCustomerSession(Number(row.id), phone);
    if (!token) return NextResponse.json({ error: 'Customer sessions are not configured' }, { status: 500, headers: NO_STORE });

    const res = NextResponse.json(
      {
        ok: true,
        user: {
          id: Number(row.id),
          name: row.name,
          phone: row.phone,
          email: row.email,
          loyaltyPoints: row.loyaltyPoints,
          hasPassword: true,
        },
      },
      { headers: NO_STORE }
    );
    setCustomerCookie(res, token);
    return res;
  } catch (e) {
    console.error('POST /api/customer/password/reset failed', e);
    return NextResponse.json({ error: 'Failed to reset password' }, { status: 500, headers: NO_STORE });
  }
}
