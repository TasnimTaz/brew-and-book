import { NextRequest, NextResponse } from 'next/server';
import { withTx, releaseExpiredHolds } from '@/lib/booking/db';
import { normalizeBdPhone, signPayload } from '@/lib/booking/utils';
import { emitBookingUpdate } from '@/lib/realtime';

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    await releaseExpiredHolds().catch(() => {});
    const { token } = await params;
    const body = await request.json().catch(() => ({}));
    const normalized = normalizeBdPhone(String(body.phone || ''));
    const newDate = String(body.date || '').slice(0, 10);
    const newSlotId = Number(body.slotId);
    if (!normalized) return NextResponse.json({ error: 'Phone number required' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate) || !Number.isInteger(newSlotId)) {
      return NextResponse.json({ error: 'New date and slot are required' }, { status: 400 });
    }

    const todayBd = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
    const maxBd = new Date(Date.now() + 6 * 3600_000 + 60 * 86400_000).toISOString().slice(0, 10);
    if (newDate < todayBd) return NextResponse.json({ error: 'You cannot reschedule to a past date' }, { status: 400 });
    if (newDate > maxBd) return NextResponse.json({ error: 'Bookings open up to 60 days ahead' }, { status: 400 });

    const result = await withTx(async (client) => {
      const res = await client.query(
        `SELECT b.id, b.serial, b.status, b.date, b."tableId", b."slotId", b.guests, b.token, s.start, s.label AS "oldSlotLabel", u.phone, t.code AS "tableCode", t.seats, t.active
         FROM "Booking" b
         JOIN "TimeSlot" s ON s.id=b."slotId"
         JOIN "User" u ON u.id=b."userId"
         JOIN "Table" t ON t.id=b."tableId"
         WHERE b.token=$1 LIMIT 1 FOR UPDATE`,
        [token]
      );
      if (!res.rowCount) throw Object.assign(new Error('Booking not found'), { status: 404 });
      const b = res.rows[0];
      if (b.phone !== normalized) throw Object.assign(new Error('Phone does not match booking'), { status: 403 });
      if (!['CONFIRMED', 'HELD'].includes(b.status)) throw Object.assign(new Error(`Booking is ${String(b.status).toLowerCase()} and cannot be rescheduled`), { status: 400 });
      if (!b.active) throw Object.assign(new Error('This table is no longer available'), { status: 400 });

      const oldDate = new Date(b.date).toISOString().slice(0, 10);
      const oldSlotStart = new Date(`${oldDate}T${b.start}:00+06:00`);
      if (oldSlotStart.getTime() - Date.now() < 2 * 60 * 60 * 1000) {
        throw Object.assign(new Error('Rescheduling is allowed up to 2 hours before the current slot.'), { status: 400 });
      }
      if (oldDate === newDate && Number(b.slotId) === newSlotId) {
        throw Object.assign(new Error('Please choose a different date or time slot.'), { status: 400 });
      }

      const slotRes = await client.query(`SELECT id, label, start, "end", active FROM "TimeSlot" WHERE id=$1`, [newSlotId]);
      if (!slotRes.rowCount || !slotRes.rows[0].active) throw Object.assign(new Error('Invalid time slot'), { status: 400 });
      const newSlot = slotRes.rows[0];
      const newSlotStart = new Date(`${newDate}T${newSlot.start}:00+06:00`);
      if (newSlotStart.getTime() <= Date.now()) {
        throw Object.assign(new Error('This time slot has already started. Please choose a later slot.'), { status: 400 });
      }

      // Lock both slot keys in stable order to avoid deadlocks.
      const keys = [`${b.tableId}:${oldDate}:${b.slotId}`, `${b.tableId}:${newDate}:${newSlotId}`].sort();
      for (const k of keys) await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [k]);

      const conflict = await client.query(
        `SELECT id FROM "Booking" WHERE "tableId"=$1 AND date::date=$2::date AND "slotId"=$3 AND id<>$4
         AND (status IN ('CONFIRMED','COMPLETED') OR (status='HELD' AND ("holdExpiresAt" IS NULL OR "holdExpiresAt" > NOW())))
         LIMIT 1 FOR UPDATE`,
        [b.tableId, newDate, newSlotId, b.id]
      );
      if (conflict.rowCount) throw Object.assign(new Error('This table is not available for the selected slot. Please choose another time.'), { status: 409 });

      // Keep the QR payload in sync with the new slot. The public token stays stable
      // so existing links and payment references keep working.
      const qrBase = JSON.stringify({ token: b.token, table: b.tableCode, date: newDate, slotId: newSlotId, serial: Number(b.serial) });
      const qrPayload = JSON.stringify({ ...JSON.parse(qrBase), sig: signPayload(qrBase) });
      await client.query(
        `UPDATE "Booking" SET date=$2::date, "slotId"=$3, "qrPayload"=$4, "updatedAt"=NOW() WHERE id=$1`,
        [b.id, newDate, newSlotId, qrPayload]
      );

      return {
        bookingId: b.id, token: b.token, tableId: Number(b.tableId), tableCode: b.tableCode,
        oldDate, oldSlotId: Number(b.slotId), newDate, newSlotId, newSlotLabel: newSlot.label, status: b.status,
      };
    });

    emitBookingUpdate({ type: 'booking.updated', date: result.oldDate, slotId: result.oldSlotId, tableId: result.tableId, status: 'RESCHEDULED', bookingId: result.bookingId, token: result.token });
    emitBookingUpdate({ type: 'booking.updated', date: result.newDate, slotId: result.newSlotId, tableId: result.tableId, status: result.status, bookingId: result.bookingId, token: result.token });

    return NextResponse.json({ ok: true, booking: { token: result.token, tableCode: result.tableCode, date: result.newDate, slotId: result.newSlotId, slotLabel: result.newSlotLabel, status: result.status } });
  } catch (e: unknown) {
    console.error('POST /api/bookings/[token]/reschedule failed', e);
    const err = e as { message?: string; status?: number; code?: string };
    if (err.code === '23505') return NextResponse.json({ error: 'This table was just booked for the selected slot. Please choose another time.' }, { status: 409 });
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to reschedule booking' }, { status: err?.status || 500 });
  }
}
