import { pool } from '@/lib/db';

let ensured = false;
async function ensureTable() {
  if (ensured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "AppSetting" (
      "key" TEXT PRIMARY KEY,
      "value" TEXT NOT NULL,
      "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  ensured = true;
}

export async function getSetting(key: string): Promise<string | null> {
  await ensureTable();
  const r = await pool.query(`SELECT "value" FROM "AppSetting" WHERE "key"=$1 LIMIT 1`, [key]);
  return r.rowCount ? String(r.rows[0].value) : null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await ensureTable();
  await pool.query(
    `INSERT INTO "AppSetting" ("key","value","updatedAt") VALUES ($1,$2,NOW())
     ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value", "updatedAt"=NOW()`,
    [key, value]
  );
}

export async function getDepositBdt(): Promise<number> {
  const fromDb = await getSetting('booking_deposit_bdt');
  const raw = fromDb ?? process.env.BOOKING_DEPOSIT_BDT ?? '100';
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 100;
}

export async function setDepositBdt(amount: number): Promise<number> {
  const n = Math.round(Number(amount));
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new Error('Deposit must be between 0 and 100000 BDT');
  await setSetting('booking_deposit_bdt', String(n));
  return n;
}
