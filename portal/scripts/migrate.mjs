// Kör databasmigreringar mot DATABASE_URL innan bygget (Vercel) eller manuellt.
// Lokalt med PGlite migreras databasen automatiskt när appen startar, så då
// hoppar skriptet över.
import path from 'node:path';
import nextEnv from '@next/env';

// Läs .env, .env.local m.fl. på samma sätt som Next.js, så att samma
// DATABASE_URL används av migreringen och av appen.
nextEnv.loadEnvConfig(process.cwd());

const url = process.env.DATABASE_URL ?? '';

if (!url || url.startsWith('pglite:')) {
  console.log('[migrate] Ingen Postgres-URL (PGlite används) – hoppar över.');
  process.exit(0);
}

const { default: pg } = await import('pg');
const { drizzle } = await import('drizzle-orm/node-postgres');
const { migrate } = await import('drizzle-orm/node-postgres/migrator');

const pool = new pg.Pool({ connectionString: url, max: 1 });

try {
  await migrate(drizzle(pool), { migrationsFolder: path.join(process.cwd(), 'drizzle') });
  console.log('[migrate] Klart.');
} finally {
  await pool.end();
}
