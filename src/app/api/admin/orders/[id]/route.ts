import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { withTx } from '@/lib/booking/db';
import { earnPoints, refundPoints } from '@/lib/loyalty';

const ACTIONS: Record<string, string> = {
  preparing: 'PREPARING',
  ready: 'READY',
  served: 'SERVED',
  cancel: 'CANCELLED',
};

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  try {
    const { id } = await params;
    const orderId = Number(id);
    const { action } = await request.json();
    const target = ACTIONS[String(action)];
    if (!Number.isInteger(orderId) || !target) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

    await withTx(async (client) => {
      const r = await client.query(
        `SELECT id, status, "totalBdt", "loyaltySpent", "loyaltyEarned", "couponCode", "customerPhone"
         FROM "Order" WHERE id=$1 FOR UPDATE`,
        [orderId]
      );
      if (!r.rowCount) throw Object.assign(new Error('Order not found'), { status: 404 });
      const order = r.rows[0];
      if (order.status === 'SERVED' || order.status === 'CANCELLED') {
        throw Object.assign(new Error('This order is already finished'), { status: 409 });
      }

      if (target === 'SERVED' && Number(order.loyaltyEarned) === 0) {
        const u = await client.query(`SELECT id FROM "User" WHERE phone=$1 LIMIT 1`, [order.customerPhone]);
        if (u.rowCount) {
          await earnPoints(client, Number(u.rows[0].id), Number(order.totalBdt), Number(order.loyaltyEarned));
          await client.query(`UPDATE "Order" SET "loyaltyEarned"=$2 WHERE id=$1`, [orderId, Math.floor(Number(order.totalBdt) / 100)]);
        }
      }
      if (target === 'CANCELLED') {
        const u = await client.query(`SELECT id FROM "User" WHERE phone=$1 LIMIT 1`, [order.customerPhone]);
        if (u.rowCount) await refundPoints(client, Number(u.rows[0].id), Number(order.loyaltySpent));
        if (order.couponCode) {
          await client.query(
            `UPDATE "Coupon" SET "usedCount"=GREATEST(0,"usedCount"-1), "updatedAt"=NOW() WHERE UPPER(code)=UPPER($1)`,
            [order.couponCode]
          );
        }
      }
      await client.query(`UPDATE "Order" SET status=$2, "updatedAt"=NOW() WHERE id=$1`, [orderId, target]);
    });

    return NextResponse.json({ ok: true, status: target });
  } catch (e) {
    const err = e as { message?: string; status?: number };
    console.error('PATCH /api/admin/orders/[id] failed', err);
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to update order' }, { status: err?.status || 500 });
  }
}
