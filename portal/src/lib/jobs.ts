import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { DB, Executor, Tx } from '@/db';
import {
  bidSlots,
  bids,
  cleaners,
  customers,
  jobInvitations,
  jobs,
  messages,
  properties,
  type Bid,
  type BidSlot,
  type Cleaner,
  type Customer,
  type Job,
  type JobInvitation,
  type JobStatus,
  type Property,
  type PropertyType,
  type RutBuyer,
} from '@/db/schema';
import { attributionSchema } from './attribution';
import { MAX_WINDOWS } from './constants';
import { encryptPii, parseToken, randomSalt, verifyToken } from './crypto';
import { formatKr } from './money';
import { addEvent, FlowError, notifyAdmins, quietHours } from './notify';
import { queueMessage } from './messaging/outbox';
import { customerPrice, priceFromCustomerPays, rangeCheck, rangeText, riktprisOre, siteMinOre, suggestedMarkupOre } from './pricing';
import { getSettings, type AppSettings } from './settings';
import { tpl, type JobSummary } from './templates';
import { formatSlot, hours, minutes } from './time';
import { adminJobLink, invitationLink, offerLink } from './urls';
import {
  isAdultForRut,
  normalizePhone,
  normalizePostalCode,
  parsePersonnummer,
  postalCodeMatches,
} from './validation';

export { FlowError };

// ---------------------------------------------------------------------------
// Inläsning
// ---------------------------------------------------------------------------

export function summarize(job: Job, property: Property): JobSummary {
  return {
    id: job.id,
    windowCount: job.windowCount,
    cleaningSides: job.cleaningSides,
    hasSprojs: job.hasSprojs,
    propertyType: property.propertyType,
    city: property.city,
  };
}

/**
 * Låser jobbets rad (SELECT … FOR NO KEY UPDATE) i en transaktion. Allt som ändrar
 * bud, offert eller bokning tar låset först, så att de inte kan korsa varandra.
 * NO KEY UPDATE räcker eftersom ingen ändrar jobbets nyckel, och det blockerar inte
 * nyckelkontroller (FOR KEY SHARE) när andra transaktioner skriver rader som pekar på jobbet.
 */
export async function lockJob(tx: Tx, jobId: number) {
  const [row] = await tx.select({ id: jobs.id }).from(jobs).where(eq(jobs.id, jobId)).for('no key update');
  if (!row) throw new FlowError('Jobbet finns inte');
}

/** Utskick som hör till en offert till kunden. */
const OFFER_MESSAGE_KINDS = ['customer_offer', 'customer_offer_email', 'customer_offer_reminder'];

/** Stoppar köade (ännu ej skickade) meddelanden för ett jobb, alla eller av vissa slag. */
async function cancelQueuedMessages(tx: Tx, jobId: number, kinds?: string[]) {
  await tx
    .update(messages)
    .set({ status: 'cancelled' })
    .where(and(eq(messages.jobId, jobId), eq(messages.status, 'queued'), kinds ? inArray(messages.kind, kinds) : undefined));
}

async function loadJob(db: Executor, jobId: number) {
  const [row] = await db
    .select({ job: jobs, property: properties, customer: customers })
    .from(jobs)
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .innerJoin(customers, eq(customers.id, jobs.customerId))
    .where(eq(jobs.id, jobId));
  if (!row) throw new FlowError('Jobbet finns inte');
  return row;
}

async function loadBidWithSlots(db: Executor, bidId: number) {
  const [bid] = await db.select().from(bids).where(eq(bids.id, bidId));
  if (!bid) return null;
  const slots = await db.select().from(bidSlots).where(eq(bidSlots.bidId, bidId)).orderBy(asc(bidSlots.startsAt));
  return { bid, slots };
}

async function invitationFor(db: Executor, jobId: number, cleanerId: number) {
  const [inv] = await db
    .select()
    .from(jobInvitations)
    .where(and(eq(jobInvitations.jobId, jobId), eq(jobInvitations.cleanerId, cleanerId)));
  return inv ?? null;
}

// ---------------------------------------------------------------------------
// 1. Ny förfrågan
// ---------------------------------------------------------------------------

export const intakeSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(6).max(60),
  street: z.string().trim().min(2).max(200),
  postalCode: z.string().trim().min(5).max(10),
  city: z.string().trim().min(1).max(100),
  propertyType: z.enum(['house', 'apartment']),
  windowCount: z.number().int().positive().max(MAX_WINDOWS),
  cleaningSides: z.enum(['outside', 'both', 'all']),
  hasSprojs: z.boolean().optional().default(false),
  message: z.string().trim().max(10000).optional().nullable(),
  sourcePage: z.string().trim().max(500).optional().nullable(),
  attribution: attributionSchema.optional().nullable().catch(null),
});

export type IntakeInput = z.input<typeof intakeSchema>;

/**
 * Hittar eller skapar kund och adress för en förfrågan eller en manuell bokning.
 * Formuläret är öppet för alla, så en befintlig kund återanvänds bara när
 * både telefon och e-post stämmer, och kundens uppgifter skrivs aldrig
 * över. Annars kunde den som känner till ett nummer byta e-post på en
 * annan kund och få dennes offerter och bokningslänkar.
 */
async function upsertCustomerAndProperty(
  tx: Tx,
  input: { name: string; email: string; street: string; city: string; propertyType: PropertyType },
  phone: string,
  postalCode: string
) {
  let [customer] = await tx
    .select()
    .from(customers)
    .where(and(eq(customers.phone, phone), sql`lower(${customers.email}) = lower(${input.email})`))
    .limit(1);
  if (!customer) {
    [customer] = await tx.insert(customers).values({ name: input.name, email: input.email, phone }).returning();
  }

  let [property] = await tx
    .select()
    .from(properties)
    .where(
      and(
        eq(properties.customerId, customer.id),
        eq(properties.postalCode, postalCode),
        sql`lower(${properties.street}) = lower(${input.street})`
      )
    )
    .limit(1);
  if (property) {
    if (property.propertyType !== input.propertyType || property.city !== input.city) {
      [property] = await tx
        .update(properties)
        .set({ propertyType: input.propertyType, city: input.city })
        .where(eq(properties.id, property.id))
        .returning();
    }
  } else {
    [property] = await tx
      .insert(properties)
      .values({
        customerId: customer.id,
        street: input.street,
        postalCode,
        city: input.city,
        propertyType: input.propertyType,
      })
      .returning();
  }
  return { customer, property };
}

