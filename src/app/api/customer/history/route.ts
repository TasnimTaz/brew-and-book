import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireCustomer } from '@/lib/customer-auth';

const NO_STORE = { 'Cache-Control': 'private, no-store, max-age=0' };
const denied = (response: NextResponse) => {
  response.headers.set('Cache-Control', NO_STORE['Cache-Control']);
  return response;
};

export async function GET(request: NextRequest) {
  const auth = requireCustomer(request);
  if ('denied' in auth) return denied(auth.denied);
  try {
    const [bookings, orders] = await Promise.all([
      pool.query(
        `SELECT b.id, b.token, b.status, to_char(b.date,'YYYY-MM-DD') AS date, b.guests,
                t.code AS "tableCode", s.label AS "slotLabel",
                COALESCE((SELECT SUM(oi.quantity * oi."unitPriceBdt") FROM "Order" o JOIN "OrderItem" oi ON oi."orderId"=o.id WHERE o."bookingId"=b.id),0)::int AS "totalBdt"
         FROM "Booking" b JOIN "Table" t ON t.id=b."tableId" JOIN "TimeSlot" s ON s.id=b."slotId"
         WHERE b."userId"=$1 AND b."customerHiddenAt" IS NULL
         ORDER BY b.date DESC, b.id DESC LIMIT 100`,
        [auth.session.userId]
      ),
      pool.query(
        `SELECT o.id, o.token, o.kind, o.status, o."paymentMethod", o."totalBdt", o."discountBdt",
                to_char(o."createdAt",'YYYY-MM-DD HH24:MI') AS "createdAt",
                t.code AS "tableCode", o.guests,
                COALESCE((SELECT p.status FROM "Payment" p WHERE p."orderId"=o.id ORDER BY p.id DESC LIMIT 1),'NONE') AS "paymentStatus"
         FROM "Order" o LEFT JOIN "Table" t ON t.id=o."tableId"
         WHERE (o."customerPhone"=$1 OR o."bookingId" IN (SELECT id FROM "Booking" WHERE "userId"=$2))
           AND o."customerHiddenAt" IS NULL
         ORDER BY o."createdAt" DESC, o.id DESC LIMIT 100`,
        [auth.session.phone, auth.session.userId]
      ),
    ]);
    return NextResponse.json({ bookings: bookings.rows, orders: orders.rows }, { headers: NO_STORE });
  } catch (e) {
    console.error('GET /api/customer/history failed', e);
    return NextResponse.json({ error: 'Failed to load history' }, { status: 500, headers: NO_STORE });
  }
}

/**
 * Soft-removes a history item from the customer's account.
 * The row stays in the database so admin, payments, and refunds keep the full trail.
 * Admin can still hard-delete it from the staff console.
 */
export async function DELETE(request: NextRequest) {
  const auth = requireCustomer(request);
  if ('denied' in auth) return denied(auth.denied);
  try {
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get('kind');
    const token = searchParams.get('token');
    if (!token || (kind !== 'booking' && kind !== 'order')) {
      return NextResponse.json({ error: 'Invalid history item' }, { status: 400, headers: NO_STORE });
    }

    if (kind === 'booking') {
      const r = await pool.query(
        `UPDATE "Booking" SET "customerHiddenAt"=NOW(), "updatedAt"=NOW()
         WHERE token=$1 AND "userId"=$2 AND "customerHiddenAt" IS NULL
         RETURNING id`,
        [token, auth.session.userId]
      );
      if (!r.rowCount) return NextResponse.json({ error: 'History item not found' }, { status: 404, headers: NO_STORE });
    } else {
      const r = await pool.query(
        `UPDATE "Order" SET "customerHiddenAt"=NOW(), "updatedAt"=NOW()
         WHERE token=$1
           AND ("customerPhone"=$2 OR "bookingId" IN (SELECT id FROM "Booking" WHERE "userId"=$3))
           AND "customerHiddenAt" IS NULL
         RETURNING id`,
        [token, auth.session.phone, auth.session.userId]
      );
      if (!r.rowCount) return NextResponse.json({ error: 'History item not found' }, { status: 404, headers: NO_STORE });
    }

    return NextResponse.json({ ok: true, hidden: true }, { headers: NO_STORE });
  } catch (e) {
    console.error('DELETE /api/customer/history failed', e);
    return NextResponse.json({ error: 'Failed to remove history item' }, { status: 500, headers: NO_STORE });
  }
}
