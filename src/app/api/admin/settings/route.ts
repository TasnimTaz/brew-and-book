import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { getDepositBdt, setDepositBdt } from '@/lib/settings';
import { emailEnabled } from '@/lib/email';
import { sslEnabled } from '@/lib/sslcommerz';

export async function GET(request: NextRequest) {
  const err = requireAdmin(request);
  if (err) return err;
  return NextResponse.json({
    ok: true,
    settings: {
      depositBdt: await getDepositBdt(),
      emailEnabled: emailEnabled(),
      onlinePaymentEnabled: sslEnabled(),
    },
  });
}

export async function PUT(request: NextRequest) {
  const err = requireAdmin(request);
  if (err) return err;
  try {
    const body = await request.json().catch(() => ({}));
    if (body.depositBdt === undefined) return NextResponse.json({ error: 'depositBdt is required' }, { status: 400 });
    const depositBdt = await setDepositBdt(Number(body.depositBdt));
    return NextResponse.json({ ok: true, settings: { depositBdt } });
  } catch (e) {
    console.error('PUT /api/admin/settings failed', e);
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to save settings' }, { status: 400 });
  }
}
