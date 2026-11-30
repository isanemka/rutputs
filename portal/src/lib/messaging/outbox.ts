import { and, asc, eq, gt, inArray, lt, lte, notInArray, sql } from 'drizzle-orm';
import type { Executor } from '@/db';
import { cleaners, jobs, messages, type JobStatus, type MessageChannel } from '@/db/schema';
import { LOGIN_CODE_TTL_MINUTES } from '../constants';
import { getSettings } from '../settings';
import { minutes, nextAllowedSendTime, type QuietHours } from '../time';
import { sendEmail, sendSms } from './drivers';

/** SMS som får gå ut även under tysta timmar. */
export const URGENT_SMS_KINDS = ['login_code'];

/** Meddelanden vars text är en hemlighet. Koden maskeras när meddelandet har lämnat kön, och de skickas aldrig om. */
export const SECRET_KINDS = ['login_code'];

/** Text som är säker att spara och visa: engångskoder byts mot stjärnor. */
export function redactBody(kind: string, body: string) {
  return SECRET_KINDS.includes(kind) ? body.replace(/\d{4,}/g, '******') : body;
}

/**
 * Lägger ett misslyckat meddelande i kön igen. Aldrig inloggningskoder: texten är
 * maskerad och koden har ändå gått ut. Returnerar false om det inte gick.
 */
export async function retryFailedMessage(db: Executor, id: number, now: Date) {
  const [retried] = await db
    .update(messages)
    .set({ status: 'queued', attempts: 0, sendAfter: now, error: null })
    .where(and(eq(messages.id, id), eq(messages.status, 'failed'), notInArray(messages.kind, SECRET_KINDS)))
    .returning({ id: messages.id });
  return !!retried;
}

/**
 * Det enda som går ut till en avvisad putsare: beskedet att ett bokat jobb är
 * avbokat, så att hen inte åker dit.
 */
const ALLOWED_TO_REJECTED_CLEANER = ['cleaner_cancelled'];

/** Stoppar köade meddelanden till en putsare som avvisats. */
export async function cancelQueuedForCleaner(db: Executor, cleanerId: number) {
  await db
    .update(messages)
    .set({
      status: 'cancelled',
      error: 'Putsaren är avvisad',
      // Samma maskering som redactBody, för t.ex. en inloggningskod som väntade på omförsök.
      body: sql`case when ${inArray(messages.kind, SECRET_KINDS)} then regexp_replace(${messages.body}, '[0-9]{4,}', '******', 'g') else ${messages.body} end`,
    })
    .where(
      and(
        eq(messages.cleanerId, cleanerId),
        eq(messages.status, 'queued'),
        notInArray(messages.kind, ALLOWED_TO_REJECTED_CLEANER)
      )
    );
}

/**
 * Påminnelser och larm som bara stämmer så länge jobbet är i ett visst läge.
 * Ligger de kvar i kön (t.ex. till kl 07) när läget har ändrats skickas de inte.
 */
const KIND_REQUIRES_STATUS: Record<string, JobStatus[]> = {
  cleaner_invitation: ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times'],
  cleaner_invitation_email: ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times'],
  cleaner_bid_reminder: ['awaiting_bids'],
  admin_no_bids: ['awaiting_bids'],
  customer_offer_reminder: ['offer_sent'],
  cleaner_day_before: ['booked'],
  customer_day_before: ['booked'],
  cleaner_completion_reminder: ['booked'],
  admin_completion_overdue: ['booked'],
};

/** Skäl att inte skicka ett meddelande som står på tur, eller null om det ska skickas. */
async function obsoleteReason(db: Executor, m: typeof messages.$inferSelect, current: Date): Promise<string | null> {
  if (m.kind === 'login_code') {
    // En kod som gått ut, eller som ersatts av en nyare (bara den senaste gäller), är oanvändbar.
    if (current.getTime() - m.createdAt.getTime() > minutes(LOGIN_CODE_TTL_MINUTES)) return 'Koden hann gå ut innan den kunde skickas';
    const [newer] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.kind, 'login_code'), eq(messages.recipient, m.recipient), gt(messages.id, m.id)))
      .limit(1);
    if (newer) return 'Ersatt av en nyare kod';
  }
  if (m.cleanerId && !ALLOWED_TO_REJECTED_CLEANER.includes(m.kind)) {
    // Även påminnelser som köats efter avvisningen, t.ex. för ett bokat jobb.
    const [cleaner] = await db.select({ status: cleaners.status }).from(cleaners).where(eq(cleaners.id, m.cleanerId));
    if (cleaner?.status === 'rejected') return 'Putsaren är avvisad';
  }
  const required = KIND_REQUIRES_STATUS[m.kind];
  if (required && m.jobId) {
    const [job] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.id, m.jobId));
    if (job && !required.includes(job.status)) return `Inte längre aktuellt (jobbet är ${job.status})`;
  }
  return null;
}

export interface QueueInput {
  channel: MessageChannel;
  recipient: string;
  body: string;
  subject?: string;
  kind: string;
  jobId?: number | null;
  cleanerId?: number | null;
  /** Skicka omedelbart även under tysta timmar (t.ex. inloggningskoder). */
  urgent?: boolean;
  /** Tidigast tidpunkt för utskick. */
  notBefore?: Date;
}

const MAX_ATTEMPTS = 3;

