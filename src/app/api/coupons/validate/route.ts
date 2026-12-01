import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { calculateCouponDiscount } from '@/lib/coupons';

export async function POST(request: NextRequest) {
  const client = await pool.connect();
  try {
    const { code, subtotalBdt } = await request.json();
    const subtotal = Math.max(0, Math.floor(Number(subtotalBdt) || 0));
    const discount = await calculateCouponDiscount(client, code, subtotal);
    return NextResponse.json({ ...discount, valid: discount.discountBdt > 0 });
  } catch (e) {
    const err = e as { message?: string; status?: number };
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to validate coupon' }, { status: err?.status || 500 });
  } finally {
    client.release();
  }
}
