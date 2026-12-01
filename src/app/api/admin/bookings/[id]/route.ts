import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';
import { emitBookingUpdate } from '@/lib/realtime';
import { withTx } from '@/lib/booking/db';
import { cancelBookingCascade } from '@/lib/booking/cancel';
import { earnPoints, pointsForAmount } from '@/lib/loyalty';

const ACTIONS: Record<string, { from: string[]; to: string }> = {
  complete: { from: ['CONFIRMED'], to: 'COMPLETED' }, // guest checked in
  no_show: { from: ['CONFIRMED'], to: 'NO_SHOW' },
  cancel: { from: ['CONFIRMED', 'HELD'], to: 'CANCELLED' },
};

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const bookingId = Number(id);
    const { action } = await request.json();
    const rule = ACTIONS[String(action)];
    if (!Number.isInteger(bookingId) || !rule) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

    let b: { id: number; token: string; userId: number; tableId: number; slotId: number; dstr: string };
    if (rule.to === 'CANCELLED') {
      const cancelled = await withTx((c) => cancelBookingCascade(c, bookingId, { from: rule.from }));
      if (!cancelled) return NextResponse.json({ error: `This booking cannot be changed (it must be ${rule.from.join(' or ').toLowerCase()})` }, { status: 409 });
      b = cancelled;
    } else {
      const res = await pool.query(
        `UPDATE "Booking" SET status=$2, "holdExpiresAt"=NULL, "updatedAt"=NOW()
         WHERE id=$1 AND status = ANY($3::text[])
         RETURNING id, token, "userId", "tableId", "slotId", to_char(date,'YYYY-MM-DD') AS dstr`,
        [bookingId, rule.to, rule.from]
      );
      if (!res.rowCount) return NextResponse.json({ error: `This booking cannot be changed (it must be ${rule.from.join(' or ').toLowerCase()})` }, { status: 409 });
      b = res.rows[0];
    }

    // Award points per order and record them on the order, so SERVED cannot award twice.
    if (rule.to === 'COMPLETED' && Number(b.userId) > 0) {
      await withTx(async (c) => {
        const orders = await c.query(
          `SELECT id, "totalBdt", "loyaltyEarned", status FROM "Order"
           WHERE "bookingId"=$1 FOR UPDATE`,
          [bookingId]
        );
        for (const o of orders.rows) {
          if (String(o.status) === 'CANCELLED') continue;
          const target = pointsForAmount(Number(o.totalBdt));
          const credited = Math.max(0, Number(o.loyaltyEarned) || 0);
          const extra = await earnPoints(c, Number(b.userId), Number(o.totalBdt), credited);
          const recorded = Math.max(credited, target);
          if (extra > 0 || credited !== recorded) {
            await c.query(`UPDATE "Order" SET "loyaltyEarned"=$2, "updatedAt"=NOW() WHERE id=$1`, [o.id, recorded]);
          }
        }
      });
    }

    emitBookingUpdate({ type: 'booking.updated', date: b.dstr, slotId: b.slotId, tableId: b.tableId, status: rule.to, bookingId: b.id, token: b.token });
    return NextResponse.json({ ok: true, status: rule.to });
  } catch (e) {
    console.error('PATCH /api/admin/bookings/[id] failed', e);
    return NextResponse.json({ error: 'Failed to update booking' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const client = await pool.connect();
  try {
    const { id } = await params;
    const bookingId = Number(id);
    if (!Number.isInteger(bookingId)) return NextResponse.json({ error: 'Invalid booking id' }, { status: 400 });
    await client.query('BEGIN');
    const res = await client.query(
      `SELECT id, token, "tableId", "slotId", to_char(date,'YYYY-MM-DD') AS dstr FROM "Booking" WHERE id=$1 FOR UPDATE`,
      [bookingId]
    );
    if (!res.rowCount) { await client.query('ROLLBACK'); return NextResponse.json({ error: 'Booking not found' }, { status: 404 }); }
    const b = res.rows[0];
    await client.query(`DELETE FROM "Payment" WHERE "bookingId"=$1`, [bookingId]);
    await client.query(`DELETE FROM "OrderItem" WHERE "orderId" IN (SELECT id FROM "Order" WHERE "bookingId"=$1)`, [bookingId]);
    await client.query(`DELETE FROM "Order" WHERE "bookingId"=$1`, [bookingId]);
    await client.query(`DELETE FROM "Booking" WHERE id=$1`, [bookingId]);
    await client.query('COMMIT');
    emitBookingUpdate({ type: 'booking.updated', date: b.dstr, slotId: b.slotId, tableId: b.tableId, status: 'DELETED', bookingId: b.id, token: b.token });
    return NextResponse.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('DELETE /api/admin/bookings/[id] failed', e);
    return NextResponse.json({ error: 'Failed to delete booking' }, { status: 500 });
  } finally {
    client.release();
  }
}
