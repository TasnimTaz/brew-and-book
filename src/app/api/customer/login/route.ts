import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { normalizeBdPhone } from '@/lib/booking/utils';
import { createCustomerSession, setCustomerCookie } from '@/lib/customer-auth';
import { verifyPassword } from '@/lib/password';
import { clearLimit, clientIp, hitLimit } from '@/lib/rate-limit';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };
// A valid scrypt hash used only to keep failed logins timing-similar when the phone is unknown.
const DUMMY_HASH = 'scrypt$16384$8$1$JmgjBZLu3m9a3OuMEuiGmw==$abZ8ylPqGN2LNzcZw8xPDi0Yr/AboQekFf3vY6JcGs3nx2lsAWkEdBaAKnhX1jIXvtmf4f9ipvdPRPqPCE61FQ==';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const phone = normalizeBdPhone(String(body?.phone || ''));
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!phone || !password) {
      return NextResponse.json({ error: 'Phone and password are required.' }, { status: 400, headers: NO_STORE });
    }

    const ip = clientIp(request.headers);
    const phoneKey = `customer-login:phone:${phone}`;
    if (!hitLimit(`customer-login:ip:${ip}`, 20, 15 * 60_000) || !hitLimit(phoneKey, 8, 15 * 60_000)) {
      return NextResponse.json({ error: 'Too many attempts. Please try again in a few minutes.' }, { status: 429, headers: NO_STORE });
    }

    const r = await pool.query(
      `SELECT id, name, phone, email, "loyaltyPoints", "passwordHash"
       FROM "User" WHERE phone=$1 LIMIT 1`,
      [phone]
    );
    const row = r.rows[0];
    const ok = row?.passwordHash ? await verifyPassword(password, String(row.passwordHash)) : await verifyPassword(password, DUMMY_HASH);

    if (!row || !row.passwordHash || !ok) {
      return NextResponse.json({ error: 'Invalid phone or password.' }, { status: 401, headers: NO_STORE });
    }

    const token = createCustomerSession(Number(row.id), phone);
    if (!token) return NextResponse.json({ error: 'Customer sessions are not configured' }, { status: 500, headers: NO_STORE });

    clearLimit(phoneKey);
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
    console.error('POST /api/customer/login failed', e);
    return NextResponse.json({ error: 'Failed to sign in' }, { status: 500, headers: NO_STORE });
  }
}
