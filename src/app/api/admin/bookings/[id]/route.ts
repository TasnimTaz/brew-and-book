import { NextRequest, NextResponse } from 'next/server';
import { pool } from '@/lib/db';
import { requireAdmin } from '@/lib/admin-auth';
import { emitBookingUpdate } from '@/lib/realtime';
import { withTx } from '@/lib/booking/db';
import { earnPoints } from '@/lib/loyalty';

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

    const res = await pool.query(
      `UPDATE "Booking" SET status=$2, "holdExpiresAt"=NULL, "updatedAt"=NOW()
       WHERE id=$1 AND status = ANY($3::"BookingStatus"[])
       RETURNING id, token, "tableId", "slotId", to_char(date,'YYYY-MM-DD') AS dstr`,
      [bookingId, rule.to, rule.from]
    );
    if (!res.rowCount) return NextResponse.json({ error: `This booking cannot be changed (it must be ${rule.from.join(' or ').toLowerCase()})` }, { status: 409 });
    const b = res.rows[0];

    if (rule.to === 'COMPLETED') {
      const info = await pool.query(
        `SELECT b."userId" AS "userId", COALESCE(SUM(o."totalBdt"),0)::int AS total
         FROM "Booking" b LEFT JOIN "Order" o ON o."bookingId"=b.id
         WHERE b.id=$1 GROUP BY b."userId" LIMIT 1`,
        [bookingId]
      );
      if (info.rowCount && Number(info.rows[0].total) > 0) {
        await withTx(async (c) => { await earnPoints(c, Number(info.rows[0].userId), Number(info.rows[0].total)); });
      }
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
