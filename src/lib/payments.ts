import { pool } from '@/lib/db';
import { withTx } from '@/lib/booking/db';
import { createSession, validatePayment } from '@/lib/sslcommerz';
import { emitBookingUpdate } from '@/lib/realtime';
import { sendBookingConfirmation, sendOrderConfirmation } from '@/lib/booking/notifications';

/** Creates a PENDING payment row and an SSLCommerz session. Returns the hosted payment page URL. */
export async function startOnlinePayment(
  bookingId: number,
  amountBdt: number,
  cust: { name: string; phone: string },
  orderId?: number | null
): Promise<string> {
  const b = await pool.query(`SELECT token FROM "Booking" WHERE id=$1`, [bookingId]);
  const token = String(b.rows[0].token);
  const tranId = `BB${bookingId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const ins = await pool.query(
    `INSERT INTO "Payment" ("bookingId","orderId","gateway","method","amountBdt","status","gatewayTxnId","createdAt","updatedAt")
     VALUES ($1,$4,'SSLCOMMERZ','ONLINE',$2,'PENDING',$3,NOW(),NOW()) RETURNING id`,
    [bookingId, amountBdt, tranId, orderId ?? null]
  );
  try {
    return await createSession({ tranId, amountBdt, name: cust.name, phone: cust.phone, token });
  } catch (e) {
    await pool.query(`UPDATE "Payment" SET status='FAILED', "rawResponse"=$2, "updatedAt"=NOW() WHERE id=$1`, [ins.rows[0].id, JSON.stringify({ error: String(e) })]);
    throw e;
  }
}

/** Walk-in order payment: no booking hold is involved. */
export async function startOnlinePaymentForOrder(
  orderId: number,
  amountBdt: number,
  cust: { name: string; phone: string; token: string; email?: string | null }
): Promise<string> {
  const tranId = `WO${orderId}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const ins = await pool.query(
    `INSERT INTO "Payment" ("orderId","gateway","method","amountBdt","status","gatewayTxnId","createdAt","updatedAt")
     VALUES ($1,'SSLCOMMERZ','ONLINE',$2,'PENDING',$3,NOW(),NOW()) RETURNING id`,
    [orderId, amountBdt, tranId]
  );
  try {
    return await createSession({
      tranId,
      amountBdt,
      name: cust.name,
      phone: cust.phone,
      token: cust.token,
      email: cust.email,
      productName: `Order ${cust.token}`,
    });
  } catch (e) {
    await pool.query(`UPDATE "Payment" SET status='FAILED', "rawResponse"=$2, "updatedAt"=NOW() WHERE id=$1`, [ins.rows[0].id, JSON.stringify({ error: String(e) })]);
    throw e;
  }
}

export type Outcome = {
  state: 'PAID' | 'ALREADY_PAID' | 'FAILED' | 'NOT_FOUND';
  token: string | null;
  refundNeeded?: boolean;
  kind?: 'BOOKING' | 'ORDER';
  orderId?: number;
};

