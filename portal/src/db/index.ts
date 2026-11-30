import path from 'node:path';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import * as schema from './schema';

export { schema };

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
export type Executor = DB | Tx;

type GlobalWithDb = typeof globalThis & { __rutputsDb?: Promise<DB> };

const migrationsFolder = path.join(process.cwd(), 'drizzle');

/**
 * pg behandlar redan sslmode=require (Neons standard) som verify-full men skriver en
 * varning om det vid varje kallstart. Att säga verify-full uttryckligen ger samma
 * skydd utan varningen.
 */
export const withVerifiedSsl = (url: string) => url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, '$1verify-full');

/**
 * DATABASE_URL styr vilken databas som används:
 * - postgres://… (t.ex. Neon) i produktion.
 * - pglite:<mapp> eller ingen alls lokalt: en inbyggd Postgres (PGlite) som
 *   sparas i .data/pglite och migreras automatiskt. pglite:memory används i tester.
 */
async function createDb(): Promise<DB> {
  const url = process.env.DATABASE_URL ?? '';

  if (!url || url.startsWith('pglite:')) {
    const { PGlite } = await import('@electric-sql/pglite');
    const { drizzle } = await import('drizzle-orm/pglite');
    const { migrate } = await import('drizzle-orm/pglite/migrator');
    const target = url.slice('pglite:'.length) || '.data/pglite';
    let client;
    if (target === 'memory') {
      client = new PGlite();
    } else {
      const dir = path.resolve(/*turbopackIgnore: true*/ target);
      // PGlite skapar inte överliggande mappar själv.
      (await import('node:fs')).mkdirSync(path.dirname(dir), { recursive: true });
      client = new PGlite(dir);
    }
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder });
    return db as unknown as DB;
  }

  const { Pool } = await import('pg');
  const { drizzle } = await import('drizzle-orm/node-postgres');
  const pool = new Pool({ connectionString: withVerifiedSsl(url), max: 5 });
  return drizzle(pool, { schema }) as unknown as DB;
}

export function getDb(): Promise<DB> {
  const g = globalThis as GlobalWithDb;
  if (!g.__rutputsDb) {
    g.__rutputsDb = createDb().catch((error) => {
      g.__rutputsDb = undefined;
      throw error;
    });
  }
  return g.__rutputsDb;
}

/** Endast för tester: börja om med en tom databas. */
export function resetDbForTests() {
  (globalThis as GlobalWithDb).__rutputsDb = undefined;
}