/**
 * Lägger ett meddelande i utkorgen. SMS under tysta timmar skjuts upp till
 * morgonen. Själva utskicket sker i processOutbox (direkt efter anropet och
 * via cron var 15:e minut som reserv).
 */
export async function queueMessage(db: Executor, input: QueueInput, now: Date, quiet: QuietHours) {
  const earliest = input.notBefore && input.notBefore > now ? input.notBefore : now;
  const urgent = input.urgent || URGENT_SMS_KINDS.includes(input.kind);
  const sendAfter = urgent || input.channel === 'email' ? earliest : nextAllowedSendTime(earliest, quiet);
  const [row] = await db
    .insert(messages)
    .values({
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject ?? null,
      body: input.body,
      kind: input.kind,
      jobId: input.jobId ?? null,
      cleanerId: input.cleanerId ?? null,
      sendAfter,
      // Samma klocka som resten av flödet (inte databasens), så att t.ex. en
      // inloggningskods ålder räknas rätt.
      createdAt: now,
    })
    .returning({ id: messages.id, sendAfter: messages.sendAfter });
  return row;
}

/** Skickar meddelanden som är på tur. Säker att köra parallellt: varje rad låses med en villkorad uppdatering. */
export async function processOutbox(
  db: Executor,
  now: Date,
  opts: { limit?: number; ids?: number[]; /** För tester: aktuell tid för varje meddelande. */ clock?: () => Date } = {}
) {
  // Rader som fastnat i "sending" (t.ex. avbruten funktion) läggs tillbaka i kön.
  await db
    .update(messages)
    .set({ status: 'queued' })
    .where(and(eq(messages.status, 'sending'), lt(messages.sendAfter, new Date(now.getTime() - minutes(10)))));

  // Tysta timmar gäller även omförsök, försenade rader och manuella omförsök:
  // SMS som blivit på tur under tysta timmar flyttas till morgonen.
  const settings = await getSettings(db);
  const quiet = { start: settings.timing.quietStart, end: settings.timing.quietEnd };
  const allowedAt = nextAllowedSendTime(now, quiet);
  if (allowedAt > now) {
    await db
      .update(messages)
      .set({ sendAfter: allowedAt })
      .where(
        and(
          eq(messages.status, 'queued'),
          eq(messages.channel, 'sms'),
          notInArray(messages.kind, URGENT_SMS_KINDS),
          lte(messages.sendAfter, now)
        )
      );
  }

  const due = await db
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.status, 'queued'),
        lte(messages.sendAfter, now),
        opts.ids ? inArray(messages.id, opts.ids.length ? opts.ids : [-1]) : undefined
      )
    )
    .orderBy(asc(messages.sendAfter))
    .limit(opts.limit ?? 50);

  let sent = 0;
  let failed = 0;

  // Klockan räknas fram under körningen (now + förfluten tid), så att en körning
  // som börjar 20:59 inte skickar SMS efter 21:00. Testerna styr now.
  const startedAt = Date.now();
  const clock = opts.clock ?? (() => new Date(now.getTime() + (Date.now() - startedAt)));

  for (const { id } of due) {
    const current = clock();
    const allowed = nextAllowedSendTime(current, quiet);
    if (allowed > current) {
      // Tysta timmar har börjat: skjut upp SMS (utom inloggningskoder) i stället för att ta raden.
      const [deferred] = await db
        .update(messages)
        .set({ sendAfter: allowed })
        .where(
          and(
            eq(messages.id, id),
            eq(messages.status, 'queued'),
            eq(messages.channel, 'sms'),
            notInArray(messages.kind, URGENT_SMS_KINDS)
          )
        )
        .returning({ id: messages.id });
      if (deferred) continue;
    }

    const [claimed] = await db
      .update(messages)
      .set({ status: 'sending', attempts: sql`${messages.attempts} + 1`, sendAfter: now })
      // Kontrollera även sendAfter: en annan körning kan ha skjutit upp raden efter att listan lästes.
      .where(and(eq(messages.id, id), eq(messages.status, 'queued'), lte(messages.sendAfter, now)))
      .returning();
    if (!claimed) continue;

    const reason = await obsoleteReason(db, claimed, current);
    if (reason) {
      await db
        .update(messages)
        .set({ status: 'cancelled', error: reason, body: redactBody(claimed.kind, claimed.body) })
        .where(eq(messages.id, id));
      continue;
    }

    try {
      const result =
        claimed.channel === 'sms'
          ? await sendSms(claimed.recipient, claimed.body)
          : await sendEmail(claimed.recipient, claimed.subject ?? 'Rutputs', claimed.body);
      await db
        .update(messages)
        .set({ status: 'sent', sentAt: new Date(), providerId: result.providerId ?? null, error: null, body: redactBody(claimed.kind, claimed.body) })
        .where(eq(messages.id, id));
      sent++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const giveUp = claimed.attempts >= MAX_ATTEMPTS;
      await db
        .update(messages)
        .set({
          status: giveUp ? 'failed' : 'queued',
          // Texten behövs bara så länge meddelandet kan skickas om.
          body: giveUp ? redactBody(claimed.kind, claimed.body) : claimed.body,
          error: message.slice(0, 1000),
          sendAfter: new Date(now.getTime() + minutes(5 * claimed.attempts)),
        })
        .where(eq(messages.id, id));
      console.error(`[outbox] meddelande ${id} misslyckades (försök ${claimed.attempts})`, message);
      failed++;
    }
  }

  return { sent, failed };
}
