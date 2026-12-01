#!/usr/bin/env node
require('dotenv/config');
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const sqlPath = path.join(__dirname, '..', 'docs', 'migrations', '2026-11-28-booking-unique-indexes.sql');
const sql = fs.readFileSync(sqlPath, 'utf8');

const pool = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 });

(async () => {
  const client = await pool.connect();
  try {
    const active = await client.query(
      `SELECT "tableId", date, "slotId", count(*)::int AS count
       FROM "Booking"
       WHERE status IN ('HELD','CONFIRMED','COMPLETED')
       GROUP BY 1,2,3
       HAVING count(*) > 1`
    );
    const serials = await client.query(
      `SELECT date, serial, count(*)::int AS count
       FROM "Booking"
       GROUP BY 1,2
       HAVING count(*) > 1`
    );

    if (active.rowCount || serials.rowCount) {
      console.error('Duplicate bookings found; resolve them before creating unique indexes.');
      if (active.rowCount) console.error('Active slot duplicates:', active.rows);
      if (serials.rowCount) console.error('Serial duplicates:', serials.rows);
      process.exitCode = 1;
      return;
    }

    await client.query(sql);
    console.log('Booking unique indexes applied (or already present).');
  } finally {
    client.release();
    await pool.end();
  }
})().catch((error) => {
  console.error('Failed to apply booking indexes:', error.message);
  process.exit(1);
});
