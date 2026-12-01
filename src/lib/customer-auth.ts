import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

export const CUSTOMER_COOKIE = 'brew_customer_token';
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const PLACEHOLDER = 'change-me-in-production';
function secret(): string | null {
  const s = process.env.CUSTOMER_SESSION_SECRET || process.env.TOKEN_SECRET || process.env.OTP_SECRET;
  if (s && s !== PLACEHOLDER) return s;
  return process.env.NODE_ENV === 'production' ? null : 'dev-only-customer-secret';
}

const sign = (payload: string, key: string) => crypto.createHmac('sha256', key).update(payload).digest('base64url');

export function createCustomerSession(userId: number, phone: string): string | null {
  const key = secret();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ userId, phone, exp: Date.now() + MAX_AGE_MS })).toString('base64url');
  return `${payload}.${sign(payload, key)}`;
}

/**
 * Sends the customer session as a browser-session cookie:
 * it disappears when the browser is closed, and the next sign-in uses the
 * customer's password (or OTP on a brand-new device).
 */
export function setCustomerCookie(res: NextResponse, token: string): void {
  res.cookies.set(CUSTOMER_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
  });
}

export function clearCustomerCookie(res: NextResponse): void {
  res.cookies.set(CUSTOMER_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}

export function verifyCustomerSession(token: string | undefined): { userId: number; phone: string } | null {
  const key = secret();
  if (!token || !key) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload, key);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!Number.isInteger(data.userId) || typeof data.phone !== 'string' || typeof data.exp !== 'number' || data.exp < Date.now()) return null;
    return { userId: Number(data.userId), phone: data.phone };
  } catch {
    return null;
  }
}

export function getCustomer(request: NextRequest) {
  return verifyCustomerSession(request.cookies.get(CUSTOMER_COOKIE)?.value);
}

export function requireCustomer(request: NextRequest): { session: { userId: number; phone: string } } | { denied: NextResponse } {
  const session = getCustomer(request);
  if (!session) {
    return {
      denied: NextResponse.json(
        { error: 'Customer login required' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store, max-age=0' } }
      ),
    };
  }
  return { session };
}
