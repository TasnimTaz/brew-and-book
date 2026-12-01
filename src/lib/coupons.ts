import { PoolClient } from 'pg';

export type CouponDiscount = {
  code: string | null;
  couponId: number | null;
  discountBdt: number;
};

const EMPTY: CouponDiscount = { code: null, couponId: null, discountBdt: 0 };

function cleanCode(value: unknown): string {
  return String(value || '').trim().toUpperCase().slice(0, 40);
}

/** Checks a coupon without consuming a use. Call inside the same transaction as the order. */
export async function calculateCouponDiscount(
  client: PoolClient,
  rawCode: unknown,
  subtotalBdt: number
): Promise<CouponDiscount> {
  const code = cleanCode(rawCode);
  if (!code || subtotalBdt <= 0) return EMPTY;

  const r = await client.query(
    `SELECT id, code, type, value, "minSpendBdt", "maxUses", "usedCount", "expiresAt", active
     FROM "Coupon" WHERE UPPER(code)=$1 LIMIT 1`,
    [code]
  );
  if (!r.rowCount) throw Object.assign(new Error('Invalid coupon code'), { status: 400 });

  const c = r.rows[0];
  if (!c.active) throw Object.assign(new Error('This coupon is not active'), { status: 400 });
  if (c.expiresAt && new Date(c.expiresAt).getTime() < Date.now()) throw Object.assign(new Error('This coupon has expired'), { status: 400 });
  if (subtotalBdt < Number(c.minSpendBdt || 0)) {
    throw Object.assign(new Error(`Minimum spend for this coupon is BDT ${Number(c.minSpendBdt)}`), { status: 400 });
  }
  if (c.maxUses !== null && Number(c.usedCount) >= Number(c.maxUses)) {
    throw Object.assign(new Error('This coupon has reached its usage limit'), { status: 400 });
  }

  let discount = 0;
  if (String(c.type).toUpperCase() === 'PERCENT') {
    const pct = Math.max(0, Math.min(100, Number(c.value)));
    discount = Math.floor((subtotalBdt * pct) / 100);
  } else {
    discount = Math.floor(Number(c.value));
  }
  discount = Math.max(0, Math.min(subtotalBdt, discount));
  return { code: String(c.code).toUpperCase(), couponId: Number(c.id), discountBdt: discount };
}

/** Atomically consumes one use. Must be called in the same transaction as calculateCouponDiscount. */
export async function consumeCoupon(client: PoolClient, discount: CouponDiscount): Promise<void> {
  if (!discount.couponId) return;
  const r = await client.query(
    `UPDATE "Coupon" SET "usedCount"="usedCount"+1, "updatedAt"=NOW()
     WHERE id=$1 AND active=true AND ("maxUses" IS NULL OR "usedCount" < "maxUses") RETURNING id`,
    [discount.couponId]
  );
  if (!r.rowCount) throw Object.assign(new Error('This coupon is no longer available'), { status: 409 });
}
