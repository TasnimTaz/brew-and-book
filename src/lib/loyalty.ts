import { PoolClient } from 'pg';

export const POINTS_PER_100_BDT = 1;
export const MAX_REDEEM_PERCENT = 20;

export function pointsForAmount(totalBdt: number): number {
  return Math.max(0, Math.floor((Number(totalBdt) || 0) / 100)) * POINTS_PER_100_BDT;
}

/** 1 point = BDT 1 discount, capped at 20% of the subtotal. */
export async function redeemPoints(
  client: PoolClient,
  userId: number,
  requestedPoints: number,
  subtotalBdt: number
): Promise<number> {
  const points = Math.max(0, Math.floor(Number(requestedPoints) || 0));
  if (!points || !userId) return 0;

  const cap = Math.floor((Number(subtotalBdt) || 0) * MAX_REDEEM_PERCENT / 100);
  const usable = Math.min(points, cap);
  if (usable <= 0) return 0;

  const r = await client.query(
    `UPDATE "User" SET "loyaltyPoints"="loyaltyPoints"-$2, "updatedAt"=NOW()
     WHERE id=$1 AND "loyaltyPoints" >= $2 RETURNING "loyaltyPoints"`,
    [userId, usable]
  );
  if (!r.rowCount) throw Object.assign(new Error('Not enough loyalty points'), { status: 400 });
  return usable;
}

export async function earnPoints(client: PoolClient, userId: number, totalBdt: number, alreadyEarned = 0): Promise<number> {
  const target = pointsForAmount(totalBdt);
  const extra = Math.max(0, target - Math.max(0, Number(alreadyEarned) || 0));
  if (!userId || extra <= 0) return 0;
  await client.query(`UPDATE "User" SET "loyaltyPoints"="loyaltyPoints"+$2, "updatedAt"=NOW() WHERE id=$1`, [userId, extra]);
  return extra;
}

export async function refundPoints(client: PoolClient, userId: number, points: number): Promise<void> {
  const amount = Math.max(0, Number(points) || 0);
  if (!userId || amount <= 0) return;
  await client.query(`UPDATE "User" SET "loyaltyPoints"="loyaltyPoints"+$2, "updatedAt"=NOW() WHERE id=$1`, [userId, amount]);
}