/** Marks a payment PAID. Safe to call many times (IPN + success redirect). */
export async function settlePaid(tranId: string, raw: unknown): Promise<Outcome> {
  const r = await withTx(async (c) => {
    const p = await c.query(
      `SELECT p.id, p.status, p."bookingId", p."orderId", b.token AS "bookingToken", o.token AS "orderToken",
              b.status AS "bstatus", b."tableId", b."slotId", to_char(b.date,'YYYY-MM-DD') AS dstr,
              o.status AS "ostatus"
       FROM "Payment" p
       LEFT JOIN "Booking" b ON b.id=p."bookingId"
       LEFT JOIN "Order" o ON o.id=p."orderId"
       WHERE p."gatewayTxnId"=$1 FOR UPDATE OF p`,
      [tranId]
    );
    if (!p.rowCount) return { state: 'NOT_FOUND' as const, token: null, kind: 'BOOKING' as const };
    const row = p.rows[0];
    const isBooking = !!row.bookingId;
    // Booking redirects must go to /booking even when the payment also has an orderId.
    const token = String(isBooking ? row.bookingToken : (row.orderToken || row.bookingToken || ''));
    const kind: 'BOOKING' | 'ORDER' = isBooking ? 'BOOKING' : 'ORDER';
    if (row.status === 'PAID') return { state: 'ALREADY_PAID' as const, token, kind };

    // Walk-in order payment (no booking).
    if (!isBooking && row.orderId) {
      const refundNeeded = String(row.ostatus) === 'CANCELLED';
      await c.query(
        `UPDATE "Payment" SET status='PAID', "rawResponse"=$2, "updatedAt"=NOW() WHERE id=$1`,
        [row.id, JSON.stringify({ gateway: raw, refundNeeded })]
      );
      await c.query(`UPDATE "Order" SET status='PREPARING', "updatedAt"=NOW() WHERE id=$1 AND status='NEW'`, [row.orderId]);
      return { state: 'PAID' as const, token, kind: 'ORDER' as const, orderId: Number(row.orderId), refundNeeded };
    }

    // Booking payment (may also carry the pre-order's orderId).
    let refundNeeded = false;
    let confirmed = false;
    if (row.bstatus === 'HELD') {
      await c.query(`UPDATE "Booking" SET status='CONFIRMED', "holdExpiresAt"=NULL, "updatedAt"=NOW() WHERE id=$1`, [row.bookingId]);
      confirmed = true;
    } else if (row.bstatus === 'CANCELLED') {
      // The 10 minute hold expired before the money arrived: re-confirm only if nobody else took the table.
      await c.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`${row.tableId}:${row.dstr}:${row.slotId}`]);
      const clash = await c.query(
        `SELECT 1 FROM "Booking" WHERE "tableId"=$1 AND date::date=$2::date AND "slotId"=$3 AND id<>$4
         AND (status IN ('CONFIRMED','COMPLETED') OR (status='HELD' AND ("holdExpiresAt" IS NULL OR "holdExpiresAt" > NOW()))) LIMIT 1`,
        [row.tableId, row.dstr, row.slotId, row.bookingId]
      );
      const orderCancelled = !!row.orderId && String(row.ostatus) === 'CANCELLED';
      if (clash.rowCount || orderCancelled) refundNeeded = true;
      else {
        await c.query(`UPDATE "Booking" SET status='CONFIRMED', "holdExpiresAt"=NULL, "updatedAt"=NOW() WHERE id=$1`, [row.bookingId]);
        confirmed = true;
      }
    } else {
      confirmed = row.bstatus === 'CONFIRMED';
    }

    if (confirmed && row.orderId) {
      // A paid pre-order goes straight to the kitchen queue.
      await c.query(`UPDATE "Order" SET status='PREPARING', "updatedAt"=NOW() WHERE id=$1 AND status='NEW'`, [row.orderId]);
    }
    await c.query(`UPDATE "Payment" SET status='PAID', "rawResponse"=$2, "updatedAt"=NOW() WHERE id=$1`, [row.id, JSON.stringify({ gateway: raw, refundNeeded })]);
    return { state: 'PAID' as const, token, refundNeeded, confirmed, kind: 'BOOKING' as const, bookingId: Number(row.bookingId), tableId: Number(row.tableId), slotId: Number(row.slotId), dstr: String(row.dstr) };
  });

  if (r.state === 'PAID' && 'kind' in r && r.kind === 'ORDER' && 'orderId' in r) {
    sendOrderConfirmation(Number(r.orderId)).catch((e) => console.error('Confirmation after order payment failed', e));
  } else if (r.state === 'PAID' && 'confirmed' in r && r.confirmed) {
    emitBookingUpdate({ type: 'booking.updated', date: String(r.dstr), slotId: Number(r.slotId), tableId: Number(r.tableId), status: 'CONFIRMED', bookingId: Number(r.bookingId), token: String(r.token) });
    sendBookingConfirmation(Number(r.bookingId)).catch((e) => console.error('Confirmation SMS after payment failed', e));
  }
  return { state: r.state, token: r.token, refundNeeded: 'refundNeeded' in r ? r.refundNeeded : undefined, kind: 'kind' in r ? r.kind : undefined };
}

/** Failed / cancelled payments only mark the attempt. */
export async function markFailed(tranId: string, raw: unknown): Promise<string | null> {
  await pool.query(`UPDATE "Payment" SET status='FAILED', "rawResponse"=$2, "updatedAt"=NOW() WHERE "gatewayTxnId"=$1 AND status='PENDING'`, [tranId, JSON.stringify(raw ?? {})]);
  return tokenForTran(tranId);
}

export async function tokenForTran(tranId: string): Promise<string | null> {
  const r = await pool.query(
    `SELECT COALESCE(b.token, o.token) AS token FROM "Payment" p
     LEFT JOIN "Booking" b ON b.id=p."bookingId"
     LEFT JOIN "Order" o ON o.id=p."orderId"
     WHERE p."gatewayTxnId"=$1 LIMIT 1`,
    [tranId]
  );
  return r.rowCount && r.rows[0].token ? String(r.rows[0].token) : null;
}

/** Never trust the browser or IPN fields: ask SSLCommerz, then check transaction id, currency and amount. */
export async function verifyAndSettle(valId: string, tranId: string): Promise<Outcome> {
  const pay = await pool.query(`SELECT "amountBdt" FROM "Payment" WHERE "gatewayTxnId"=$1`, [tranId]);
  if (!pay.rowCount) return { state: 'NOT_FOUND', token: null };
  const v = await validatePayment(valId);
  const okStatus = v.status === 'VALID' || v.status === 'VALIDATED';
  const okTran = v.tran_id === tranId;
  const okCurrency = String(v.currency_type || '').toUpperCase() === 'BDT';
  const okAmount = Math.abs(Number(v.amount) - Number(pay.rows[0].amountBdt)) < 0.01;
  if (!okStatus || !okTran || !okCurrency || !okAmount) {
    console.warn('SSLCommerz validation rejected', { tranId, status: v.status, okTran, okCurrency, okAmount });
    return { state: 'FAILED', token: await markFailed(tranId, v) };
  }
  return settlePaid(tranId, v);
}
