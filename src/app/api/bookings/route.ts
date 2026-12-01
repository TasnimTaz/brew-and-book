import { NextRequest, NextResponse } from 'next/server';
import { withTx, releaseExpiredHolds } from '@/lib/booking/db';
import { cancelBookingCascade } from '@/lib/booking/cancel';
import { normalizeBdPhone, verifySignedPayload, bookingToken, signPayload, maskPhone } from '@/lib/booking/utils';
import QRCode from 'qrcode';
import { emitBookingUpdate } from '@/lib/realtime';
import { sslEnabled, depositBdtAsync } from '@/lib/sslcommerz';
import { startOnlinePayment } from '@/lib/payments';
import { sendBookingConfirmation } from '@/lib/booking/notifications';
import { subtotalOf } from '@/lib/pricing';
import { calculateCouponDiscount, consumeCoupon } from '@/lib/coupons';
import { redeemPoints } from '@/lib/loyalty';

export async function POST(request: NextRequest) {
  try {
    await releaseExpiredHolds().catch(() => {});
    const body = await request.json();
    const { tableId, slotId, date, guests, name, phone, email, note, cart, verification, paymentMethod, couponCode, loyaltyPoints } = body;

    const normalizedPhone = normalizeBdPhone(String(phone || ''));
    const normalizedEmail = typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? email.trim().toLowerCase().slice(0, 200) : null;
    if (!tableId || !slotId || !date || !guests || !name || !normalizedPhone) {
      return NextResponse.json({ error: 'Missing required booking fields' }, { status: 400 });
    }
    if (!verification || verification.phone !== normalizedPhone || Number(verification.exp) < Date.now() ||
      !verifySignedPayload(`${verification.phone}:${verification.exp}`, String(verification.sig || ''))) {
      return NextResponse.json({ error: 'Phone verification required. Please verify OTP.' }, { status: 401 });
    }

    const guestsN = Number(guests);
    const tableIdN = Number(tableId);
    const slotIdN = Number(slotId);
    const cleanName = String(name).trim();
    if (!Number.isInteger(guestsN) || guestsN < 1 || guestsN > 20) return NextResponse.json({ error: 'Guests must be a whole number between 1 and 20' }, { status: 400 });
    if (!Number.isInteger(tableIdN) || !Number.isInteger(slotIdN)) return NextResponse.json({ error: 'Invalid table or slot' }, { status: 400 });
    if (cleanName.length < 2) return NextResponse.json({ error: 'Please enter your name' }, { status: 400 });

    const online = String(paymentMethod || '').toUpperCase() === 'ONLINE';
    if (online && !sslEnabled()) return NextResponse.json({ error: 'Online payment is not available right now. Please choose Pay at shop.' }, { status: 400 });

    const bookingDate = String(date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bookingDate) || Number.isNaN(Date.parse(`${bookingDate}T00:00:00+06:00`))) {
      return NextResponse.json({ error: 'Invalid booking date' }, { status: 400 });
    }
    const todayBd = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
    const maxBd = new Date(Date.now() + 6 * 3600_000 + 60 * 86400_000).toISOString().slice(0, 10);
    if (bookingDate < todayBd) return NextResponse.json({ error: 'You cannot book a past date' }, { status: 400 });
    if (bookingDate > maxBd) return NextResponse.json({ error: 'Bookings open up to 60 days ahead' }, { status: 400 });
    let preorderOrderId: number | null = null;
    const booking = await withTx(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${tableIdN}:${bookingDate}:${slotIdN}`]);
      // Second lock (always taken after the first) so two tables booked at the same moment never get the same serial number
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`serial:${bookingDate}`]);
      await client.query(`UPDATE "Booking" SET status='CANCELLED', "updatedAt"=NOW() WHERE status='HELD' AND "holdExpiresAt" <= NOW()`);

      const tableRes = await client.query(`SELECT id, code, seats, active FROM "Table" WHERE id=$1 FOR UPDATE`, [tableIdN]);
      if (!tableRes.rowCount) throw Object.assign(new Error('Table not found'), { status: 404 });
      const table = tableRes.rows[0];
      if (!table.active) throw Object.assign(new Error('Table is not available'), { status: 400 });
      if (guestsN > Number(table.seats)) throw Object.assign(new Error(`This table allows up to ${table.seats} guests`), { status: 400 });

      const slotRes = await client.query(`SELECT id, label, start, "end" FROM "TimeSlot" WHERE id=$1 AND active=true`, [slotIdN]);
      if (!slotRes.rowCount) throw Object.assign(new Error('Invalid time slot'), { status: 400 });
      const slot = slotRes.rows[0];
      if (new Date(`${bookingDate}T${slot.start}:00+06:00`).getTime() <= Date.now()) {
        throw Object.assign(new Error('This time slot has already started. Please choose a later slot.'), { status: 400 });
      }

      const conflict = await client.query(
        `SELECT id, status FROM "Booking" WHERE "tableId"=$1 AND date::date=$2::date AND "slotId"=$3
         AND (status IN ('CONFIRMED','COMPLETED') OR (status='HELD' AND ("holdExpiresAt" IS NULL OR "holdExpiresAt" > NOW())))
         LIMIT 1 FOR UPDATE`,
        [tableIdN, bookingDate, slotIdN]
      );
      if (conflict.rowCount) throw Object.assign(new Error('This table was just booked for the selected slot. Please choose another table.'), { status: 409 });

      const userRes = await client.query(`SELECT id, email FROM "User" WHERE phone=$1`, [normalizedPhone]);
      let userId: number;
      if (userRes.rowCount) {
        userId = userRes.rows[0].id;
        const nextEmail = normalizedEmail || userRes.rows[0].email || null;
        await client.query(`UPDATE "User" SET name=$1, email=$2, "updatedAt"=NOW() WHERE id=$3`, [cleanName.slice(0, 120), nextEmail, userId]);
      } else {
        const ins = await client.query(
          `INSERT INTO "User" ("name","phone","email","role","createdAt","updatedAt") VALUES ($1,$2,$3,'CUSTOMER',NOW(),NOW()) RETURNING id`,
          [cleanName.slice(0, 120), normalizedPhone, normalizedEmail]
        );
        userId = ins.rows[0].id;
      }

      const activeRes = await client.query(
        `SELECT COUNT(*)::int AS n FROM "Booking" WHERE "userId"=$1 AND status='CONFIRMED' AND date::date >= CURRENT_DATE`, [userId]
      );
      if (activeRes.rows[0].n >= 5) throw Object.assign(new Error('You already have 5 upcoming bookings. Please cancel one first.'), { status: 429 });

      const heldRes = await client.query(
        `SELECT COUNT(*)::int AS n FROM "Booking" WHERE "userId"=$1 AND status='HELD' AND "holdExpiresAt" > NOW()`, [userId]
      );
      if (heldRes.rows[0].n >= 2) throw Object.assign(new Error('You already have bookings waiting for payment. Please finish or wait for them to expire.'), { status: 429 });

      const serialRes = await client.query(
        `SELECT COALESCE(MAX(serial),0)+1 AS serial FROM "Booking" WHERE date::date=$1::date`,
        [bookingDate]
      );
      const serial = Number(serialRes.rows[0].serial);

      const holdExpiresAt = new Date(Date.now() + 10 * 60_000);
      const token = bookingToken(table.code, bookingDate, serial);
      const qrBase = JSON.stringify({ token, table: table.code, date: bookingDate, slotId: Number(slotId), serial });
      const qrPayload = JSON.stringify({ ...JSON.parse(qrBase), sig: signPayload(qrBase) });

      const bRes = await client.query(
        `INSERT INTO "Booking" ("token","serial","tableId","userId","date","slotId","guests","status","note","holdExpiresAt","qrPayload","createdAt","updatedAt")
         VALUES ($1,$2,$3,$4,$5::date,$6,$7,$11,$8,$9,$10,NOW(),NOW()) RETURNING *`,
        [token, serial, tableIdN, userId, bookingDate, slotIdN, guestsN, note ? String(note).slice(0, 500) : null, holdExpiresAt, qrPayload, online ? 'HELD' : 'CONFIRMED']
      );
      const bookingRow = bRes.rows[0];

      const validItems: Array<{menuItemId:number;quantity:number;unitPriceBdt:number;options:unknown;name:string;nameBn:string|null}> = [];
      for (const c of (Array.isArray(cart) ? cart : [])) {
        const menuItemId = Number(c.menuItemId);
        const qty = Math.max(1, Math.min(20, Number(c.quantity || 1)));
        if (!menuItemId) continue;
        const mRes = await client.query(`SELECT id, name, "nameBn", "priceBdt", available FROM "MenuItem" WHERE id=$1`, [menuItemId]);
        if (!mRes.rowCount || !mRes.rows[0].available) continue;
        const mi = mRes.rows[0];
        validItems.push({ menuItemId: Number(mi.id), quantity: qty, unitPriceBdt: Number(mi.priceBdt), options: c.selectedOptions || null, name: mi.name, nameBn: mi.nameBn });
      }

      const subtotalBdt = subtotalOf(validItems);
      const coupon = await calculateCouponDiscount(client, couponCode, subtotalBdt);
      const loyaltyUsed = await redeemPoints(client, userId, Number(loyaltyPoints || 0), Math.max(0, subtotalBdt - coupon.discountBdt));
      const discountBdt = coupon.discountBdt + loyaltyUsed;
      const orderTotalBdt = Math.max(0, subtotalBdt - discountBdt);

      if (validItems.length > 0) {
        const oRes = await client.query(
          `INSERT INTO "Order" ("token","kind","status","bookingId","tableId","guests","customerName","customerPhone","customerEmail","paymentMethod","couponCode","subtotalBdt","discountBdt","totalBdt","loyaltySpent","createdAt","updatedAt")
           VALUES ($1,'BOOKING','NEW',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW()) RETURNING id`,
          [bookingRow.token, bookingRow.id, bookingRow.tableId, guestsN, cleanName, normalizedPhone, normalizedEmail, online ? 'ONLINE' : 'PAY_AT_SHOP', coupon.code, subtotalBdt, discountBdt, orderTotalBdt, loyaltyUsed]
        );
        const orderId = Number(oRes.rows[0].id);
        preorderOrderId = orderId;
        for (const it of validItems) {
          await client.query(
            `INSERT INTO "OrderItem" ("orderId","menuItemId","quantity","unitPriceBdt","options","createdAt","updatedAt") VALUES ($1,$2,$3,$4,$5,NOW(),NOW())`,
            [orderId, it.menuItemId, it.quantity, it.unitPriceBdt, it.options ? JSON.stringify(it.options) : null]
          );
        }
        await consumeCoupon(client, coupon);
        if (!online) await client.query(
          `INSERT INTO "Payment" ("bookingId","orderId","gateway","method","amountBdt","status","createdAt","updatedAt") VALUES ($1,$2,'NONE','PAY_AT_SHOP',$3,'UNPAID',NOW(),NOW())`,
          [bookingRow.id, orderId, orderTotalBdt]
        );
      }

      return { booking: bookingRow, orderId: preorderOrderId, table, slot, userId, user: { name: cleanName, phone: normalizedPhone }, totalBdt: orderTotalBdt, subtotalBdt, discountBdt, couponCode: coupon.code, loyaltyUsed, items: validItems };
    });

    let paymentUrl: string | null = null;
    let paymentAmountBdt = 0;
    const zeroOnline = online && booking.items.length > 0 && booking.totalBdt <= 0;
    if (zeroOnline) {
      // Coupons/points covered the whole pre-order; confirm without calling the gateway.
      await withTx(async (c) => {
        await c.query(`UPDATE "Booking" SET status='CONFIRMED', "holdExpiresAt"=NULL, "updatedAt"=NOW() WHERE id=$1`, [booking.booking.id]);
        await c.query(
          `INSERT INTO "Payment" ("bookingId","orderId","gateway","method","amountBdt","status","createdAt","updatedAt")
           VALUES ($1,$2,'NONE','PAY_AT_SHOP',0,'PAID',NOW(),NOW())`,
          [booking.booking.id, booking.orderId]
        );
        if (booking.orderId) {
          await c.query(`UPDATE "Order" SET status='PREPARING', "updatedAt"=NOW() WHERE id=$1 AND status='NEW'`, [booking.orderId]);
        }
      });
    } else if (online) {
      paymentAmountBdt = booking.totalBdt > 0 ? booking.totalBdt : await depositBdtAsync();
      try {
        paymentUrl = await startOnlinePayment(booking.booking.id, paymentAmountBdt, { name: booking.user.name, phone: booking.user.phone }, booking.orderId);
      } catch (gwErr) {
        console.error('Could not start online payment', gwErr);
        await withTx(async (c) => {
          await cancelBookingCascade(c, Number(booking.booking.id), { from: ['HELD'] });
        });
        emitBookingUpdate({ type: 'booking.updated', date: bookingDate, slotId: slotIdN, tableId: tableIdN, status: 'CANCELLED', bookingId: booking.booking.id, token: booking.booking.token });
        return NextResponse.json({ error: 'The payment gateway is not reachable right now. Please try again or choose Pay at shop.' }, { status: 502 });
      }
    }

    const finalStatus = online && !zeroOnline ? 'HELD' : 'CONFIRMED';
    emitBookingUpdate({ type: 'booking.updated', date: String(date).slice(0,10), slotId: Number(slotId), tableId: Number(tableId), status: finalStatus, bookingId: booking.booking.id, token: booking.booking.token });
    if (!online || zeroOnline) {
      sendBookingConfirmation(Number(booking.booking.id)).catch((e) => console.error('Confirmation SMS after booking failed', e));
    }
    const qrDataUrl = await QRCode.toDataURL(booking.booking.qrPayload || booking.booking.token, { width: 320, margin: 1 });
    return NextResponse.json({
      ok: true,
      booking: {
        ...booking.booking,
        tableCode: booking.table.code,
        slotLabel: booking.slot.label,
        slotStart: booking.slot.start,
        slotEnd: booking.slot.end,
        customerName: booking.user.name,
        customerPhone: maskPhone(booking.user.phone),
        totalBdt: booking.totalBdt,
        subtotalBdt: booking.subtotalBdt,
        discountBdt: booking.discountBdt,
        couponCode: booking.couponCode,
        items: booking.items,
        qrDataUrl,
        paymentUrl,
        paymentAmountBdt,
      },
    }, { status: 201 });
  } catch (e: unknown) {
    console.error('POST /api/bookings failed', e);
    const err = e as { message?: string; status?: number; code?: string };
    if (err.code === '23505') {
      return NextResponse.json({ error: 'This table was just booked for the selected slot. Please choose another table.' }, { status: 409 });
    }
    // Only show messages we threw on purpose; hide raw database errors from customers
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to create booking' }, { status: err?.status || 500 });
  }
}
