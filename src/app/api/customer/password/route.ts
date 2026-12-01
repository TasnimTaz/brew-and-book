import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireCustomer } from '@/lib/customer-auth';
import { hashPassword, validatePassword, verifyPassword } from '@/lib/password';
import { clientIp, hitLimit } from '@/lib/rate-limit';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };

/** Sets a password for the signed-in customer, or changes an existing one. */
export async function POST(request: NextRequest) {
  const auth = requireCustomer(request);
  if ('denied' in auth) return auth.denied;
  try {
    const ip = clientIp(request.headers);
    if (!hitLimit(`customer-password:ip:${ip}`, 10, 15 * 60_000)) {
      return NextResponse.json({ error: 'Too many attempts. Please try again later.' }, { status: 429, headers: NO_STORE });
    }

    const body = await request.json();
    const password = typeof body?.password === 'string' ? body.password : '';
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const invalid = validatePassword(password);
    if (invalid) return NextResponse.json({ error: invalid }, { status: 400, headers: NO_STORE });

    const r = await pool.query(`SELECT "passwordHash" FROM "User" WHERE id=$1 LIMIT 1`, [auth.session.userId]);
    if (!r.rowCount) return NextResponse.json({ error: 'Account not found' }, { status: 404, headers: NO_STORE });

    const currentHash = r.rows[0].passwordHash ? String(r.rows[0].passwordHash) : null;
    if (currentHash) {
      if (!currentPassword) {
        return NextResponse.json({ error: 'Current password is required.' }, { status: 400, headers: NO_STORE });
      }
      const valid = await verifyPassword(currentPassword, currentHash);
      if (!valid) return NextResponse.json({ error: 'Current password is incorrect.' }, { status: 401, headers: NO_STORE });
    }

    const hash = await hashPassword(password);
    await pool.query(`UPDATE "User" SET "passwordHash"=$1, "updatedAt"=NOW() WHERE id=$2`, [hash, auth.session.userId]);
    return NextResponse.json({ ok: true, hasPassword: true }, { headers: NO_STORE });
  } catch (e) {
    console.error('POST /api/customer/password failed', e);
    return NextResponse.json({ error: 'Failed to save password' }, { status: 500, headers: NO_STORE });
  }
}
