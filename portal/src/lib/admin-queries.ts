import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import type { Executor } from '@/db';
import {
  bidSlots,
  bids,
  cleaners,
  customers,
  jobEvents,
  jobInvitations,
  jobs,
  messages,
  properties,
  type JobStatus,
} from '@/db/schema';
import { FlowError } from './notify';

export async function listJobs(db: Executor, statuses?: JobStatus[], limit = 200) {
  const rows = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(statuses ? inArray(jobs.status, statuses) : undefined)
    .orderBy(desc(jobs.createdAt))
    .limit(limit);

  const ids = rows.map((r) => r.job.id);
  const bidCounts = ids.length
    ? await db
        .select({ jobId: bids.jobId, count: sql<number>`count(*)::int` })
        .from(bids)
        .where(and(inArray(bids.jobId, ids), inArray(bids.status, ['active', 'accepted'])))
        .groupBy(bids.jobId)
    : [];
  const inviteCounts = ids.length
    ? await db
        .select({ jobId: jobInvitations.jobId, count: sql<number>`count(*)::int` })
        .from(jobInvitations)
        .where(inArray(jobInvitations.jobId, ids))
        .groupBy(jobInvitations.jobId)
    : [];

  return rows.map((r) => ({
    ...r,
    bidCount: bidCounts.find((b) => b.jobId === r.job.id)?.count ?? 0,
    inviteCount: inviteCounts.find((b) => b.jobId === r.job.id)?.count ?? 0,
  }));
}

export type JobListRow = Awaited<ReturnType<typeof listJobs>>[number];

export async function getJobDetail(db: Executor, jobId: number) {
  const [row] = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(eq(jobs.id, jobId));
  if (!row) throw new FlowError('Jobbet finns inte');

  const invitations = await db
    .select({ inv: jobInvitations, cleaner: cleaners })
    .from(jobInvitations)
    .innerJoin(cleaners, eq(cleaners.id, jobInvitations.cleanerId))
    .where(eq(jobInvitations.jobId, jobId))
    .orderBy(asc(jobInvitations.id));

  const jobBids = await db.select().from(bids).where(eq(bids.jobId, jobId)).orderBy(asc(bids.priceExVatOre));
  const slots = jobBids.length
    ? await db
        .select()
        .from(bidSlots)
        .where(inArray(bidSlots.bidId, jobBids.map((b) => b.id)))
        .orderBy(asc(bidSlots.startsAt))
    : [];

  const events = await db.select().from(jobEvents).where(eq(jobEvents.jobId, jobId)).orderBy(desc(jobEvents.createdAt));
  const jobMessages = await db.select().from(messages).where(eq(messages.jobId, jobId)).orderBy(desc(messages.createdAt));
  const activeCleaners = await db.select().from(cleaners).where(eq(cleaners.status, 'active')).orderBy(asc(cleaners.companyName));

  // Samma kund (alla adresser), eller samma bostad även om kunden angett andra
  // kontaktuppgifter. sameAddress skiljer dem åt: räknade fönster gäller bara bostaden.
  // Gatuadress och postnummer pekar ut ett hus, inte en lägenhet. För lägenheter
  // räknas därför bara kundens egen bostad, så att en grannes antal inte visas.
  const addressPropertyIds =
    row.property.propertyType === 'apartment'
      ? [row.property.id]
      : (
          await db
            .select({ id: properties.id })
            .from(properties)
            .where(
              and(
                eq(properties.postalCode, row.property.postalCode),
                sql`lower(${properties.street}) = lower(${row.property.street})`,
                eq(properties.propertyType, 'house')
              )
            )
        ).map((p) => p.id);
  const previousJobs = (
    await db
      .select({
        id: jobs.id,
        status: jobs.status,
        createdAt: jobs.createdAt,
        propertyId: jobs.propertyId,
        windowCount: jobs.windowCount,
        countedWindowCount: jobs.countedWindowCount,
        completedAt: jobs.completedAt,
      })
      .from(jobs)
      .where(and(or(eq(jobs.customerId, row.customer.id), inArray(jobs.propertyId, addressPropertyIds)), sql`${jobs.id} <> ${jobId}`))
      .orderBy(desc(jobs.createdAt))
  ).map((p) => ({ ...p, sameAddress: addressPropertyIds.includes(p.propertyId) }));

  // Senast räknade antal fönster i bostaden: det jobb som blev klart sist, oavsett när förfrågan kom in.
  const lastCountedAtAddress =
    previousJobs
      .filter((p) => p.sameAddress && p.countedWindowCount && p.completedAt)
      .sort((a, b) => b.completedAt!.getTime() - a.completedAt!.getTime())[0] ?? null;

  return {
    ...row,
    invitations,
    bids: jobBids.map((b) => ({
      bid: b,
      slots: slots.filter((s) => s.bidId === b.id),
      cleaner: invitations.find((i) => i.cleaner.id === b.cleanerId)?.cleaner ?? null,
    })),
    events,
    messages: jobMessages,
    activeCleaners,
    previousJobs,
    lastCountedAtAddress,
  };
}

export async function dashboardCounts(db: Executor) {
  const statusCounts = await db
    .select({ status: jobs.status, count: sql<number>`count(*)::int` })
    .from(jobs)
    .groupBy(jobs.status);
  const pendingCleaners = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(cleaners)
    .where(eq(cleaners.status, 'pending'));
  const failedMessages = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(messages)
    .where(eq(messages.status, 'failed'));
  return {
    byStatus: Object.fromEntries(statusCounts.map((s) => [s.status, s.count])) as Partial<Record<JobStatus, number>>,
    pendingCleaners: pendingCleaners[0]?.count ?? 0,
    failedMessages: failedMessages[0]?.count ?? 0,
  };
}

/** Marginal och antal för jobb med tid i en viss månad (bokade och framåt). */
export async function monthStats(db: Executor, from: Date, to: Date) {
  const [row] = await db
    .select({
      count: sql<number>`count(*)::int`,
      markup: sql<number>`coalesce(sum(${jobs.markupOre}), 0)::int`,
      revenue: sql<number>`coalesce(sum(${jobs.totalExVatOre}), 0)::int`,
    })
    .from(jobs)
    .where(
      and(
        inArray(jobs.status, ['booked', 'done', 'invoiced', 'closed']),
        sql`${jobs.scheduledStart} >= ${from.toISOString()}`,
        sql`${jobs.scheduledStart} < ${to.toISOString()}`
      )
    );
  return row;
}