export async function createJobFromIntake(db: DB, raw: IntakeInput, now = new Date()) {
  const input = intakeSchema.parse(raw);
  const phone = normalizePhone(input.phone);
  if (!phone) throw new FlowError('Ogiltigt telefonnummer');
  const postalCode = normalizePostalCode(input.postalCode);
  if (!postalCode) throw new FlowError('Ogiltigt postnummer');
  const settings = await getSettings(db);

  const created = await db.transaction(async (tx) => {
    // Likadana förfrågningar som kommer samtidigt (dubbelklick, omförsök) tar
    // samma transaktionslås och hanteras efter varandra, så att den andra hittar
    // den första kunden och jobbet och blir en dubblett i stället för ett nytt jobb.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`intake:${phone}:${input.email.toLowerCase()}`}))`);
    const { customer, property } = await upsertCustomerAndProperty(tx, input, phone, postalCode);

    // Samma förfrågan två gånger inom 10 minuter (t.ex. dubbelklick eller omförsök) blir ett jobb.
    const [duplicate] = await tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.customerId, customer.id),
          eq(jobs.propertyId, property.id),
          eq(jobs.windowCount, input.windowCount),
          eq(jobs.cleaningSides, input.cleaningSides),
          eq(jobs.hasSprojs, input.hasSprojs),
          gt(jobs.createdAt, new Date(now.getTime() - minutes(10)))
        )
      )
      .limit(1);
    if (duplicate) return { job: duplicate, property, customer, duplicate: true };

    const [job] = await tx
      .insert(jobs)
      .values({
        customerId: customer.id,
        propertyId: property.id,
        windowCount: input.windowCount,
        cleaningSides: input.cleaningSides,
        hasSprojs: input.hasSprojs,
        customerMessage: input.message || null,
        sourcePage: input.sourcePage || null,
        attribution: input.attribution ?? null,
        riktprisOre: riktprisOre(input, settings.pricing),
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    await addEvent(tx, job.id, 'created', 'Förfrågan inkom från rutputs.nu', 'customer');

    // Förfrågningar till putsarna och notisen till dig sparas i samma
    // transaktion som jobbet. Misslyckas något finns inget halvt jobb, och ett
    // omförsök skapar jobbet på nytt i stället för att träffa dubblettkontrollen.
    let invited = 0;
    if (settings.autoSendInvitations) {
      const eligible = await eligibleCleaners(tx, postalCode);
      invited = (await sendInvitationsLocked(tx, job.id, eligible.map((c) => c.id), now, 'system', settings)).length;
    }
    await notifyAdmins(tx, settings, 'admin_new_job', tpl.adminNewJob(summarize(job, property), invited, adminJobLink(job.id)), job.id, now);
    return { job, property, customer, duplicate: false, invited };
  });

  return {
    jobId: created.job.id,
    propertyId: created.property.id,
    invited: created.duplicate ? 0 : (created.invited ?? 0),
    duplicate: created.duplicate,
  };
}

/** Aktiva putsare som täcker postnumret. */
export async function eligibleCleaners(db: Executor, postalCode: string) {
  const active = await db.select().from(cleaners).where(eq(cleaners.status, 'active'));
  return active.filter((c) => c.coversAllAreas || postalCodeMatches(postalCode, c.postalPrefixes));
}

// ---------------------------------------------------------------------------
// 2. Förfrågan till putsare
// ---------------------------------------------------------------------------

const OPEN_FOR_BIDS: JobStatus[] = ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times'];

export async function sendInvitations(db: DB, jobId: number, cleanerIds: number[], now = new Date(), actor = 'system') {
  const settings = await getSettings(db);
  return db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    return sendInvitationsLocked(tx, jobId, cleanerIds, now, actor, settings);
  });
}

/** Skapar förfrågningar och köar utskicken. Körs i anroparens transaktion. */
async function sendInvitationsLocked(tx: Tx, jobId: number, cleanerIds: number[], now: Date, actor: string, settings: AppSettings) {
  const { job, property } = await loadJob(tx, jobId);
  if (!OPEN_FOR_BIDS.includes(job.status)) throw new FlowError('Jobbet tar inte emot fler bud');
  if (!cleanerIds.length) return [];

  const quiet = quietHours(settings);
  const existing = await tx.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId));
  const newIds = cleanerIds.filter((id) => !existing.some((e) => e.cleanerId === id));
  if (!newIds.length) return [];
  const targets = await tx
    .select()
    .from(cleaners)
    .where(and(inArray(cleaners.id, newIds), eq(cleaners.status, 'active')));

  const summary = summarize(job, property);
  const created: JobInvitation[] = [];
  let firstSend: Date | null = null;

  for (const cleaner of targets) {
    const [inv] = await tx
      .insert(jobInvitations)
      .values({ jobId, cleanerId: cleaner.id, tokenSalt: randomSalt() })
      .returning();
    const link = invitationLink(inv);
    const sms = await queueMessage(
      tx,
      { channel: 'sms', recipient: cleaner.phone, body: tpl.cleanerInvitationSms(summary, link), kind: 'cleaner_invitation', jobId, cleanerId: cleaner.id },
      now,
      quiet
    );
    const mail = tpl.cleanerInvitationEmail(summary, property.street, link);
    await queueMessage(
      tx,
      { channel: 'email', recipient: cleaner.email, subject: mail.subject, body: mail.body, kind: 'cleaner_invitation_email', jobId, cleanerId: cleaner.id, notBefore: sms.sendAfter },
      now,
      quiet
    );
    const [updated] = await tx
      .update(jobInvitations)
      .set({ sentAt: sms.sendAfter })
      .where(eq(jobInvitations.id, inv.id))
      .returning();
    created.push(updated);
    if (!firstSend || sms.sendAfter < firstSend) firstSend = sms.sendAfter;
  }

  if (created.length) {
    if (job.status === 'new' || !job.bidDeadline) {
      await tx
        .update(jobs)
        .set({
          status: job.status === 'new' ? 'awaiting_bids' : job.status,
          bidDeadline: new Date((firstSend ?? now).getTime() + hours(settings.timing.bidWindowHours)),
          updatedAt: now,
        })
        .where(eq(jobs.id, jobId));
    }
    await addEvent(
      tx,
      jobId,
      'invited',
      `Förfrågan skickad till ${targets.map((c) => c.companyName).join(', ')}`,
      actor
    );
  }
  return created;
}

/**
 * Förfrågan bakom en SMS-länk. Används av både sidan och dess actions.
 * Länkar till avvisade putsare fungerar inte (deras salt byts också vid avvisning).
 */
export async function getInvitationByToken(db: Executor, token: string) {
  const parsed = parseToken(token);
  if (!parsed) return null;
  const [row] = await db
    .select({ inv: jobInvitations, cleanerStatus: cleaners.status })
    .from(jobInvitations)
    .innerJoin(cleaners, eq(cleaners.id, jobInvitations.cleanerId))
    .where(eq(jobInvitations.id, parsed.id));
  if (!row || !verifyToken('inv', row.inv.id, row.inv.tokenSalt, parsed.sig)) return null;
  if (row.cleanerStatus === 'rejected') return null;
  return row.inv;
}

export interface CleanerJobView {
  invitation: JobInvitation;
  cleaner: Cleaner;
  job: Job;
  property: Property;
  /** Bara när putsaren har fått jobbet. */
  customer: Customer | null;
  bid: Bid | null;
  slots: BidSlot[];
  isChosen: boolean;
  /** Vad putsaren kan göra just nu. */
  mode: 'bid' | 'new_times' | 'waiting' | 'booked' | 'done' | 'closed';
  selectedSlot: BidSlot | null;
}

