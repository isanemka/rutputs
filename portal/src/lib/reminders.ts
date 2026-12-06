import { and, eq, inArray, isNull, lt, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { DB, Tx } from '@/db';
import { bids, cleaners, customers, jobInvitations, jobs, properties } from '@/db/schema';
import { addEvent, notifyAdmins, quietHours } from './notify';
import { queueMessage } from './messaging/outbox';
import { getSettings } from './settings';
import { tpl } from './templates';
import { dayBeforeAt, hours } from './time';
import { adminJobLink, invitationLink, offerLink } from './urls';
import { lockJob, summarize } from './jobs';

/**
 * Körs av cron var 15:e minut. Varje påminnelse har en tidsstämpel på jobbet
 * eller förfrågan. Den sätts med en villkorad uppdatering ("bara om den är
 * tom") i samma transaktion som meddelandena köas: två körningar samtidigt
 * kan inte båda ta samma påminnelse, och misslyckas kön rullas stämpeln
 * tillbaka så att nästa körning försöker igen.
 */
async function claimJob(db: DB, jobId: number, column: PgColumn, now: Date, act: (tx: Tx) => Promise<void>, extra?: SQL) {
  return db.transaction(async (tx) => {
    const claimed = await tx
      .update(jobs)
      .set({ [columnKey(column)]: now })
      .where(and(eq(jobs.id, jobId), isNull(column), extra))
      .returning({ id: jobs.id });
    if (!claimed.length) return false;
    await act(tx);
    return true;
  });
}

const COLUMN_KEYS: Record<string, keyof typeof jobs.$inferInsert> = {
  no_bids_alert_at: 'noBidsAlertAt',
  offer_reminder_at: 'offerReminderAt',
  offer_expired_alert_at: 'offerExpiredAlertAt',
  day_before_reminder_at: 'dayBeforeReminderAt',
  completion_reminder_at: 'completionReminderAt',
  completion_alert_at: 'completionAlertAt',
};

function columnKey(column: PgColumn) {
  const key = COLUMN_KEYS[column.name];
  if (!key) throw new Error(`Okänd påminnelsekolumn ${column.name}`);
  return key;
}

export async function runScheduler(db: DB, now = new Date()) {
  const settings = await getSettings(db);
  const t = settings.timing;
  const quiet = quietHours(settings);
  const counts = { bidReminders: 0, noBids: 0, offerReminders: 0, offerExpired: 0, dayBefore: 0, completionReminders: 0, completionAlerts: 0 };

  // 1. Påminn putsare som inte svarat på en förfrågan.
  const pendingInvites = await db
    .select({ inv: jobInvitations, job: jobs, property: properties, cleaner: cleaners })
    .from(jobInvitations)
    .innerJoin(jobs, eq(jobs.id, jobInvitations.jobId))
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(cleaners, eq(cleaners.id, jobInvitations.cleanerId))
    .where(
      and(
        eq(jobInvitations.status, 'pending'),
        isNull(jobInvitations.reminderSentAt),
        eq(jobs.status, 'awaiting_bids'),
        lt(jobInvitations.sentAt, new Date(now.getTime() - hours(t.bidReminderAfterHours)))
      )
    );
  for (const { inv, job, property, cleaner } of pendingInvites) {
    if (job.bidDeadline && job.bidDeadline < now) continue;
    const sent = await db.transaction(async (tx) => {
      // Samma låsordning som bokning och avbokning: jobbet först, sedan förfrågan.
      // Annars kan två transaktioner vänta på varandra (deadlock).
      await lockJob(tx, job.id);
      const [current] = await tx.select({ status: jobs.status }).from(jobs).where(eq(jobs.id, job.id));
      if (current?.status !== 'awaiting_bids') return false;
      const claimed = await tx
        .update(jobInvitations)
        .set({ reminderSentAt: now })
        .where(and(eq(jobInvitations.id, inv.id), isNull(jobInvitations.reminderSentAt), eq(jobInvitations.status, 'pending')))
        .returning({ id: jobInvitations.id });
      if (!claimed.length) return false;
      await queueMessage(
        tx,
        { channel: 'sms', recipient: cleaner.phone, body: tpl.cleanerBidReminder(summarize(job, property), invitationLink(inv)), kind: 'cleaner_bid_reminder', jobId: job.id, cleanerId: cleaner.id },
        now,
        quiet
      );
      return true;
    });
    if (sent) counts.bidReminders++;
  }

  // 2. Budtiden ute utan ett enda bud → larm till dig.
  const overdue = await db
    .select({ job: jobs, property: properties })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .where(and(eq(jobs.status, 'awaiting_bids'), isNull(jobs.noBidsAlertAt), lt(jobs.bidDeadline, now)));
  for (const { job, property } of overdue) {
    let alerted = false;
    await claimJob(
      db,
      job.id,
      jobs.noBidsAlertAt,
      now,
      async (tx) => {
      const jobBids = await tx
        .select({ id: bids.id })
        .from(bids)
        .where(and(eq(bids.jobId, job.id), eq(bids.status, 'active')));
      if (jobBids.length > 0) return;
      await notifyAdmins(tx, settings, 'admin_no_bids', tpl.adminNoBids(summarize(job, property), adminJobLink(job.id)), job.id, now);
      await addEvent(tx, job.id, 'no_bids', 'Budtiden gick ut utan bud');
      alerted = true;
      },
      // Bara om jobbet fortfarande väntar på bud (det kan ha bokats efter frågan ovan).
      eq(jobs.status, 'awaiting_bids')
    );
    if (alerted) counts.noBids++;
  }

  // 3. Påminn kunden om offerten, och larma när den gått ut.
  const offers = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(eq(jobs.status, 'offer_sent'));
  for (const { job, property, customer } of offers) {
    const onlyIfStillOffered = eq(jobs.status, 'offer_sent');
    if (job.offerExpiresAt && job.offerExpiresAt < now) {
      if (!job.offerExpiredAlertAt) {
        const done = await claimJob(
          db,
          job.id,
          jobs.offerExpiredAlertAt,
          now,
          async (tx) => {
            await notifyAdmins(tx, settings, 'admin_offer_expired', tpl.adminOfferExpired(summarize(job, property), adminJobLink(job.id)), job.id, now);
            await addEvent(tx, job.id, 'offer_expired', 'Offerten gick ut utan svar');
          },
          onlyIfStillOffered
        );
        if (done) counts.offerExpired++;
      }
      continue;
    }
    if (!job.offerReminderAt && job.offerSentAt && job.offerSentAt.getTime() + hours(t.offerReminderAfterHours) < now.getTime()) {
      const done = await claimJob(
        db,
        job.id,
        jobs.offerReminderAt,
        now,
        async (tx) => {
          await queueMessage(
            tx,
            { channel: 'sms', recipient: customer.phone, body: tpl.customerOfferReminder(customer.name, offerLink(job)!), kind: 'customer_offer_reminder', jobId: job.id },
            now,
            quiet
          );
        },
        onlyIfStillOffered
      );
      if (done) counts.offerReminders++;
    }
  }

  // 4–6. Bokade jobb: påminnelse dagen innan, klarmarkering och larm.
  const booked = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(eq(jobs.status, 'booked'));
  if (!booked.length) return counts;

  const winners = await db
    .select({ inv: jobInvitations, cleaner: cleaners })
    .from(jobInvitations)
    .innerJoin(cleaners, eq(cleaners.id, jobInvitations.cleanerId))
    .where(and(inArray(jobInvitations.jobId, booked.map((b) => b.job.id)), eq(jobInvitations.status, 'won')));

  for (const { job, property, customer } of booked) {
    const start = job.scheduledStart;
    const winner = winners.find((w) => w.inv.jobId === job.id);
    if (!start || !winner) continue;
    const summary = summarize(job, property);
    const link = invitationLink(winner.inv);
    const onlyIfBooked = eq(jobs.status, 'booked');

    const reminderAt = dayBeforeAt(start, t.dayBeforeReminderHour);
    if (!job.dayBeforeReminderAt && now >= reminderAt && now < start) {
      // Bokat efter påminnelsetiden: bekräftelsen räcker, stämpeln sätts ändå.
      const remind = !!job.confirmedAt && job.confirmedAt < reminderAt;
      const done = await claimJob(
        db,
        job.id,
        jobs.dayBeforeReminderAt,
        now,
        async (tx) => {
          if (!remind) return;
          await queueMessage(tx, { channel: 'sms', recipient: winner.cleaner.phone, body: tpl.cleanerDayBefore(summary, { start, street: property.street }, link), kind: 'cleaner_day_before', jobId: job.id, cleanerId: winner.cleaner.id }, now, quiet);
          // Jobb som bokades utanför portalen: kunden hör av oss först när jobbet är utfört.
          if (!job.quietCustomer) {
            await queueMessage(tx, { channel: 'sms', recipient: customer.phone, body: tpl.customerDayBefore(start), kind: 'customer_day_before', jobId: job.id }, now, quiet);
          }
        },
        onlyIfBooked
      );
      if (done && remind) counts.dayBefore++;
    }

    if (!job.completionReminderAt && now.getTime() > start.getTime() + hours(t.completionReminderAfterHours)) {
      const done = await claimJob(
        db,
        job.id,
        jobs.completionReminderAt,
        now,
        async (tx) => {
          await queueMessage(tx, { channel: 'sms', recipient: winner.cleaner.phone, body: tpl.cleanerCompletionReminder(summary, property.street, link), kind: 'cleaner_completion_reminder', jobId: job.id, cleanerId: winner.cleaner.id }, now, quiet);
        },
        onlyIfBooked
      );
      if (done) counts.completionReminders++;
    }

    if (!job.completionAlertAt && now.getTime() > start.getTime() + hours(t.completionAlertAfterHours)) {
      const done = await claimJob(
        db,
        job.id,
        jobs.completionAlertAt,
        now,
        async (tx) => {
          await notifyAdmins(tx, settings, 'admin_completion_overdue', tpl.adminCompletionOverdue(summary, winner.cleaner.companyName, adminJobLink(job.id)), job.id, now);
          await addEvent(tx, job.id, 'completion_overdue', 'Inte klarmarkerat ett dygn efter starttid');
        },
        onlyIfBooked
      );
      if (done) counts.completionAlerts++;
    }
  }

  return counts;
}
