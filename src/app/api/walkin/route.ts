import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { withTx } from '@/lib/booking/db';
import { normalizeBdPhone, orderToken } from '@/lib/booking/utils';
import { priceCart, subtotalOf } from '@/lib/pricing';
import { calculateCouponDiscount, consumeCoupon } from '@/lib/coupons';
import { redeemPoints } from '@/lib/loyalty';
import { sslEnabled } from '@/lib/sslcommerz';
import { startOnlinePaymentForOrder } from '@/lib/payments';
import { sendOrderConfirmation } from '@/lib/booking/notifications';

const bdDate = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const tableCode = String(body?.tableCode || '').trim().toUpperCase();
    const guests = Math.floor(Number(body?.guests || 1));
    const name = String(body?.name || '').trim().slice(0, 120);
    const phone = normalizeBdPhone(String(body?.phone || ''));
    const email = typeof body?.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())
      ? body.email.trim().toLowerCase().slice(0, 200)
      : null;
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 500) : null;
    const online = String(body?.paymentMethod || 'SHOP').toUpperCase() === 'ONLINE';

    if (!tableCode) return NextResponse.json({ error: 'Table number is required' }, { status: 400 });
    if (!Number.isInteger(guests) || guests < 1 || guests > 20) return NextResponse.json({ error: 'Guests must be between 1 and 20' }, { status: 400 });
    if (phone === null && body?.phone) return NextResponse.json({ error: 'Valid Bangladesh phone number required' }, { status: 400 });
    if (online && !sslEnabled()) return NextResponse.json({ error: 'Online payment is not available right now. Please choose Pay at shop.' }, { status: 400 });

    const dateStr = bdDate();
    const created = await withTx(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`walkin:${dateStr}`]);
      const t = await client.query(`SELECT id, code, seats, active FROM "Table" WHERE UPPER(code)=$1 LIMIT 1 FOR UPDATE`, [tableCode]);
      if (!t.rowCount) throw Object.assign(new Error('Table not found'), { status: 404 });
      const table = t.rows[0];
      if (!table.active) throw Object.assign(new Error('This table is not available'), { status: 400 });
      if (guests > Number(table.seats)) throw Object.assign(new Error(`This table allows up to ${table.seats} guests`), { status: 400 });

      const items = await priceCart(client, body?.cart);
      const subtotal = subtotalOf(items);

      let userId: number | null = null;
      if (phone) {
        const u = await client.query(
          `INSERT INTO "User" ("name","phone","email","role","loyaltyPoints","createdAt","updatedAt")
           VALUES ($1,$2,$3,'CUSTOMER',0,NOW(),NOW())
           ON CONFLICT ("phone") DO UPDATE SET "name"=EXCLUDED."name", "email"=COALESCE(EXCLUDED."email","User"."email"), "updatedAt"=NOW()
           RETURNING id`,
          [name || 'Customer', phone, email]
        );
        userId = Number(u.rows[0].id);
      }

      const coupon = await calculateCouponDiscount(client, body?.couponCode, subtotal);
      const loyaltyUsed = await redeemPoints(client, Number(userId || 0), Number(body?.loyaltyPoints || 0), Math.max(0, subtotal - coupon.discountBdt));
      const discount = coupon.discountBdt + loyaltyUsed;
      const total = Math.max(0, subtotal - discount);

      const seqRes = await client.query(
        `SELECT COUNT(*)::int + 1 AS n FROM "Order" WHERE kind='WALKIN' AND "createdAt"::date=$1::date`,
        [dateStr]
      );
      const token = orderToken(String(table.code), dateStr, Number(seqRes.rows[0].n));
      const o = await client.query(
        `INSERT INTO "Order" ("token","kind","status","tableId","guests","customerName","customerPhone","customerEmail","note","paymentMethod","couponCode","subtotalBdt","discountBdt","totalBdt","loyaltySpent","createdAt","updatedAt")
         VALUES ($1,'WALKIN','NEW',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW()) RETURNING *`,
        [token, table.id, guests, name || null, phone, email, note, online ? 'ONLINE' : 'PAY_AT_SHOP', coupon.code, subtotal, discount, total, loyaltyUsed]
      );
      const order = o.rows[0];

      for (const item of items) {
        await client.query(
          `INSERT INTO "OrderItem" ("orderId","menuItemId","quantity","unitPriceBdt","options","createdAt","updatedAt")
           VALUES ($1,$2,$3,$4,$5,NOW(),NOW())`,
          [order.id, item.menuItemId, item.quantity, item.unitPriceBdt, item.options ? JSON.stringify(item.options) : null]
        );
      }
      await consumeCoupon(client, coupon);
      if (!online) {
        await client.query(
          `INSERT INTO "Payment" ("orderId","gateway","method","amountBdt","status","createdAt","updatedAt")
           VALUES ($1,'NONE','PAY_AT_SHOP',$2,'UNPAID',NOW(),NOW())`,
          [order.id, total]
        );
      }
      return { order, table, items, userId };
    });

    let paymentUrl: string | null = null;
    if (online && Number(created.order.totalBdt) > 0) {
      paymentUrl = await startOnlinePaymentForOrder(Number(created.order.id), Number(created.order.totalBdt), {
        name: name || 'Walk-in customer',
        phone: phone || '01700000000',
        email,
        token: String(created.order.token),
      });
    } else {
      if (online) {
        // Fully discounted order: nothing to charge at the gateway.
        await withTx(async (client) => {
          await client.query(
            `INSERT INTO "Payment" ("orderId","gateway","method","amountBdt","status","createdAt","updatedAt")
             VALUES ($1,'NONE','PAY_AT_SHOP',0,'PAID',NOW(),NOW())`,
            [Number(created.order.id)]
          );
        });
      }
      sendOrderConfirmation(Number(created.order.id)).catch((e) => console.error('Walk-in confirmation failed', e));
    }

    const qrDataUrl = await QRCode.toDataURL(String(created.order.token), { width: 320, margin: 1 });
    return NextResponse.json({
      ok: true,
      order: {
        ...created.order,
        id: Number(created.order.id),
        tableCode: created.table.code,
        items: created.items,
        qrDataUrl,
        paymentUrl,
      },
    }, { status: 201 });
  } catch (e) {
    const err = e as { message?: string; status?: number; code?: string };
    console.error('POST /api/walkin failed', err);
    if (err.code === '23505') return NextResponse.json({ error: 'Order token collision. Please try again.' }, { status: 409 });
    return NextResponse.json({ error: err?.status ? err.message : 'Failed to create order' }, { status: err?.status || 500 });
  }
}