export async function getCleanerJobView(db: Executor, invitationId: number, now = new Date()): Promise<CleanerJobView> {
  const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.id, invitationId));
  if (!inv) throw new FlowError('Förfrågan finns inte');
  const [cleaner] = await db.select().from(cleaners).where(eq(cleaners.id, inv.cleanerId));
  const { job, property, customer } = await loadJob(db, inv.jobId);
  const [bid] = await db.select().from(bids).where(eq(bids.invitationId, inv.id));
  const slots = bid
    ? await db.select().from(bidSlots).where(eq(bidSlots.bidId, bid.id)).orderBy(asc(bidSlots.startsAt))
    : [];
  const isChosen = !!bid && job.chosenBidId === bid.id;

  let mode: CleanerJobView['mode'] = 'closed';
  if (inv.status === 'won') {
    mode = job.status === 'booked' ? 'booked' : ['done', 'invoiced', 'closed'].includes(job.status) ? 'done' : 'closed';
  } else if (isChosen && job.status === 'needs_new_times') {
    mode = 'new_times';
  } else if (isChosen && job.status === 'offer_sent') {
    mode = 'waiting';
  } else if (['pending', 'bid'].includes(inv.status) && OPEN_FOR_BIDS.includes(job.status)) {
    mode = 'bid';
  }

  if (!inv.viewedAt) {
    await db.update(jobInvitations).set({ viewedAt: now }).where(eq(jobInvitations.id, inv.id));
  }

  return {
    invitation: inv,
    cleaner,
    job,
    property,
    customer: inv.status === 'won' ? customer : null,
    bid: bid ?? null,
    slots,
    isChosen,
    mode,
    selectedSlot: slots.find((s) => s.id === job.selectedSlotId) ?? null,
  };
}

// ---------------------------------------------------------------------------
// 3. Bud från putsaren
// ---------------------------------------------------------------------------

export interface BidInput {
  priceExVatOre: number;
  slots: Date[];
  comment?: string | null;
}

function validateSlots(slots: Date[], now: Date) {
  const unique = Array.from(new Map(slots.map((s) => [s.getTime(), s])).values()).sort(
    (a, b) => a.getTime() - b.getTime()
  );
  if (unique.length < 1) throw new FlowError('Ange minst en tid');
  if (unique.length > 3) throw new FlowError('Ange högst tre tider');
  for (const s of unique) {
    if (s.getTime() < now.getTime() + hours(2)) throw new FlowError('Tiderna måste ligga minst två timmar fram i tiden');
    if (s.getTime() > now.getTime() + hours(24 * 90)) throw new FlowError('Tiderna får ligga högst 90 dagar fram');
  }
  return unique;
}

async function replaceSlots(db: Executor, bidId: number, slots: Date[]) {
  await db.delete(bidSlots).where(eq(bidSlots.bidId, bidId));
  await db.insert(bidSlots).values(slots.map((startsAt) => ({ bidId, startsAt })));
}

export async function submitBid(db: DB, invitationId: number, input: BidInput, now = new Date()) {
  const settings = await getSettings(db);
  const slots = validateSlots(input.slots, now);
  // Läget kontrolleras och budet skrivs under jobbets radlås, så att en offert
  // inte kan skickas på budet mitt emellan (då skulle priset ändras under den).
  return db.transaction(async (tx) => {
    const [inv] = await tx.select({ jobId: jobInvitations.jobId }).from(jobInvitations).where(eq(jobInvitations.id, invitationId));
    if (!inv) throw new FlowError('Förfrågan finns inte');
    await lockJob(tx, inv.jobId);
    const view = await getCleanerJobView(tx, invitationId, now);
    const { job, property, invitation, cleaner } = view;
    const summary = summarize(job, property);

    if (view.mode === 'new_times' && view.bid) {
      // Putsaren föreslår nya tider på ett redan valt bud. Priset ligger fast.
      await replaceSlots(tx, view.bid.id, slots);
      await tx.update(bids).set({ updatedAt: now }).where(eq(bids.id, view.bid.id));
      await addEvent(tx, job.id, 'new_times', `${cleaner.companyName} föreslog nya tider: ${slots.map(formatSlot).join(', ')}`, `cleaner:${cleaner.id}`);
      await sendOfferLocked(tx, job.id, view.bid.id, { markupOre: job.markupOre ?? undefined, actor: `cleaner:${cleaner.id}` }, now, settings);
      return { bidId: view.bid.id, resentOffer: true };
    }

    if (view.mode === 'waiting') {
      throw new FlowError('Ditt pris har redan skickats till kunden. Kontakta Rutputs om något behöver ändras.');
    }
    if (view.mode !== 'bid') throw new FlowError('Förfrågan är stängd');

    if (!Number.isInteger(input.priceExVatOre) || input.priceExVatOre < 10000 || input.priceExVatOre > 10_000_000) {
      throw new FlowError('Ange ett pris mellan 100 och 100 000 kr');
    }
    const comment = input.comment?.trim().slice(0, 1000) || null;

    let bid = view.bid;
    if (bid) {
      [bid] = await tx
        .update(bids)
        .set({ priceExVatOre: input.priceExVatOre, comment, status: 'active', updatedAt: now })
        .where(eq(bids.id, bid.id))
        .returning();
    } else {
      [bid] = await tx
        .insert(bids)
        .values({ jobId: job.id, cleanerId: cleaner.id, invitationId: invitation.id, priceExVatOre: input.priceExVatOre, comment, createdAt: now, updatedAt: now })
        .returning();
    }
    await replaceSlots(tx, bid.id, slots);
    await tx.update(jobInvitations).set({ status: 'bid' }).where(eq(jobInvitations.id, invitation.id));

    const preview = priceForBid(input.priceExVatOre, property.propertyType, settings);
    const range = rangeCheck(preview.customerPaysOre, property.propertyType, settings.pricing);
    await addEvent(
      tx,
      job.id,
      view.bid ? 'bid_updated' : 'bid',
      `${cleaner.companyName} ${view.bid ? 'ändrade sitt bud till' : 'lämnade bud:'} ${formatKr(input.priceExVatOre)} exkl. moms, ${slots.length} tid${slots.length > 1 ? 'er' : ''}`,
      `cleaner:${cleaner.id}`
    );
    await notifyAdmins(
      tx,
      settings,
      'admin_new_bid',
      tpl.adminNewBid(summary, cleaner.companyName, input.priceExVatOre, preview.customerPaysOre, preview.raisedToMinimum ? 'höjt till hemsidans lägsta pris' : rangeText(range, true), adminJobLink(job.id)),
      job.id,
      now
    );
    return { bidId: bid.id, resentOffer: false };
  });
}

