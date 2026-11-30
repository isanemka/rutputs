import { NextResponse } from 'next/server';
import { getDb } from '@/db';
import { verifySharedSecret } from '@/lib/crypto';
import { env } from '@/lib/env';
import { processOutbox } from '@/lib/messaging/outbox';
import { runScheduler } from '@/lib/reminders';

export const maxDuration = 60;

/**
 * Vercel Cron anropar denna var 15:e minut (se vercel.json) med
 * "Authorization: Bearer <CRON_SECRET>". Skickar påminnelser och köade meddelanden.
 */
export async function GET(request: Request) {
  const secret = env.cronSecret;
  if (secret || env.isProd) {
    const auth = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!verifySharedSecret(auth, secret)) {
      return NextResponse.json({ ok: false }, { status: 401 });
    }
  }

  const db = await getDb();
  const now = new Date();
  const reminders = await runScheduler(db, now);
  const outbox = await processOutbox(db, now, { limit: 100 });
  return NextResponse.json({ ok: true, reminders, outbox });
}
