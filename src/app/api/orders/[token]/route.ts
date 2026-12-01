import { NextRequest, NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { pool } from '@/lib/db';
import { isValidOrderToken } from '@/lib/booking/utils';

export async function GET(_request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!isValidOrderToken(token)) return NextResponse.json({ error: 'Invalid order token' }, { status: 400 });
    const r = await pool.query(
      `SELECT o.id, o.token, o.kind, o.status, o."paymentMethod", o."subtotalBdt", o."discountBdt", o."totalBdt",
              o."couponCode", o.guests, o."customerName", o."customerPhone", o."customerEmail", o.note,
              to_char(o."createdAt",'YYYY-MM-DD HH24:MI') AS "createdAt",
              t.code AS "tableCode", t.zone AS "tableZone",
              COALESCE((SELECT p.status FROM "Payment" p WHERE p."orderId"=o.id ORDER BY p.id DESC LIMIT 1),'NONE') AS "paymentStatus",
              COALESCE((SELECT json_agg(json_build_object('name',mi.name,'nameBn',mi."nameBn",'quantity',oi.quantity,'unitPriceBdt',oi."unitPriceBdt") ORDER BY oi.id)
                        FROM "OrderItem" oi JOIN "MenuItem" mi ON mi.id=oi."menuItemId" WHERE oi."orderId"=o.id),'[]'::json) AS items
       FROM "Order" o LEFT JOIN "Table" t ON t.id=o."tableId"
       WHERE o.token=$1 LIMIT 1`,
      [token]
    );
    if (!r.rowCount) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    const order = { ...r.rows[0], id: Number(r.rows[0].id) };
    const qrDataUrl = await QRCode.toDataURL(String(order.token), { width: 300, margin: 1 });
    return NextResponse.json({ order: { ...order, qrDataUrl } });
  } catch (e) {
    console.error('GET /api/orders/[token] failed', e);
    return NextResponse.json({ error: 'Failed to load order' }, { status: 500 });
  }
}