export async function declineInvitation(db: DB, invitationId: number, reason: string | null, now = new Date()) {
  // Under jobbets radlås: annars kunde ett nej skriva över en bokning som
  // hann bli klar mellan kontrollen och uppdateringen.
  await db.transaction(async (tx) => {
    const [inv] = await tx.select({ jobId: jobInvitations.jobId }).from(jobInvitations).where(eq(jobInvitations.id, invitationId));
    if (!inv) throw new FlowError('Förfrågan finns inte');
    await lockJob(tx, inv.jobId);
    const view = await getCleanerJobView(tx, invitationId, now);
    if (view.mode !== 'bid') throw new FlowError('Förfrågan är redan stängd');
    await tx
      .update(jobInvitations)
      .set({ status: 'declined', declinedAt: now, declineReason: reason?.trim().slice(0, 500) || null })
      .where(and(eq(jobInvitations.id, invitationId), inArray(jobInvitations.status, ['pending', 'bid'])));
    if (view.bid) {
      await tx
        .update(bids)
        .set({ status: 'withdrawn', updatedAt: now })
        .where(and(eq(bids.id, view.bid.id), eq(bids.status, 'active')));
    }
    await addEvent(
      tx,
      view.job.id,
      'declined',
      `${view.cleaner.companyName} tackade nej${reason ? `: ${reason}` : ''}`,
      `cleaner:${view.cleaner.id}`
    );
  });
}

// ---------------------------------------------------------------------------
// 4. Offert till kunden
// ---------------------------------------------------------------------------

/** Kundpris för ett bud: föreslaget (eller angivet) pålägg, men aldrig under hemsidans lägsta pris. */
export function priceForBid(bidOre: number, propertyType: PropertyType, settings: AppSettings, markupOre?: number) {
  return customerPrice(
    bidOre,
    markupOre ?? suggestedMarkupOre(bidOre, settings.pricing),
    settings.pricing,
    true,
    siteMinOre(propertyType, settings.pricing)
  );
}

export async function sendOffer(
  db: DB,
  jobId: number,
  bidId: number,
  opts: { markupOre?: number; actor?: string } = {},
  now = new Date()
) {
  const settings = await getSettings(db);
  // Jobbets rad låses så att offerten inte kan krocka med en samtidig bokning,
  // ett ändrat bud eller en avbokning: läget läses först när låset är taget.
  return db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    return sendOfferLocked(tx, jobId, bidId, opts, now, settings);
  });
}

/** Skickar offerten. Anroparen måste hålla jobbets radlås (lockJob) i samma transaktion. */
async function sendOfferLocked(
  tx: Tx,
  jobId: number,
  bidId: number,
  opts: { markupOre?: number; actor?: string },
  now: Date,
  settings: AppSettings
) {
  const { job, property, customer } = await loadJob(tx, jobId);
  if (!['awaiting_bids', 'offer_sent', 'needs_new_times'].includes(job.status)) {
    throw new FlowError('Offert kan inte skickas i jobbets nuvarande läge');
  }
  const loaded = await loadBidWithSlots(tx, bidId);
  if (!loaded || loaded.bid.jobId !== jobId || loaded.bid.status !== 'active') throw new FlowError('Budet är inte aktivt');
  const futureSlots = loaded.slots.filter((s) => s.startsAt.getTime() > now.getTime() + hours(2));
  if (!futureSlots.length) throw new FlowError('Budet har inga kommande tider kvar – be putsaren om nya tider');
  if (opts.markupOre !== undefined && (opts.markupOre < 0 || opts.markupOre > 500_000)) {
    throw new FlowError('Ogiltigt pålägg');
  }

  const price = priceForBid(loaded.bid.priceExVatOre, property.propertyType, settings, opts.markupOre);
  const salt = job.offerTokenSalt ?? randomSalt();
  const [updated] = await tx
    .update(jobs)
    .set({
      status: 'offer_sent',
      chosenBidId: bidId,
      markupOre: price.markupOre,
      totalExVatOre: price.totalExVatOre,
      totalInclVatOre: price.totalInclVatOre,
      rutDeductionOre: price.rutDeductionOre,
      customerPaysOre: price.customerPaysOre,
      useRut: true,
      offerTokenSalt: salt,
      offerSentAt: now,
      offerExpiresAt: new Date(now.getTime() + hours(settings.timing.offerValidHours)),
      offerReminderAt: null,
      offerExpiredAlertAt: null,
      noTimeFitsAt: null,
      updatedAt: now,
    })
    .where(and(eq(jobs.id, jobId), inArray(jobs.status, ['awaiting_bids', 'offer_sent', 'needs_new_times'])))
    .returning();
  if (!updated) throw new FlowError('Jobbet har ändrats – ladda om sidan');

  // Äldre offertutskick som fortfarande ligger i kön (t.ex. med ett annat pris) ersätts av detta.
  await cancelQueuedMessages(tx, jobId, OFFER_MESSAGE_KINDS);
  const link = offerLink(updated)!;
  const priceText = `${formatKr(price.customerPaysOre)} efter RUT-avdrag`;
  const quiet = quietHours(settings);
  await queueMessage(
    tx,
    { channel: 'sms', recipient: customer.phone, body: tpl.customerOfferSms(customer.name, priceText, link), kind: 'customer_offer', jobId },
    now,
    quiet
  );
  const mail = tpl.customerOfferEmail(
    customer.name,
    summarize(job, property),
    { priceText, fullPrice: price.totalInclVatOre, slots: futureSlots.map((s) => s.startsAt), validUntil: updated.offerExpiresAt! },
    link
  );
  await queueMessage(
    tx,
    { channel: 'email', recipient: customer.email, subject: mail.subject, body: mail.body, kind: 'customer_offer_email', jobId },
    now,
    quiet
  );

  const [cleaner] = await tx.select().from(cleaners).where(eq(cleaners.id, loaded.bid.cleanerId));
  await addEvent(
    tx,
    jobId,
    'offer_sent',
    `Offert skickad till kunden: ${priceText} (bud ${formatKr(loaded.bid.priceExVatOre)} från ${cleaner?.companyName ?? 'putsare'} + pålägg ${formatKr(price.markupOre)}, exkl. moms)`,
    opts.actor ?? 'admin'
  );
  return { link, price };
}

export async function withdrawOffer(db: DB, jobId: number, now = new Date()) {
  await db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    const [updated] = await tx
      .update(jobs)
      .set({
        status: 'awaiting_bids',
        chosenBidId: null,
        markupOre: null,
        totalExVatOre: null,
        totalInclVatOre: null,
        rutDeductionOre: null,
        customerPaysOre: null,
        offerSentAt: null,
        offerExpiresAt: null,
        updatedAt: now,
      })
      .where(and(eq(jobs.id, jobId), inArray(jobs.status, ['offer_sent', 'needs_new_times'])))
      .returning();
    if (!updated) throw new FlowError('Det finns ingen aktiv offert att dra tillbaka');
    // En offert som köats till morgonen (tysta timmar) ska inte gå ut efter att den dragits tillbaka.
    await cancelQueuedMessages(tx, jobId, OFFER_MESSAGE_KINDS);
    await addEvent(tx, jobId, 'offer_withdrawn', 'Offerten drogs tillbaka', 'admin');
  });
}

