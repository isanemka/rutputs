import { and, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { DB } from '@/db';
import { bids, cleaners, customers, jobInvitations, jobs, properties } from '@/db/schema';
import { addEvent, notifyAdmins, quietHours } from './notify';
import { queueMessage } from './messaging/outbox';
import { getSettings } from './settings';
import { tpl } from './templates';
import { dayBeforeAt, hours } from './time';
import { adminJobLink, invitationLink, offerLink } from './urls';
import { summarize } from './jobs';

/**
 * Körs av cron var 5:e minut. Varje påminnelse har en tidsstämpel på jobbet
 * eller förfrågan, så samma påminnelse skickas aldrig två gånger.
 */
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
    await queueMessage(
      db,
      { channel: 'sms', recipient: cleaner.phone, body: tpl.cleanerBidReminder(summarize(job, property), invitationLink(inv)), kind: 'cleaner_bid_reminder', jobId: job.id, cleanerId: cleaner.id },
      now,
      quiet
    );
    await db.update(jobInvitations).set({ reminderSentAt: now }).where(eq(jobInvitations.id, inv.id));
    counts.bidReminders++;
  }

  // 2. Budtiden ute utan ett enda bud → larm till dig.
  const overdue = await db
    .select({ job: jobs, property: properties })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .where(and(eq(jobs.status, 'awaiting_bids'), isNull(jobs.noBidsAlertAt), lt(jobs.bidDeadline, now)));
  for (const { job, property } of overdue) {
    const jobBids = await db
      .select({ id: bids.id })
      .from(bids)
      .where(and(eq(bids.jobId, job.id), eq(bids.status, 'active')));
    await db.update(jobs).set({ noBidsAlertAt: now }).where(eq(jobs.id, job.id));
    if (jobBids.length === 0) {
      await notifyAdmins(db, settings, 'admin_no_bids', tpl.adminNoBids(summarize(job, property), adminJobLink(job.id)), job.id, now);
      await addEvent(db, job.id, 'no_bids', 'Budtiden gick ut utan bud');
      counts.noBids++;
    }
  }

  // 3. Påminn kunden om offerten, och larma när den gått ut.
  const offers = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(eq(jobs.status, 'offer_sent'));
  for (const { job, property, customer } of offers) {
    if (job.offerExpiresAt && job.offerExpiresAt < now) {
      if (!job.offerExpiredAlertAt) {
        await db.update(jobs).set({ offerExpiredAlertAt: now }).where(eq(jobs.id, job.id));
        await notifyAdmins(db, settings, 'admin_offer_expired', tpl.adminOfferExpired(summarize(job, property), adminJobLink(job.id)), job.id, now);
        await addEvent(db, job.id, 'offer_expired', 'Offerten gick ut utan svar');
        counts.offerExpired++;
      }
      continue;
    }
    if (!job.offerReminderAt && job.offerSentAt && job.offerSentAt.getTime() + hours(t.offerReminderAfterHours) < now.getTime()) {
      await db.update(jobs).set({ offerReminderAt: now }).where(eq(jobs.id, job.id));
      await queueMessage(
        db,
        { channel: 'sms', recipient: customer.phone, body: tpl.customerOfferReminder(customer.name, offerLink(job)!), kind: 'customer_offer_reminder', jobId: job.id },
        now,
        quiet
      );
      counts.offerReminders++;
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

    const reminderAt = dayBeforeAt(start, t.dayBeforeReminderHour);
    if (!job.dayBeforeReminderAt && now >= reminderAt && now < start) {
      await db.update(jobs).set({ dayBeforeReminderAt: now }).where(eq(jobs.id, job.id));
      // Bokat efter påminnelsetiden: bekräftelsen räcker, ingen påminnelse.
      if (job.confirmedAt && job.confirmedAt < reminderAt) {
        await queueMessage(db, { channel: 'sms', recipient: winner.cleaner.phone, body: tpl.cleanerDayBefore(summary, { start, street: property.street }, link), kind: 'cleaner_day_before', jobId: job.id, cleanerId: winner.cleaner.id }, now, quiet);
        await queueMessage(db, { channel: 'sms', recipient: customer.phone, body: tpl.customerDayBefore(start), kind: 'customer_day_before', jobId: job.id }, now, quiet);
        counts.dayBefore++;
      }
    }

    if (!job.completionReminderAt && now.getTime() > start.getTime() + hours(t.completionReminderAfterHours)) {
      await db.update(jobs).set({ completionReminderAt: now }).where(eq(jobs.id, job.id));
      await queueMessage(db, { channel: 'sms', recipient: winner.cleaner.phone, body: tpl.cleanerCompletionReminder(summary, property.street, link), kind: 'cleaner_completion_reminder', jobId: job.id, cleanerId: winner.cleaner.id }, now, quiet);
      counts.completionReminders++;
    }

    if (!job.completionAlertAt && now.getTime() > start.getTime() + hours(t.completionAlertAfterHours)) {
      await db.update(jobs).set({ completionAlertAt: now }).where(eq(jobs.id, job.id));
      await notifyAdmins(db, settings, 'admin_completion_overdue', tpl.adminCompletionOverdue(summary, winner.cleaner.companyName, adminJobLink(job.id)), job.id, now);
      await addEvent(db, job.id, 'completion_overdue', 'Inte klarmarkerat ett dygn efter starttid');
      counts.completionAlerts++;
    }
  }

  return counts;
}
