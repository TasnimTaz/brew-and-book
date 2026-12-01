import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';

export async function GET(request: NextRequest) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const status = String(request.nextUrl.searchParams.get('status') || '').toUpperCase();
    const allowed = ['NEW', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'];
    const validStatus = allowed.includes(status) ? status : null;
    const r = await pool.query(
      `SELECT o.id, o.token, o.kind, o.status, o."paymentMethod", o.guests, o."customerName", o."customerPhone",
              o."totalBdt", o."discountBdt", o."couponCode", o."loyaltySpent", o."loyaltyEarned",
              o."customerHiddenAt" AS "customerHiddenAt",
              to_char(o."createdAt",'YYYY-MM-DD HH24:MI') AS "createdAt",
              t.code AS "tableCode",
              COALESCE((SELECT p.status FROM "Payment" p WHERE p."orderId"=o.id OR p."bookingId"=o."bookingId" ORDER BY p.id DESC LIMIT 1),'NONE') AS "paymentStatus"
       FROM "Order" o LEFT JOIN "Table" t ON t.id=o."tableId"
       WHERE ($1::text IS NULL OR o.status=$1)
       ORDER BY o."createdAt" DESC, o.id DESC LIMIT 200`,
      [validStatus]
    );
    return NextResponse.json({ orders: r.rows });
  } catch (e) {
    console.error('GET /api/admin/orders failed', e);
    return NextResponse.json({ error: 'Failed to load orders' }, { status: 500 });
  }
}