export async function getJobByOfferToken(db: Executor, token: string) {
  const parsed = parseToken(token);
  if (!parsed) return null;
  const [job] = await db.select().from(jobs).where(eq(jobs.id, parsed.id));
  if (!job || !verifyToken('offer', job.id, job.offerTokenSalt, parsed.sig)) return null;
  return job;
}

export async function getOfferView(db: Executor, jobId: number, now = new Date()) {
  const { job, property, customer } = await loadJob(db, jobId);
  const loaded = job.chosenBidId ? await loadBidWithSlots(db, job.chosenBidId) : null;
  const slots = loaded?.slots ?? [];
  const bookableSlots = slots.filter((s) => s.startsAt.getTime() > now.getTime() + hours(1));
  const expired = !!job.offerExpiresAt && job.offerExpiresAt < now;
  return {
    job,
    property,
    customer,
    bookableSlots,
    selectedSlot: slots.find((s) => s.id === job.selectedSlotId) ?? null,
    expired,
  };
}

// ---------------------------------------------------------------------------
// 5. Kunden bokar
// ---------------------------------------------------------------------------

export interface BookingInput {
  /** offerSentAt (ms) för offerten kunden såg. Bokningen avvisas om offerten skickats om sedan dess. */
  offerRevision: number;
  slotId: number;
  useRut: boolean;
  buyers: { personnummer: string; sharePercent: number }[];
  accessInfo?: string | null;
  acceptedTerms: boolean;
}

/** Personnummer och andelar för RUT-avdraget: en eller två vuxna personer, tillsammans 100 %. */
function parseRutBuyers(buyers: { personnummer: string; sharePercent: number }[], now: Date): RutBuyer[] {
  if (buyers.length < 1 || buyers.length > 2) throw new FlowError('Ange en eller två personer för RUT-avdraget');
  const seen = new Set<string>();
  const parsed = buyers.map((b) => {
    const p = parsePersonnummer(b.personnummer, now);
    if (!p) throw new FlowError(`Personnumret ${b.personnummer} är inte giltigt`);
    if (!isAdultForRut(p, now)) throw new FlowError('RUT-avdrag kräver att du fyller minst 18 år i år');
    if (seen.has(p.normalized)) throw new FlowError('Samma personnummer har angetts två gånger');
    seen.add(p.normalized);
    return { pnrEnc: encryptPii(p.normalized), pnrMasked: p.masked, sharePercent: b.sharePercent };
  });
  const total = parsed.reduce((sum, b) => sum + b.sharePercent, 0);
  if (parsed.length === 1) parsed[0].sharePercent = 100;
  else if (total !== 100 || parsed.some((b) => b.sharePercent <= 0)) throw new FlowError('Fördelningen av RUT-avdraget ska bli 100 %');
  return parsed;
}

export async function confirmBooking(db: DB, jobId: number, input: BookingInput, now = new Date()) {
  const view = await getOfferView(db, jobId, now);
  const { job, property, customer } = view;
  if (job.status === 'booked') throw new FlowError('Bokningen är redan bekräftad');
  if (job.status !== 'offer_sent') throw new FlowError('Offerten är inte längre aktuell');
  if (view.expired) throw new FlowError('Offerten har gått ut. Kontakta oss så tar vi fram nya tider.');
  if (!job.offerSentAt || job.offerSentAt.getTime() !== input.offerRevision) {
    throw new FlowError('Offerten har uppdaterats sedan du öppnade sidan. Ladda om sidan och kontrollera pris och tider.');
  }
  if (!input.acceptedTerms) throw new FlowError('Du behöver godkänna villkoren');
  const slot = view.bookableSlots.find((s) => s.id === input.slotId);
  if (!slot) throw new FlowError('Välj en av de lediga tiderna');

  const rutBuyers = input.useRut ? parseRutBuyers(input.buyers, now) : null;

  const totalIncl = job.totalInclVatOre ?? 0;
  const customerPaysOre = input.useRut ? (job.customerPaysOre ?? totalIncl) : totalIncl;
  const settings = await getSettings(db);
  // Bokning, bud, förfrågningar och utskick sparas tillsammans: går något fel
  // är inget bokat och kunden kan försöka igen.
  return db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    const [updated] = await tx
      .update(jobs)
      .set({
        status: 'booked',
        selectedSlotId: slot.id,
        scheduledStart: slot.startsAt,
        confirmedAt: now,
        useRut: input.useRut,
        rutBuyers,
        customerPaysOre,
        rutDeductionOre: totalIncl - customerPaysOre,
        accessInfo: input.accessInfo?.trim().slice(0, 500) || null,
        updatedAt: now,
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.status, 'offer_sent'), eq(jobs.offerSentAt, new Date(input.offerRevision))))
      .returning();
    if (!updated) throw new FlowError('Bokningen kunde inte genomföras – ladda om sidan och försök igen');
    // Köade offertutskick och påminnelser om offerten behövs inte längre.
    await cancelQueuedMessages(tx, jobId, OFFER_MESSAGE_KINDS);

    const quiet = quietHours(settings);
    const summary = summarize(job, property);
    const chosenBidId = job.chosenBidId!;
    const [chosenBid] = await tx.update(bids).set({ status: 'accepted', updatedAt: now }).where(eq(bids.id, chosenBidId)).returning();
    await tx
      .update(bids)
      .set({ status: 'rejected', updatedAt: now })
      .where(and(eq(bids.jobId, jobId), eq(bids.status, 'active')));

    const invitations = await tx.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId));
    const [winner] = await tx.select().from(cleaners).where(eq(cleaners.id, chosenBid.cleanerId));
    for (const inv of invitations) {
      if (inv.id === chosenBid.invitationId) {
        await tx.update(jobInvitations).set({ status: 'won' }).where(eq(jobInvitations.id, inv.id));
        const link = invitationLink(inv);
        await queueMessage(
          tx,
          {
            channel: 'sms',
            recipient: winner.phone,
            body: tpl.cleanerWonSms(summary, { start: slot.startsAt, street: property.street, customerName: customer.name, customerPhone: customer.phone }, link),
            kind: 'cleaner_won',
            jobId,
            cleanerId: winner.id,
          },
          now,
          quiet
        );
        const mail = tpl.cleanerWonEmail(
          summary,
          {
            start: slot.startsAt,
            street: property.street,
            postalCode: property.postalCode,
            customerName: customer.name,
            customerPhone: customer.phone,
            customerEmail: customer.email,
            accessInfo: updated.accessInfo,
            customerMessage: job.customerMessage,
            priceExVat: chosenBid.priceExVatOre,
          },
          link
        );
        await queueMessage(
          tx,
          { channel: 'email', recipient: winner.email, subject: mail.subject, body: mail.body, kind: 'cleaner_won_email', jobId, cleanerId: winner.id },
          now,
          quiet
        );
      } else if (inv.status === 'bid') {
        await tx.update(jobInvitations).set({ status: 'lost' }).where(eq(jobInvitations.id, inv.id));
        const [loser] = await tx.select().from(cleaners).where(eq(cleaners.id, inv.cleanerId));
        if (loser) {
          await queueMessage(
            tx,
            { channel: 'sms', recipient: loser.phone, body: tpl.cleanerLost(summary), kind: 'cleaner_lost', jobId, cleanerId: loser.id },
            now,
            quiet
          );
        }
      } else if (inv.status === 'pending') {
        await tx.update(jobInvitations).set({ status: 'withdrawn' }).where(eq(jobInvitations.id, inv.id));
      }
    }

    await tx.update(customers).set({ preferredCleanerId: winner.id }).where(eq(customers.id, customer.id));

    const link = offerLink(updated)!;
    await queueMessage(
      tx,
      { channel: 'sms', recipient: customer.phone, body: tpl.customerBookedSms(slot.startsAt), kind: 'customer_booked', jobId },
      now,
      quiet
    );
    const mail = tpl.customerBookedEmail(
      customer.name,
      summary,
      { start: slot.startsAt, street: property.street, customerPays: customerPaysOre, fullPrice: totalIncl, useRut: input.useRut },
      link
    );
    await queueMessage(
      tx,
      { channel: 'email', recipient: customer.email, subject: mail.subject, body: mail.body, kind: 'customer_booked_email', jobId },
      now,
      quiet
    );
    await notifyAdmins(tx, settings, 'admin_booked', tpl.adminBooked(summary, slot.startsAt, winner.companyName, adminJobLink(jobId)), jobId, now);
    await addEvent(
      tx,
      jobId,
      'booked',
      `Kunden bokade ${formatSlot(slot.startsAt)} med ${winner.companyName}${input.useRut ? '' : ' (utan RUT-avdrag)'}`,
      'customer'
    );
    return updated;
  });
}

