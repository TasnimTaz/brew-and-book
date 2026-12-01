import { PoolClient } from 'pg';
import { refundPoints } from '@/lib/loyalty';

type CancelOptions = { from?: string[] };

export type CancelledBooking = {
  id: number;
  token: string;
  userId: number;
  tableId: number;
  slotId: number;
  date: Date;
  dstr: string;
  status: 'CANCELLED';
};

/**
 * Cancels a booking and unwinds everything created with it:
 * kitchen orders, redeemed loyalty points and consumed coupons.
 * Must run inside the same transaction as the caller.
 */
export async function cancelBookingCascade(
  client: PoolClient,
  bookingId: number,
  options: CancelOptions = {}
): Promise<CancelledBooking | null> {
  const res = await client.query(
    `SELECT id, token, "userId", status, date, "tableId", "slotId", to_char(date,'YYYY-MM-DD') AS dstr
     FROM "Booking" WHERE id=$1 FOR UPDATE`,
    [bookingId]
  );
  if (!res.rowCount) return null;

  const b = res.rows[0];
  const allowed = options.from || ['HELD', 'CONFIRMED'];
  if (!allowed.includes(String(b.status))) return null;

  const orders = await client.query(
    `SELECT id, "couponCode", "loyaltySpent" FROM "Order"
     WHERE "bookingId"=$1 AND status NOT IN ('SERVED','CANCELLED') FOR UPDATE`,
    [bookingId]
  );
  for (const o of orders.rows) {
    await client.query(`UPDATE "Order" SET status='CANCELLED', "updatedAt"=NOW() WHERE id=$1`, [o.id]);
    if (Number(o.loyaltySpent) > 0) {
      await refundPoints(client, Number(b.userId), Number(o.loyaltySpent));
    }
    if (o.couponCode) {
      await client.query(
        `UPDATE "Coupon" SET "usedCount"=GREATEST(0,"usedCount"-1), "updatedAt"=NOW()
         WHERE UPPER(code)=UPPER($1)`,
        [o.couponCode]
      );
    }
  }

  await client.query(
    `UPDATE "Booking" SET status='CANCELLED', "holdExpiresAt"=NULL, "updatedAt"=NOW() WHERE id=$1`,
    [bookingId]
  );

  return {
    id: Number(b.id),
    token: String(b.token),
    userId: Number(b.userId),
    tableId: Number(b.tableId),
    slotId: Number(b.slotId),
    date: b.date as Date,
    dstr: String(b.dstr),
    status: 'CANCELLED',
  };
}
