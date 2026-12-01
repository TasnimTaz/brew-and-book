import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireCustomer } from '@/lib/customer-auth';

export async function GET(request: NextRequest) {
  const auth = requireCustomer(request);
  if ('denied' in auth) return auth.denied;
  try {
    const [bookings, orders] = await Promise.all([
      pool.query(
        `SELECT b.id, b.token, b.status, to_char(b.date,'YYYY-MM-DD') AS date, b.guests,
                t.code AS "tableCode", s.label AS "slotLabel",
                COALESCE((SELECT SUM(oi.quantity * oi."unitPriceBdt") FROM "Order" o JOIN "OrderItem" oi ON oi."orderId"=o.id WHERE o."bookingId"=b.id),0)::int AS "totalBdt"
         FROM "Booking" b JOIN "Table" t ON t.id=b."tableId" JOIN "TimeSlot" s ON s.id=b."slotId"
         WHERE b."userId"=$1 ORDER BY b.date DESC, b.id DESC LIMIT 100`,
        [auth.session.userId]
      ),
      pool.query(
        `SELECT o.id, o.token, o.kind, o.status, o."paymentMethod", o."totalBdt", o."discountBdt",
                to_char(o."createdAt",'YYYY-MM-DD HH24:MI') AS "createdAt",
                t.code AS "tableCode", o.guests,
                COALESCE((SELECT p.status FROM "Payment" p WHERE p."orderId"=o.id ORDER BY p.id DESC LIMIT 1),'NONE') AS "paymentStatus"
         FROM "Order" o LEFT JOIN "Table" t ON t.id=o."tableId"
         WHERE o."customerPhone"=$1 OR o."bookingId" IN (SELECT id FROM "Booking" WHERE "userId"=$2)
         ORDER BY o."createdAt" DESC, o.id DESC LIMIT 100`,
        [auth.session.phone, auth.session.userId]
      ),
    ]);
    return NextResponse.json({ bookings: bookings.rows, orders: orders.rows });
  } catch (e) {
    console.error('GET /api/customer/history failed', e);
    return NextResponse.json({ error: 'Failed to load history' }, { status: 500 });
  }
}