// ---------------------------------------------------------------------------
// Manuell bokning: jobb som bokades utanför portalen (t.ex. innan den fanns)
// ---------------------------------------------------------------------------

export interface ManualBookingInput extends IntakeInput {
  cleanerId: number;
  /** Putsarens pris exkl. moms. */
  cleanerPriceOre: number;
  /** Det kunden har kommit överens om att betala: efter RUT med avdrag, annars inkl. moms. Null = påläggsformeln. */
  customerPaysOre: number | null;
  useRut: boolean;
  buyers: { personnummer: string; sharePercent: number }[];
  start: Date;
  accessInfo?: string | null;
  /** Bekräftelse och påminnelse till kunden. Annars hör kunden av oss först när jobbet är utfört. */
  notifyCustomer: boolean;
}

/** Priserna för en manuell bokning: kundens överenskomna pris, eller påläggsformeln om inget pris anges. */
export function manualBookingPrice(
  cleanerPriceOre: number,
  customerPaysOre: number | null,
  useRut: boolean,
  propertyType: PropertyType,
  settings: AppSettings
) {
  if (customerPaysOre === null) {
    return customerPrice(
      cleanerPriceOre,
      suggestedMarkupOre(cleanerPriceOre, settings.pricing),
      settings.pricing,
      useRut,
      useRut ? siteMinOre(propertyType, settings.pricing) : 0
    );
  }
  if (!Number.isInteger(customerPaysOre) || customerPaysOre <= 0) throw new FlowError('Ange vad kunden betalar');
  const price = priceFromCustomerPays(cleanerPriceOre, customerPaysOre, useRut);
  if (!price) throw new FlowError(`Kundpriset täcker inte putsarens pris (${formatKr(cleanerPriceOre)} exkl. moms)`);
  return price;
}

/**
 * Lägger in ett jobb som redan är bokat: kund, adress och putsarens accepterade
 * bud och tid. Putsaren får samma SMS och mejl som när en kund bokar. Kunden
 * får inget förrän jobbet är utfört (tack-SMS:et), om inte notifyCustomer anges.
 */
const FIELD_LABELS: Record<string, string> = {
  name: 'Namn',
  email: 'E-post',
  phone: 'Mobilnummer',
  street: 'Gatuadress',
  postalCode: 'Postnummer',
  city: 'Ort',
  propertyType: 'Bostad',
  windowCount: 'Antal fönster',
  cleaningSides: 'Sidor',
  message: 'Meddelande',
};

