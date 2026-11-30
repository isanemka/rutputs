import 'server-only';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { getDb } from '@/db';
import { cleaners } from '@/db/schema';
import { SESSION_COOKIE, SESSION_MAX_DAYS, userForSessionToken } from './auth';
import { env } from './env';
import { processOutbox } from './messaging/outbox';

export async function getSessionUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return userForSessionToken(await getDb(), token);
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: 'lax',
    path: '/',
    // Kakan får leva lika länge som sessionen kan förnyas. Databasen avgör när den slutar gälla.
    maxAge: SESSION_MAX_DAYS * 24 * 60 * 60,
  });
}

export async function requireAdmin() {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') redirect('/logga-in');
  return user;
}

export async function requireCleaner() {
  const user = await getSessionUser();
  if (!user || user.role !== 'cleaner') redirect('/logga-in');
  const db = await getDb();
  const [cleaner] = await db.select().from(cleaners).where(eq(cleaners.userId, user.id));
  if (!cleaner) redirect('/logga-in');
  return { user, cleaner };
}

/** Skickar köade SMS/mejl direkt efter att svaret gått iväg (cron tar resten). */
export function flushOutboxSoon() {
  after(async () => {
    try {
      await processOutbox(await getDb(), new Date());
    } catch (error) {
      console.error('[outbox] flush misslyckades', error);
    }
  });
}
