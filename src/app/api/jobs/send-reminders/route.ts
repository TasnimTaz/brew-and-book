import { NextRequest, NextResponse } from 'next/server';
import { sendDueReminders } from '@/lib/booking/notifications';
import { verifyAdminSession, ADMIN_COOKIE, safeEqual } from '@/lib/admin-auth';

function allowed(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const bearer = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  if (secret && bearer && safeEqual(bearer, secret)) return true;
  return !!verifyAdminSession(request.cookies.get(ADMIN_COOKIE)?.value);
}

export async function POST(request: NextRequest) {
  if (!allowed(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const url = new URL(request.url);
    const windowMinutes = Math.max(30, Math.min(360, Number(url.searchParams.get('windowMinutes') || 120)));
    const result = await sendDueReminders(windowMinutes);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    console.error('send-reminders failed', e);
    return NextResponse.json({ error: 'Failed to send reminders' }, { status: 500 });
  }
}

// Schedulers such as Vercel Cron call GET with the CRON_SECRET bearer token.
export const GET = POST;