export async function createManualBooking(db: DB, raw: ManualBookingInput, actor: string, now = new Date()) {
  const parsed = intakeSchema.safeParse(raw);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? '');
    throw new FlowError(`Kontrollera fältet ${FIELD_LABELS[field] ?? field}`);
  }
  const input = parsed.data;
  const phone = normalizePhone(input.phone);
  if (!phone) throw new FlowError('Ogiltigt telefonnummer');
  const postalCode = normalizePostalCode(input.postalCode);
  if (!postalCode) throw new FlowError('Ogiltigt postnummer');
  if (!Number.isInteger(raw.cleanerPriceOre) || raw.cleanerPriceOre <= 0 || raw.cleanerPriceOre > 10_000_000) {
    throw new FlowError('Ange putsarens pris exkl. moms');
  }
  const start = raw.start;
  if (Number.isNaN(start.getTime())) throw new FlowError('Ange datum och tid för jobbet');
  if (start.getTime() < now.getTime() - hours(24 * 7) || start.getTime() > now.getTime() + hours(24 * 365)) {
    throw new FlowError('Tiden ska vara inom ett år framåt (eller högst en vecka bakåt)');
  }
  const settings = await getSettings(db);
  const price = manualBookingPrice(raw.cleanerPriceOre, raw.customerPaysOre, raw.useRut, input.propertyType, settings);
  const rutBuyers = raw.useRut ? parseRutBuyers(raw.buyers, now) : null;
  const accessInfo = raw.accessInfo?.trim().slice(0, 500) || null;

  return db.transaction(async (tx) => {
    // Samma lås som förfrågningar från hemsidan: ett dubbelklick blir ett jobb, inte två.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`intake:${phone}:${input.email.toLowerCase()}`}))`);
    const [cleaner] = await tx.select().from(cleaners).where(eq(cleaners.id, raw.cleanerId));
    if (!cleaner || cleaner.status !== 'active') throw new FlowError('Välj en aktiv putsare');
    const { customer, property } = await upsertCustomerAndProperty(tx, input, phone, postalCode);

    const [duplicate] = await tx
      .select()
      .from(jobs)
      .where(
        and(
          eq(jobs.customerId, customer.id),
          eq(jobs.propertyId, property.id),
          eq(jobs.scheduledStart, start),
          // Bara bokade: avbokar man för att rätta något ska en ny inmatning bli ett nytt jobb.
          eq(jobs.status, 'booked'),
          gt(jobs.createdAt, new Date(now.getTime() - minutes(10)))
        )
      )
      .limit(1);
    if (duplicate) return { job: duplicate, duplicate: true };

    const [created] = await tx
      .insert(jobs)
      .values({
        customerId: customer.id,
        propertyId: property.id,
        status: 'booked',
        windowCount: input.windowCount,
        cleaningSides: input.cleaningSides,
        hasSprojs: input.hasSprojs,
        customerMessage: input.message || null,
        source: 'manuell',
        riktprisOre: riktprisOre(input, settings.pricing),
        markupOre: price.markupOre,
        totalExVatOre: price.totalExVatOre,
        totalInclVatOre: price.totalInclVatOre,
        rutDeductionOre: price.rutDeductionOre,
        customerPaysOre: price.customerPaysOre,
        useRut: raw.useRut,
        rutBuyers,
        offerTokenSalt: randomSalt(),
        scheduledStart: start,
        confirmedAt: now,
        accessInfo,
        quietCustomer: !raw.notifyCustomer,
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    const [inv] = await tx
      .insert(jobInvitations)
      .values({ jobId: created.id, cleanerId: cleaner.id, tokenSalt: randomSalt(), status: 'won', sentAt: now, createdAt: now })
      .returning();
    const [bid] = await tx
      .insert(bids)
      .values({
        jobId: created.id,
        cleanerId: cleaner.id,
        invitationId: inv.id,
        priceExVatOre: raw.cleanerPriceOre,
        comment: 'Inlagt manuellt',
        status: 'accepted',
        createdAt: now,
        updatedAt: now,
      })
      .returning();
    const [slot] = await tx.insert(bidSlots).values({ bidId: bid.id, startsAt: start, createdAt: now }).returning();
    const [job] = await tx
      .update(jobs)
      .set({ chosenBidId: bid.id, selectedSlotId: slot.id })
      .where(eq(jobs.id, created.id))
      .returning();
    await tx.update(customers).set({ preferredCleanerId: cleaner.id }).where(eq(customers.id, customer.id));

    const quiet = quietHours(settings);
    const summary = summarize(job, property);
    const link = invitationLink(inv);
    await queueMessage(
      tx,
      {
        channel: 'sms',
        recipient: cleaner.phone,
        body: tpl.cleanerWonSms(summary, { start, street: property.street, customerName: customer.name, customerPhone: customer.phone }, link),
        kind: 'cleaner_won',
        jobId: job.id,
        cleanerId: cleaner.id,
      },
      now,
      quiet
    );
    const mail = tpl.cleanerWonEmail(
      summary,
      {
        start,
        street: property.street,
        postalCode: property.postalCode,
        customerName: customer.name,
        customerPhone: customer.phone,
        customerEmail: customer.email,
        accessInfo,
        customerMessage: job.customerMessage,
        priceExVat: raw.cleanerPriceOre,
      },
      link
    );
    await queueMessage(
      tx,
      { channel: 'email', recipient: cleaner.email, subject: mail.subject, body: mail.body, kind: 'cleaner_won_email', jobId: job.id, cleanerId: cleaner.id },
      now,
      quiet
    );

    if (raw.notifyCustomer) {
      await queueMessage(tx, { channel: 'sms', recipient: customer.phone, body: tpl.customerBookedSms(start), kind: 'customer_booked', jobId: job.id }, now, quiet);
      const customerMail = tpl.customerBookedEmail(
        customer.name,
        summary,
        { start, street: property.street, customerPays: price.customerPaysOre, fullPrice: price.totalInclVatOre, useRut: raw.useRut },
        offerLink(job)!
      );
      await queueMessage(
        tx,
        { channel: 'email', recipient: customer.email, subject: customerMail.subject, body: customerMail.body, kind: 'customer_booked_email', jobId: job.id },
        now,
        quiet
      );
    }

    await addEvent(
      tx,
      job.id,
      'booked',
      `Inlagt manuellt: ${formatSlot(start)} med ${cleaner.companyName}${raw.useRut ? '' : ' (utan RUT-avdrag)'}` +
        (raw.notifyCustomer ? '' : '. Kunden får inga utskick förrän jobbet är utfört.'),
      actor
    );
    return { job, duplicate: false };
  });
}

export async function reportNoTimeFits(db: DB, jobId: number, comment: string | null, now = new Date()) {
  const settings = await getSettings(db);
  const trimmed = comment?.trim().slice(0, 500) || null;
  // Under jobbets radlås och i en transaktion: det valda budet läses om efter
  // låset (så att rätt putsare får frågan även om offerten bytts samtidigt), och
  // ändras läget sparas också SMS:et till putsaren – annars inget av dem.
  await db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    const { job, property } = await loadJob(tx, jobId);
    if (job.status !== 'offer_sent' || !job.chosenBidId) throw new FlowError('Offerten är inte längre aktuell');
    await tx
      .update(jobs)
      .set({ status: 'needs_new_times', noTimeFitsAt: now, noTimeFitsComment: trimmed, updatedAt: now })
      .where(eq(jobs.id, jobId));

    const summary = summarize(job, property);
    const [bid] = await tx.select().from(bids).where(eq(bids.id, job.chosenBidId));
    const [inv] = await tx.select().from(jobInvitations).where(eq(jobInvitations.id, bid.invitationId));
    const [cleaner] = await tx.select().from(cleaners).where(eq(cleaners.id, bid.cleanerId));
    await queueMessage(
      tx,
      { channel: 'sms', recipient: cleaner.phone, body: tpl.cleanerNeedsNewTimes(summary, invitationLink(inv)), kind: 'cleaner_new_times', jobId, cleanerId: cleaner.id },
      now,
      quietHours(settings)
    );
    await notifyAdmins(tx, settings, 'admin_no_time_fits', tpl.adminNoTimeFits(summary, trimmed, adminJobLink(jobId)), jobId, now);
    await addEvent(tx, jobId, 'no_time_fits', `Kunden hittade ingen tid som passar${trimmed ? `: "${trimmed}"` : ''}`, 'customer');
  });
}

// ---------------------------------------------------------------------------
// 6. Utfört jobb och efterarbete
// ---------------------------------------------------------------------------

