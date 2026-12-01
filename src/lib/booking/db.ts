import { PoolClient } from 'pg';
import { pool } from '@/lib/db';
import { cancelBookingCascade } from './cancel';

export async function withTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export async function releaseExpiredHolds() {
  return withTx(async (client) => {
    const expired = await client.query(
      `SELECT id FROM "Booking"
       WHERE status='HELD' AND "holdExpiresAt" IS NOT NULL AND "holdExpiresAt" <= NOW()
       FOR UPDATE`
    );
    const released: Array<{ id: number; token: string; tableId: number; date: Date; slotId: number }> = [];
    for (const row of expired.rows) {
      const b = await cancelBookingCascade(client, Number(row.id), { from: ['HELD'] });
      if (b) released.push({ id: b.id, token: b.token, tableId: b.tableId, date: b.date, slotId: b.slotId });
    }
    return released;
  });
}
