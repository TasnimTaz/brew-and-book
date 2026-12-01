import { NextResponse } from 'next/server';
import { sslEnabled, depositBdtAsync } from '@/lib/sslcommerz';
import { emailEnabled } from '@/lib/email';

export async function GET() {
  return NextResponse.json({ online: sslEnabled(), depositBdt: await depositBdtAsync(), emailEnabled: emailEnabled() });
}