export async function markDone(
  db: DB,
  jobId: number,
  input: { workedMinutes: number; countedWindows?: number | null; note?: string | null },
  actor: string,
  now = new Date()
) {
  if (!Number.isInteger(input.workedMinutes) || input.workedMinutes < 10 || input.workedMinutes > 24 * 60) {
    throw new FlowError('Ange hur lång tid jobbet tog (mellan 10 minuter och 24 timmar)');
  }
  const countedWindows = input.countedWindows ?? null;
  if (countedWindows !== null && (!Number.isInteger(countedWindows) || countedWindows < 1 || countedWindows > MAX_WINDOWS)) {
    throw new FlowError(`Ange antal fönster som ett heltal mellan 1 och ${MAX_WINDOWS}`);
  }
  const settings = await getSettings(db);
  // Klarmarkering, händelse och utskick sparas tillsammans: misslyckas något är
  // jobbet fortfarande bokat och putsaren kan klarmarkera igen.
  return db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    const { job, property, customer } = await loadJob(tx, jobId);
    if (job.status !== 'booked') throw new FlowError('Jobbet kan inte klarmarkeras i nuvarande läge');
    if (job.scheduledStart && job.scheduledStart.getTime() - now.getTime() > hours(12)) {
      throw new FlowError('Jobbet kan klarmarkeras tidigast samma dag som det utförs');
    }
    const [updated] = await tx
      .update(jobs)
      .set({
        status: 'done',
        completedAt: now,
        workedMinutes: input.workedMinutes,
        countedWindowCount: countedWindows,
        completionNote: input.note?.trim().slice(0, 1000) || null,
        updatedAt: now,
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.status, 'booked')))
      .returning();
    if (!updated) throw new FlowError('Jobbet är redan klarmarkerat');
    // Påminnelser om klarmarkering som ligger i kön (t.ex. till kl 07) behövs inte längre.
    await cancelQueuedMessages(tx, jobId, ['cleaner_completion_reminder', 'admin_completion_overdue']);

    const summary = summarize(job, property);
    await notifyAdmins(tx, settings, 'admin_done', tpl.adminDone(summary, input.workedMinutes, countedWindows, adminJobLink(jobId)), jobId, now);
    await queueMessage(
      tx,
      { channel: 'sms', recipient: customer.phone, body: tpl.customerThanks(customer.name, settings.reviewUrl), kind: 'customer_thanks', jobId },
      now,
      quietHours(settings)
    );
    const hoursText = `${(input.workedMinutes / 60).toLocaleString('sv-SE', { maximumFractionDigits: 2 })} h`;
    await addEvent(tx, jobId, 'done', `Jobbet klarmarkerat (${hoursText}${countedWindows ? `, ${countedWindows} fönster` : ''})`, actor);
    return updated;
  });
}

type AdminStep = 'invoiced' | 'cleaner_invoice' | 'closed';

export async function adminStep(db: DB, jobId: number, step: AdminStep, now = new Date()) {
  if (step === 'invoiced') {
    const [u] = await db
      .update(jobs)
      .set({ status: 'invoiced', invoicedAt: now, updatedAt: now })
      .where(and(eq(jobs.id, jobId), eq(jobs.status, 'done')))
      .returning();
    if (!u) throw new FlowError('Jobbet måste vara utfört först');
    await addEvent(db, jobId, 'invoiced', 'Kunden fakturerad', 'admin');
  } else if (step === 'cleaner_invoice') {
    const [u] = await db
      .update(jobs)
      .set({ cleanerInvoiceReceivedAt: now, updatedAt: now })
      .where(and(eq(jobs.id, jobId), inArray(jobs.status, ['done', 'invoiced', 'closed'])))
      .returning();
    if (!u) throw new FlowError('Jobbet måste vara utfört först');
    await addEvent(db, jobId, 'cleaner_invoice', 'Putsarens faktura mottagen', 'admin');
  } else {
    const [u] = await db
      .update(jobs)
      .set({ status: 'closed', closedAt: now, updatedAt: now })
      .where(and(eq(jobs.id, jobId), eq(jobs.status, 'invoiced')))
      .returning();
    if (!u) throw new FlowError('Jobbet måste vara fakturerat först');
    await addEvent(db, jobId, 'closed', 'Avslutat (betalt och RUT klart)', 'admin');
  }
}

export async function cancelJob(
  db: DB,
  jobId: number,
  input: { reason: string | null; notifyCustomer: boolean; notifyCleaner: boolean },
  now = new Date()
) {
  const settings = await getSettings(db);
  const quiet = quietHours(settings);
  // Under jobbets radlås: läget som avgör vem som ska få besked läses om efter låset.
  return db.transaction(async (tx) => {
    await lockJob(tx, jobId);
    const { job, property, customer } = await loadJob(tx, jobId);
    if (['closed', 'cancelled', 'invoiced'].includes(job.status)) throw new FlowError('Jobbet kan inte avbokas');
    const summary = summarize(job, property);
    const wasBooked = job.status === 'booked';

    await tx
      .update(jobs)
      .set({ status: 'cancelled', cancelledAt: now, cancelReason: input.reason?.trim() || null, updatedAt: now })
      .where(eq(jobs.id, jobId));
    // Förfrågningar, offerter, bekräftelser och påminnelser som ännu ligger i kön
    // (t.ex. till kl 07 efter tysta timmar) ska inte gå ut för ett avbokat jobb.
    // Avbokningsbeskeden nedan köas efter detta och påverkas inte.
    await cancelQueuedMessages(tx, jobId);
    const invitations = await tx.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId));
    for (const inv of invitations) {
      if (inv.status === 'won' && wasBooked && input.notifyCleaner) {
        const [c] = await tx.select().from(cleaners).where(eq(cleaners.id, inv.cleanerId));
        await queueMessage(tx, { channel: 'sms', recipient: c.phone, body: tpl.cleanerCancelled(summary, job.scheduledStart), kind: 'cleaner_cancelled', jobId, cleanerId: c.id }, now, quiet);
      }
      if (['pending', 'bid'].includes(inv.status)) {
        await tx.update(jobInvitations).set({ status: 'withdrawn' }).where(eq(jobInvitations.id, inv.id));
      }
    }
    if (input.notifyCustomer) {
      await queueMessage(tx, { channel: 'sms', recipient: customer.phone, body: tpl.customerCancelled(job.scheduledStart), kind: 'customer_cancelled', jobId }, now, quiet);
    }
    await addEvent(tx, jobId, 'cancelled', `Jobbet avbokat${input.reason ? `: ${input.reason}` : ''}`, 'admin');
  });
}

/** Manuell påminnelse från admin till en putsare som inte svarat. */
export async function remindInvitation(db: DB, invitationId: number, now = new Date()) {
  const view = await getCleanerJobView(db, invitationId, now);
  if (view.mode !== 'bid') throw new FlowError('Förfrågan är inte öppen');
  const settings = await getSettings(db);
  await queueMessage(
    db,
    {
      channel: 'sms',
      recipient: view.cleaner.phone,
      body: tpl.cleanerBidReminder(summarize(view.job, view.property), invitationLink(view.invitation)),
      kind: 'cleaner_bid_reminder',
      jobId: view.job.id,
      cleanerId: view.cleaner.id,
    },
    now,
    quietHours(settings)
  );
  await db.update(jobInvitations).set({ reminderSentAt: now }).where(eq(jobInvitations.id, invitationId));
  await addEvent(db, view.job.id, 'reminder', `Påminnelse skickad till ${view.cleaner.companyName}`, 'admin');
}

export async function invitationForCleaner(db: Executor, jobId: number, cleanerId: number) {
  return invitationFor(db, jobId, cleanerId);
}
