import { Pool } from 'pg';

const globalForDb = globalThis as unknown as {
  brewBookPool?: Pool;
  __brewBookPool?: Pool;
};

function poolMax(): number {
  const value = Number(process.env.PG_POOL_MAX || 10);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 10;
}

// One pool per process. Next.js route bundles can each import this module,
// so caching only in development can exhaust Neon connections in production.
export const pool =
  globalForDb.brewBookPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: poolMax(),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    application_name: 'brew-and-book',
  });

globalForDb.brewBookPool = pool;
// server.cjs reads this during graceful shutdown.
globalForDb.__brewBookPool = pool;
