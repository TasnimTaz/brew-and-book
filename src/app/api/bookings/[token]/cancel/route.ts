import { NextRequest, NextResponse } from 'next/server';
import { normalizeBdPhone } from '@/lib/booking/utils';
import { withTx, releaseExpiredHolds } from '@/lib/booking/db';
import { cancelBookingCascade } from '@/lib/booking/cancel';
import { emitBookingUpdate } from '@/lib/realtime';

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    await releaseExpiredHolds().catch(() => {});
    const { token } = await params;
    const { phone } = await request.json().catch(() => ({}));
    const normalized = normalizeBdPhone(String(phone || ''));
    if (!normalized) return NextResponse.json({ error: 'Phone number required' }, { status: 400 });

    const b = await withTx(async (client) => {
      const res = await client.query(
        `SELECT b.id, b.status, b.date, b."tableId", b."slotId", s.start, u.phone
         FROM "Booking" b JOIN "TimeSlot" s ON s.id=b."slotId" JOIN "User" u ON u.id=b."userId"
         WHERE b.token=$1 LIMIT 1 FOR UPDATE OF b`,
        [token]
      );
      if (!res.rowCount) throw Object.assign(new Error('Booking not found'), { status: 404 });
      const row = res.rows[0];
      if (row.phone !== normalized) throw Object.assign(new Error('Phone does not match booking'), { status: 403 });
      if (['CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(String(row.status))) {
        throw Object.assign(new Error(`Booking is already ${String(row.status).toLowerCase()}`), { status: 400 });
      }

      const slotStart = new Date(`${new Date(row.date).toISOString().slice(0, 10)}T${row.start}:00+06:00`);
      if (slotStart.getTime() - Date.now() < 2 * 60 * 60 * 1000) {
        throw Object.assign(new Error('Cancellation is allowed up to 2 hours before the slot.'), { status: 400 });
      }

      const cancelled = await cancelBookingCascade(client, Number(row.id), { from: ['HELD', 'CONFIRMED'] });
      if (!cancelled) throw Object.assign(new Error('Booking cannot be cancelled'), { status: 409 });
      return cancelled;
    });

    emitBookingUpdate({ type:'booking.updated', date: b.dstr, slotId: b.slotId, tableId: b.tableId, status:'CANCELLED', bookingId: b.id, token });
    return NextResponse.json({ ok: true, status: 'CANCELLED' });
  } catch (e) {
    const err = e as { message?: string; status?: number };
    console.error('POST /api/bookings/[token]/cancel failed', err);
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to cancel booking' }, { status: err?.status || 500 });
  }
}
