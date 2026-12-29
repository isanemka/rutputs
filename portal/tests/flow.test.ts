import { and, eq, inArray } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, type DB } from '@/db';
import { bids, cleaners, customers, jobInvitations, jobs, loginCodes, messages, properties, users } from '@/db/schema';
import { requestLoginCode, userForSessionToken, verifyLoginCode } from '@/lib/auth';
import { AREA_REGIONS, areaText, coversPostalCode, createCleanerInvite, extraPrefixes, getInviteByToken, setCleanerStatus, submitOnboarding, type OnboardingInput } from '@/lib/cleaners';
import { tpl } from '@/lib/templates';
import { invitationLink } from '@/lib/urls';
import { decryptPii } from '@/lib/crypto';
import {
  adminStep,
  confirmBooking,
  createJobFromIntake,
  createManualBooking,
  cancelJob,
  declineInvitation,
  getInvitationByToken,
  getJobByOfferToken,
  getCleanerJobView,
  markDone,
  reportNoTimeFits,
  sendOffer,
  submitBid,
  withdrawOffer,
} from '@/lib/jobs';
import { ensureFreshGeocode } from '@/lib/maps';
import { getJobDetail } from '@/lib/admin-queries';
import { scrubOldAttribution } from '@/lib/attribution-retention';
import { processOutbox, retryFailedMessage } from '@/lib/messaging/outbox';
import { runScheduler } from '@/lib/reminders';
import { stockholmDateTime } from '@/lib/time';

const ADMIN = '+46700000001';
let db: DB;

/** Svensk lokaltid som Date, t.ex. at('2026-12-01', '09:00'). */
const at = (date: string, time: string) => stockholmDateTime(date, time)!;
const tokenFrom = (body: string, prefix: '/j/' | '/o/' | '/bli-putsare/') => {
  const match = new RegExp(`${prefix.replace(/\//g, '\\/')}([0-9a-z]+\\.[A-Za-z0-9_-]{22})`).exec(body);
  if (!match) throw new Error(`Ingen länk i: ${body}`);
  return match[1];
};

/** Allt som loggdrivern har skickat (SMS och mejl). */
const sentLog: string[] = [];

/** Koden i det senaste SMS:et till numret. I databasen är koden maskerad när SMS:et har gått. */
function codeSentTo(phone: string) {
  const line = sentLog.filter((l) => l.startsWith(`[sms → ${phone}] `)).at(-1);
  const code = line && /(\d{6})/.exec(line.slice(line.indexOf('] ') + 2))?.[1];
  if (!code) throw new Error(`Ingen kod till ${phone}`);
  return code;
}

async function msgs(filter: { kind?: string; recipient?: string; jobId?: number }) {
  const rows = await db.select().from(messages).orderBy(messages.id);
  return rows.filter(
    (m) =>
      (!filter.kind || m.kind === filter.kind) &&
      (!filter.recipient || m.recipient === filter.recipient) &&
      (!filter.jobId || m.jobId === filter.jobId)
  );
}

const baseCleaner: OnboardingInput = {
  companyName: 'Glans AB',
  orgNr: '556036-0793',
  fSkatt: true,
  contactName: 'Kim Putsare',
  phone: '070-111 11 11',
  email: 'kim@example.com',
  street: 'Putsvägen 1',
  postalCode: '16830',
  city: 'Bromma',
  coversAllAreas: false,
  postalPrefixes: ['16'],
  services: { sprojs: true, balcony: false, highWindows: false },
  insuranceCompany: 'If',
  insuranceConfirmed: true,
  acceptedAgreement: true,
  acceptedDpa: true,
};

async function onboard(input: Partial<OnboardingInput>, now: Date) {
  const { invite, link } = await createCleanerInvite(db, { name: 'Test', phone: null, email: null, sendSms: false }, now);
  const token = tokenFrom(link, '/bli-putsare/');
  const found = await getInviteByToken(db, token, now);
  expect(found?.state).toBe('open');
  const cleaner = await submitOnboarding(db, invite.id, { ...baseCleaner, ...input }, now);
  await setCleanerStatus(db, cleaner.id, 'active', { fSkattVerified: true }, now);
  return cleaner;
}

const intake = {
  name: 'Anna Andersson',
  email: 'anna@example.com',
  phone: '073-222 22 22',
  street: 'Storgatan 1',
  postalCode: '168 30',
  city: 'Bromma',
  propertyType: 'house' as const,
  windowCount: 12,
  cleaningSides: 'all' as const,
  hasSprojs: false,
  message: 'Hund finns',
  attribution: { landingPage: '/omrade/bromma', previousPage: '/omrade/bromma', referrer: 'www.google.com', pagesViewed: 2 },
};

beforeAll(async () => {
  process.env.DATABASE_URL = 'pglite:memory';
  process.env.ADMIN_PHONES = ADMIN;
  vi.spyOn(console, 'info').mockImplementation((line) => {
    sentLog.push(String(line));
  });
  db = await getDb();
});

describe('hela flödet', () => {
  const T0 = at('2026-12-01', '09:00');
  let jobId: number;
  let cleanerA: Awaited<ReturnType<typeof onboard>>;
  let cleanerB: Awaited<ReturnType<typeof onboard>>;

  it('onboardar putsare', async () => {
    cleanerA = await onboard({}, T0);
    cleanerB = await onboard({ companyName: 'Klart Fönster', orgNr: '8112189876', phone: '070-222 33 44', email: 'b@example.com', coversAllAreas: true, postalPrefixes: [] }, T0);
    await onboard({ companyName: 'Nacka Puts', orgNr: '5560360793', phone: '070-333 44 55', email: 'c@example.com', postalPrefixes: ['13'] }, T0);
    expect(await msgs({ kind: 'cleaner_approved' })).toHaveLength(3);
    expect(await msgs({ kind: 'admin_cleaner_signup', recipient: ADMIN })).toHaveLength(3);
  });

  it('skapar jobb och skickar förfrågan till putsarna i området', async () => {
    const result = await createJobFromIntake(db, intake, T0);
    jobId = result.jobId;
    expect(jobId).toBeGreaterThan(1000);
    expect(result.invited).toBe(2);

    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job.status).toBe('awaiting_bids');
    expect(job.riktprisOre).toBe(120000);
    expect(job.attribution).toMatchObject({ landingPage: '/omrade/bromma', referrer: 'www.google.com' });
    expect(job.bidDeadline?.toISOString()).toBe(new Date(T0.getTime() + 3 * 3600_000).toISOString());

    const invites = await msgs({ kind: 'cleaner_invitation', jobId });
    expect(invites.map((m) => m.recipient).sort()).toEqual(['+46701111111', '+46702223344']);
    expect(invites[0].body).toContain('Villa/radhus, 12 fönster, Bromma');
    expect(await msgs({ kind: 'admin_new_job', jobId })).toHaveLength(1);
  });

  it('tar bort klick-id och sökterm från källan efter 12 månader', async () => {
    const [before] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const original = before.attribution;
    await db
      .update(jobs)
      .set({
        attribution: { ...original, clickIdType: 'gclid', clickId: 'abc', utmTerm: 'fönsterputs bromma' },
        sourcePage: 'https://www.rutputs.nu/pris?gclid=abc&utm_term=f%C3%B6nsterputs',
      })
      .where(eq(jobs.id, jobId));
    const attributionOf = async () => (await db.select().from(jobs).where(eq(jobs.id, jobId)))[0].attribution;
    const sourcePageOf = async () => (await db.select().from(jobs).where(eq(jobs.id, jobId)))[0].sourcePage;

    await scrubOldAttribution(db, new Date(T0.getTime() + 300 * 24 * 3600_000));
    expect(await attributionOf()).toMatchObject({ clickId: 'abc', utmTerm: 'fönsterputs bromma' });

    expect(await scrubOldAttribution(db, new Date(T0.getTime() + 366 * 24 * 3600_000))).toBeGreaterThanOrEqual(1);
    const scrubbed = await attributionOf();
    expect(scrubbed).not.toHaveProperty('clickId');
    expect(scrubbed).not.toHaveProperty('utmTerm');
    expect(scrubbed).toMatchObject({ clickIdType: 'gclid', landingPage: '/omrade/bromma', referrer: 'www.google.com' });
    expect(await sourcePageOf()).toBe('https://www.rutputs.nu/pris');

    // A page URL with a query is cleaned even when the source has nothing left to remove.
    await db.update(jobs).set({ sourcePage: 'https://www.rutputs.nu/pris?gclid=def' }).where(eq(jobs.id, jobId));
    await scrubOldAttribution(db, new Date(T0.getTime() + 366 * 24 * 3600_000));
    expect(await sourcePageOf()).toBe('https://www.rutputs.nu/pris');

    await db.update(jobs).set({ attribution: original, sourcePage: before.sourcePage }).where(eq(jobs.id, jobId));
  });

  it('slår ihop dubbla förfrågningar', async () => {
    const again = await createJobFromIntake(db, intake, new Date(T0.getTime() + 60_000));
    expect(again).toMatchObject({ jobId, duplicate: true });
  });

  it('släpper bara in rätt länk', async () => {
    const [sms] = await msgs({ kind: 'cleaner_invitation', recipient: '+46701111111' });
    const token = tokenFrom(sms.body, '/j/');
    expect(await getInvitationByToken(db, token)).not.toBeNull();
    expect(await getInvitationByToken(db, `${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    const view = await getCleanerJobView(db, (await getInvitationByToken(db, token))!.id, T0);
    expect(view.mode).toBe('bid');
    expect(view.customer).toBeNull();
  });

  it('tar emot bud och påminner den som inte svarat', async () => {
    const invA = await inviteOf(cleanerA.id);
    await submitBid(
      db,
      invA.id,
      { priceExVatOre: 130000, slots: [at('2026-12-03', '09:00'), at('2026-12-04', '13:00')], comment: 'Tar med stege' },
      new Date(T0.getTime() + 3600_000)
    );
    expect(await msgs({ kind: 'admin_new_bid', jobId })).toHaveLength(1);
    // 1 300 kr + 280 kr pålägg → 990 kr efter RUT, inom villaintervallet 799–2 199 kr
    expect((await msgs({ kind: 'admin_new_bid', jobId }))[0].body).toContain('Kunden betalar 990\u00a0kr efter RUT – inom hemsidans pris');

    const counts = await runScheduler(db, new Date(T0.getTime() + 2 * 3600_000));
    expect(counts.bidReminders).toBe(1);
    expect((await msgs({ kind: 'cleaner_bid_reminder', jobId }))[0].recipient).toBe(cleanerB.phone);

    await declineInvitation(db, (await inviteOf(cleanerB.id)).id, 'Fullbokad', new Date(T0.getTime() + 2.5 * 3600_000));
    expect((await inviteOf(cleanerB.id)).status).toBe('declined');
  });

  it('skickar offert med pålägg och avrundat kundpris', async () => {
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const view = await getCleanerJobView(db, (await inviteOf(cleanerA.id)).id, T0);
    const { price, link } = await sendOffer(db, job.id, view.bid!.id, {}, new Date(T0.getTime() + 3 * 3600_000));
    // 1 300 kr + (150 kr + 10 %) = 1 580 kr → 1 975 kr inkl. moms → 987,50 efter RUT → 990 kr
    expect(price.customerPaysOre).toBe(99000);
    expect(price.totalInclVatOre).toBe(198000);
    expect(price.markupOre).toBe(28400);
    expect(link).toContain('/o/');
    const [sms] = await msgs({ kind: 'customer_offer', jobId });
    expect(sms.body).toContain('990 kr efter RUT-avdrag');
    expect(await getJobByOfferToken(db, tokenFrom(sms.body, '/o/'))).not.toBeNull();
    expect(await msgs({ kind: 'customer_offer_email', jobId })).toHaveLength(1);
  });

  it('påminner kunden om offerten efter ett dygn', async () => {
    const counts = await runScheduler(db, new Date(T0.getTime() + 28 * 3600_000));
    expect(counts.offerReminders).toBe(1);
  });

  it('kunden bokar med RUT och putsaren får all info', async () => {
    const bookedAt = at('2026-12-02', '13:00');
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const view = await getCleanerJobView(db, (await inviteOf(cleanerA.id)).id, bookedAt);
    const slot = view.slots[0];
    await confirmBooking(
      db,
      job.id,
      { offerRevision: job.offerSentAt!.getTime(), slotId: slot.id, useRut: true, buyers: [{ personnummer: '811218-9876', sharePercent: 100 }], accessInfo: 'Portkod 1234', acceptedTerms: true },
      bookedAt
    );
    const [booked] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(booked.status).toBe('booked');
    expect(booked.scheduledStart?.toISOString()).toBe(at('2026-12-03', '09:00').toISOString());
    expect(decryptPii(booked.rutBuyers![0].pnrEnc)).toBe('198112189876');
    expect(booked.rutBuyers![0].pnrMasked).toBe('19811218-XXXX');

    const won = await msgs({ kind: 'cleaner_won', jobId });
    expect(won[0].recipient).toBe(cleanerA.phone);
    expect(won[0].body).toContain('073-222 22 22');
    expect((await msgs({ kind: 'cleaner_won_email', jobId }))[0].body).toContain('Portkod 1234');
    expect(await msgs({ kind: 'cleaner_lost', jobId })).toHaveLength(0); // B tackade nej
    expect(await msgs({ kind: 'customer_booked', jobId })).toHaveLength(1);
    expect((await inviteOf(cleanerA.id)).status).toBe('won');

    const after = await getCleanerJobView(db, (await inviteOf(cleanerA.id)).id, bookedAt);
    expect(after.mode).toBe('booked');
    expect(after.customer?.name).toBe('Anna Andersson');

    await expect(
      confirmBooking(db, job.id, { offerRevision: job.offerSentAt!.getTime(), slotId: slot.id, useRut: false, buyers: [], acceptedTerms: true }, bookedAt)
    ).rejects.toThrow('redan bekräftad');
  });

  it('påminner dagen innan, om klarmarkering och larmar', async () => {
    expect((await runScheduler(db, at('2026-12-02', '17:55'))).dayBefore).toBe(0);
    expect((await runScheduler(db, at('2026-12-02', '18:05'))).dayBefore).toBe(1);
    expect((await runScheduler(db, at('2026-12-02', '18:10'))).dayBefore).toBe(0);
    expect(await msgs({ kind: 'cleaner_day_before', jobId })).toHaveLength(1);
    expect(await msgs({ kind: 'customer_day_before', jobId })).toHaveLength(1);

    expect((await runScheduler(db, at('2026-12-03', '13:55'))).completionReminders).toBe(0);
    expect((await runScheduler(db, at('2026-12-03', '14:05'))).completionReminders).toBe(1);
    expect((await runScheduler(db, at('2026-12-04', '09:05'))).completionAlerts).toBe(1);
  });

  it('klarmarkering och efterarbete', async () => {
    // Fel antal fönster stoppas innan något sparas.
    await expect(markDone(db, jobId, { workedMinutes: 150, countedWindows: 0 }, 'admin', at('2026-12-04', '10:00'))).rejects.toThrow('antal fönster');
    await expect(markDone(db, jobId, { workedMinutes: 150, countedWindows: 2.5 }, 'admin', at('2026-12-04', '10:00'))).rejects.toThrow('antal fönster');
    await markDone(db, jobId, { workedMinutes: 150, countedWindows: 14, note: null }, `cleaner:${cleanerA.id}`, at('2026-12-04', '10:00'));
    const doneSms = (await msgs({ kind: 'admin_done', jobId }))[0].body;
    expect(doneSms).toContain('2,5 h');
    expect(doneSms).toContain('14 fönster – kunden angav 12');
    expect(await msgs({ kind: 'customer_thanks', jobId })).toHaveLength(1);
    await adminStep(db, jobId, 'invoiced');
    await adminStep(db, jobId, 'cleaner_invoice');
    await adminStep(db, jobId, 'closed');
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job.status).toBe('closed');
    expect(job.countedWindowCount).toBe(14);
  });

  it('skickar köade meddelanden', async () => {
    const result = await processOutbox(db, at('2026-12-05', '12:00'), { limit: 500 });
    expect(result.failed).toBe(0);
    const all = await db.select().from(messages);
    // I testet skickas inget förrän nu, så allt som hunnit bli inaktuellt stoppas:
    // offertutskick när kunden bokade, och påminnelser/förfrågningar när jobbet bytt läge.
    expect(all.filter((m) => m.status !== 'sent' && m.status !== 'cancelled')).toHaveLength(0);
    const cancelled = all.filter((m) => m.status === 'cancelled');
    // Offertutskick stoppas vid bokning, påminnelser om klarmarkering vid klarmarkering.
    const offerKinds = ['customer_offer', 'customer_offer_email', 'customer_offer_reminder', 'cleaner_completion_reminder', 'admin_completion_overdue'];
    const unexpected = cancelled.filter((m) => !offerKinds.includes(m.kind) && !(m.error ?? '').startsWith('Inte längre aktuellt'));
    expect(unexpected.map((m) => `${m.kind}: ${m.error}`)).toEqual([]);
    // Bekräftelser och tack till kunden har gått iväg.
    expect(all.find((m) => m.kind === 'customer_booked' && m.jobId === jobId)?.status).toBe('sent');
    expect(all.find((m) => m.kind === 'customer_thanks' && m.jobId === jobId)?.status).toBe('sent');
  });

  it('nästa förfrågan till samma adress visar hur många fönster putsaren räknade', async () => {
    // En annan kund (t.ex. ny ägare) på samma adress.
    const next = await createJobFromIntake(db, { ...intake, name: 'Bo Ny', email: 'bo@example.com', phone: '073-444 44 44' }, at('2027-04-01', '10:00'));
    const detail = await getJobDetail(db, next.jobId);
    const earlier = detail.previousJobs.find((p) => p.id === jobId);
    expect(earlier?.countedWindowCount).toBe(14);
    expect(earlier?.windowCount).toBe(12);
    expect(earlier?.sameAddress).toBe(true);
  });

  it('räknade fönster från kundens andra adresser räknas inte som samma adress', async () => {
    // Samma kund som i flödet, men en annan adress (t.ex. sommarstugan).
    const other = await createJobFromIntake(db, { ...intake, street: 'Sommarvägen 9' }, at('2027-04-02', '10:00'));
    const detail = await getJobDetail(db, other.jobId);
    const earlier = detail.previousJobs.find((p) => p.id === jobId);
    expect(earlier?.countedWindowCount).toBe(14);
    expect(earlier?.sameAddress).toBe(false);
  });

  async function inviteOf(cleanerId: number) {
    const [inv] = await db
      .select()
      .from(jobInvitations)
      .where(and(eq(jobInvitations.jobId, jobId), eq(jobInvitations.cleanerId, cleanerId)));
    return inv;
  }
});

describe('kunden hittar ingen tid', () => {
  it('putsaren föreslår nya tider och kunden får en ny offert', async () => {
    const T = at('2026-12-07', '10:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-999 99 99', street: 'Lillgatan 2' }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 100000, slots: [at('2026-12-09', '08:00')] }, T);
    await sendOffer(db, jobId, bidId, { markupOre: 25000 }, T);
    await reportNoTimeFits(db, jobId, 'Jobbar då', T);
    expect((await getCleanerJobView(db, inv.id, T)).mode).toBe('new_times');
    expect(await msgs({ kind: 'cleaner_new_times', jobId })).toHaveLength(1);
    expect(await msgs({ kind: 'admin_no_time_fits', jobId })).toHaveLength(1);

    const result = await submitBid(db, inv.id, { priceExVatOre: 999999, slots: [at('2026-12-10', '16:00'), at('2026-12-11', '09:00')] }, T);
    expect(result.resentOffer).toBe(true);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job.status).toBe('offer_sent');
    // (1 000 + 250) × 1,25 / 2 = 781,25 kr, under villans 799 kr → höjs till 799 kr; påslaget blir 278,40 kr.
    // Priset ligger fast när nya tider skickas, trots att putsaren skrev ett annat belopp.
    expect(job.markupOre).toBe(27840);
    expect(job.customerPaysOre).toBe(79900);
    expect(await msgs({ kind: 'customer_offer', jobId })).toHaveLength(2);
  });
});

describe('lågt bud', () => {
  it('höjs till hemsidans lägsta pris för bostadstypen', async () => {
    const T = at('2026-12-07', '12:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-777 77 77', street: 'Lillvägen 9', windowCount: 4 }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 40000, slots: [at('2026-12-09', '08:00')] }, T);
    expect((await msgs({ kind: 'admin_new_bid', jobId }))[0].body).toContain('Kunden betalar 799\u00a0kr efter RUT – höjt till hemsidans lägsta pris');
    const { price } = await sendOffer(db, jobId, bidId, {}, T);
    expect(price.customerPaysOre).toBe(79900);
    expect(price.markupOre).toBe(87840);
  });
});

describe('tysta timmar', () => {
  it('SMS sent på kvällen skickas kl 07', async () => {
    const late = at('2026-12-08', '22:30');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-555 55 55', street: 'Sena vägen 3' }, late);
    const [sms] = await msgs({ kind: 'cleaner_invitation', jobId });
    expect(sms.sendAfter.toISOString()).toBe(at('2026-12-09', '07:00').toISOString());
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job.bidDeadline?.toISOString()).toBe(at('2026-12-09', '10:00').toISOString());
  });
});

describe('inloggning', () => {
  it('admin loggar in med SMS-kod', async () => {
    const now = at('2026-12-10', '12:00');
    const res = await requestLoginCode(db, '070-000 00 01', now);
    expect(res.sent).toBe(true);
    const [sms] = (await msgs({ kind: 'login_code', recipient: ADMIN })).slice(-1);
    expect(sms.status).toBe('sent');
    const code = codeSentTo(ADMIN);
    // Koden syns inte i meddelandeloggen.
    expect(sms.body).not.toContain(code);
    expect(sms.body).toContain('******');
    await expect(verifyLoginCode(db, ADMIN, code === '000000' ? '111111' : '000000', now)).rejects.toThrow('Fel kod');
    const { token, user } = await verifyLoginCode(db, ADMIN, code, now);
    expect(user.role).toBe('admin');
    expect((await userForSessionToken(db, token, now))?.id).toBe(user.id);
    await expect(verifyLoginCode(db, ADMIN, code, now)).rejects.toThrow();
  });

  it('okända nummer får inget SMS', async () => {
    const res = await requestLoginCode(db, '070-123 00 00', at('2026-12-10', '12:00'));
    expect(res.sent).toBe(false);
    expect(await db.select().from(users).where(eq(users.phone, '+46701230000'))).toHaveLength(0);
  });
});

describe('granskningsfixar', () => {
  it('skriver inte över en befintlig kunds e-post via formuläret', async () => {
    const T = at('2026-12-11', '10:00');
    const first = await createJobFromIntake(db, { ...intake, phone: '073-444 44 44', email: 'kund@example.com', street: 'Ägarvägen 1' }, T);
    const second = await createJobFromIntake(
      db,
      { ...intake, name: 'Någon Annan', phone: '073-444 44 44', email: 'annan@example.com', street: 'Ägarvägen 1' },
      new Date(T.getTime() + 3600_000)
    );
    const [a] = await db.select().from(jobs).where(eq(jobs.id, first.jobId));
    const [b] = await db.select().from(jobs).where(eq(jobs.id, second.jobId));
    expect(a.customerId).not.toBe(b.customerId);
    const [original] = await db.select().from(customers).where(eq(customers.id, a.customerId));
    expect(original.email).toBe('kund@example.com');
    expect(original.name).toBe('Anna Andersson');
  });

  it('avvisar en bokning mot en offert som skickats om sedan sidan öppnades', async () => {
    const T = at('2026-12-12', '10:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-666 66 66', street: 'Revisionsvägen 2' }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 150000, slots: [at('2026-12-15', '09:00')] }, T);
    await sendOffer(db, jobId, bidId, { markupOre: 30000 }, T);
    const [seen] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    // Admin höjer pålägget och skickar om medan kunden har den gamla sidan öppen.
    await sendOffer(db, jobId, bidId, { markupOre: 50000 }, new Date(T.getTime() + 60_000));
    const slot = (await getCleanerJobView(db, inv.id, T)).slots[0];
    const booking = { offerRevision: seen.offerSentAt!.getTime(), slotId: slot.id, useRut: false, buyers: [], acceptedTerms: true };
    await expect(confirmBooking(db, jobId, booking, new Date(T.getTime() + 120_000))).rejects.toThrow('Offerten har uppdaterats');
    const [current] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(current.status).toBe('offer_sent');
    await confirmBooking(db, jobId, { ...booking, offerRevision: current.offerSentAt!.getTime() }, new Date(T.getTime() + 120_000));
    expect((await db.select().from(jobs).where(eq(jobs.id, jobId)))[0].status).toBe('booked');
  });

  it('stänger koden efter fem felaktiga försök, även om rätt kod kommer sedan', async () => {
    const now = at('2026-12-12', '12:00');
    await requestLoginCode(db, ADMIN, now);
    const code = codeSentTo(ADMIN);
    const wrong = code === '000000' ? '111111' : '000000';
    const attempts = await Promise.allSettled(Array.from({ length: 8 }, () => verifyLoginCode(db, ADMIN, wrong, now)));
    expect(attempts.every((a) => a.status === 'rejected')).toBe(true);
    await expect(verifyLoginCode(db, ADMIN, code, now)).rejects.toThrow('gått ut');
  });

  it('skickar inte SMS under tysta timmar, inte heller omförsök', async () => {
    const queuedAt = at('2026-12-13', '20:58');
    const [row] = await db
      .insert(messages)
      .values({ channel: 'sms', recipient: '+46709999999', body: 'Omförsök', kind: 'cleaner_bid_reminder', sendAfter: at('2026-12-13', '21:03'), createdAt: queuedAt })
      .returning();
    await processOutbox(db, at('2026-12-13', '21:05'), { ids: [row.id] });
    const [after] = await db.select().from(messages).where(eq(messages.id, row.id));
    expect(after.status).toBe('queued');
    expect(after.sendAfter.toISOString()).toBe(at('2026-12-14', '07:00').toISOString());
    await processOutbox(db, at('2026-12-14', '07:01'), { ids: [row.id] });
    expect((await db.select().from(messages).where(eq(messages.id, row.id)))[0].status).toBe('sent');
  });

  it('skickar samma påminnelse bara en gång även när cron körs samtidigt', async () => {
    const T = at('2026-12-16', '09:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-121 21 21', street: 'Dubbelvägen 3' }, T);
    const results = await Promise.all([runScheduler(db, at('2026-12-16', '11:00')), runScheduler(db, at('2026-12-16', '11:00'))]);
    expect(results.reduce((sum, r) => sum + r.bidReminders, 0)).toBe(2); // två putsare, en påminnelse var
    expect(await msgs({ kind: 'cleaner_bid_reminder', jobId })).toHaveLength(2);
  });
});

describe('samtidighet och behörighet', () => {
  async function offeredJob(street: string, phone: string, T: Date) {
    const { jobId } = await createJobFromIntake(db, { ...intake, phone, street }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 150000, slots: [at('2026-12-22', '09:00')] }, T);
    await sendOffer(db, jobId, bidId, { markupOre: 30000 }, T);
    return { jobId, inv, bidId };
  }

  it('en omskickad offert och en bokning samtidigt lämnar jobbet i ett konsekvent läge', async () => {
    const T = at('2026-12-18', '10:00');
    const { jobId, inv, bidId } = await offeredJob('Krockvägen 1', '073-131 31 31', T);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const slot = (await getCleanerJobView(db, inv.id, T)).slots[0];
    const later = new Date(T.getTime() + 60_000);
    const [resend, booking] = await Promise.allSettled([
      sendOffer(db, jobId, bidId, { markupOre: 40000 }, later),
      confirmBooking(db, jobId, { offerRevision: job.offerSentAt!.getTime(), slotId: slot.id, useRut: false, buyers: [], acceptedTerms: true }, later),
    ]);
    const [final] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    if (booking.status === 'fulfilled') {
      expect(resend.status).toBe('rejected');
      expect(final.status).toBe('booked');
      expect(final.markupOre).toBe(job.markupOre);
    } else {
      expect(resend.status).toBe('fulfilled');
      expect(final.status).toBe('offer_sent');
    }
  });

  it('ett ändrat bud kan inte smyga in under en offert som skickas samtidigt', async () => {
    const T = at('2026-12-18', '12:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-141 41 41', street: 'Krockvägen 2' }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 150000, slots: [at('2026-12-22', '09:00')] }, T);
    await Promise.allSettled([
      sendOffer(db, jobId, bidId, { markupOre: 30000 }, T),
      submitBid(db, inv.id, { priceExVatOre: 250000, slots: [at('2026-12-22', '09:00')] }, T),
    ]);
    const [final] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const [bid] = await db.select().from(bids).where(eq(bids.id, bidId));
    // Offertens belopp bygger alltid på det bud som gäller.
    expect(final.totalExVatOre! - final.markupOre!).toBe(bid.priceExVatOre);
  });

  it('ett nummer som tas bort ur ADMIN_PHONES kan inte logga in och förlorar sin session', async () => {
    const now = at('2026-12-19', '12:00');
    await requestLoginCode(db, ADMIN, now);
    const { token } = await verifyLoginCode(db, ADMIN, codeSentTo(ADMIN), now);
    expect(await userForSessionToken(db, token, now)).not.toBeNull();

    process.env.ADMIN_PHONES = '+46700000002';
    try {
      expect(await userForSessionToken(db, token, now)).toBeNull();
      expect((await requestLoginCode(db, ADMIN, new Date(now.getTime() + 60_000))).sent).toBe(false);
    } finally {
      process.env.ADMIN_PHONES = ADMIN;
    }
  });
});

describe('missade fynd från granskningen', () => {
  async function bookedJob(street: string, phone: string, T: Date, bookAt = T) {
    const { jobId } = await createJobFromIntake(db, { ...intake, phone, street }, T);
    const invs = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId));
    const { bidId } = await submitBid(db, invs[0].id, { priceExVatOre: 150000, slots: [at('2027-01-12', '09:00')] }, T);
    await sendOffer(db, jobId, bidId, { markupOre: 30000 }, T);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const slot = (await getCleanerJobView(db, invs[0].id, T)).slots[0];
    await confirmBooking(db, jobId, { offerRevision: job.offerSentAt!.getTime(), slotId: slot.id, useRut: false, buyers: [], acceptedTerms: true }, bookAt);
    return { jobId, invs };
  }

  it('ett nej skriver aldrig över en bokning', async () => {
    const T = at('2027-01-05', '10:00');
    const { invs } = await bookedJob('Nejvägen 1', '073-151 51 51', T);
    await expect(declineInvitation(db, invs[0].id, 'ångrar mig', T)).rejects.toThrow('stängd');
    const [winner] = await db.select().from(jobInvitations).where(eq(jobInvitations.id, invs[0].id));
    expect(winner.status).toBe('won');
  });

  it('en ny förfrågan med andra sidor eller spröjs blir ett nytt jobb', async () => {
    const T = at('2027-01-05', '11:00');
    const a = await createJobFromIntake(db, { ...intake, phone: '073-161 61 61', street: 'Dubblettvägen 1', cleaningSides: 'outside' }, T);
    const b = await createJobFromIntake(db, { ...intake, phone: '073-161 61 61', street: 'Dubblettvägen 1', cleaningSides: 'all' }, new Date(T.getTime() + 60_000));
    const c = await createJobFromIntake(db, { ...intake, phone: '073-161 61 61', street: 'Dubblettvägen 1', cleaningSides: 'all', hasSprojs: true }, new Date(T.getTime() + 120_000));
    expect(new Set([a.jobId, b.jobId, c.jobId]).size).toBe(3);
    expect(b.duplicate).toBe(false);
  });

  it('"ingen tid passar" går till putsaren vars bud offerten gäller just nu', async () => {
    const T = at('2027-01-05', '12:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-171 71 71', street: 'Bytesvägen 1' }, T);
    const invs = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId));
    expect(invs.length).toBeGreaterThanOrEqual(2);
    const first = await submitBid(db, invs[0].id, { priceExVatOre: 150000, slots: [at('2027-01-12', '09:00')] }, T);
    const second = await submitBid(db, invs[1].id, { priceExVatOre: 140000, slots: [at('2027-01-13', '09:00')] }, T);
    await sendOffer(db, jobId, first.bidId, {}, T);
    await sendOffer(db, jobId, second.bidId, {}, new Date(T.getTime() + 60_000));
    await reportNoTimeFits(db, jobId, null, new Date(T.getTime() + 120_000));
    const [cleanerB] = await db.select().from(cleaners).where(eq(cleaners.id, invs[1].cleanerId));
    const asks = await msgs({ kind: 'cleaner_new_times', jobId });
    expect(asks.map((m) => m.recipient)).toEqual([cleanerB.phone]);
  });

  it('avbokning stoppar köade bekräftelser men skickar avbokningsbeskedet', async () => {
    const T = at('2027-01-05', '14:00');
    // Kunden bokar 22:30, så bekräftelserna köas till 07:00.
    const { jobId } = await bookedJob('Kvällsvägen 1', '073-181 81 81', T, at('2027-01-05', '22:30'));
    expect((await msgs({ kind: 'customer_booked', jobId }))[0].status).toBe('queued');
    await cancelJob(db, jobId, { reason: 'Kunden ångrade sig', notifyCustomer: true, notifyCleaner: true }, at('2027-01-05', '23:00'));
    expect((await msgs({ kind: 'customer_booked', jobId }))[0].status).toBe('cancelled');
    expect((await msgs({ kind: 'cleaner_won', jobId }))[0].status).toBe('cancelled');
    expect((await msgs({ kind: 'customer_cancelled', jobId }))[0].status).toBe('queued');
    expect((await msgs({ kind: 'cleaner_cancelled', jobId }))[0].status).toBe('queued');
  });

  it('en återtagen offert skickas inte ut på morgonen', async () => {
    const T = at('2027-01-06', '22:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-191 91 91', street: 'Ångervägen 1' }, at('2027-01-06', '10:00'));
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 150000, slots: [at('2027-01-12', '09:00')] }, at('2027-01-06', '11:00'));
    await sendOffer(db, jobId, bidId, {}, T);
    expect((await msgs({ kind: 'customer_offer', jobId }))[0].status).toBe('queued');
    await withdrawOffer(db, jobId, new Date(T.getTime() + 60_000));
    expect((await msgs({ kind: 'customer_offer', jobId }))[0].status).toBe('cancelled');
  });

  it('samtidiga kodbegäranden kan inte gå förbi gränsen på fem i timmen', async () => {
    const now = at('2027-01-07', '12:00');
    const phone = '+46700000001';
    await Promise.allSettled(Array.from({ length: 10 }, () => requestLoginCode(db, phone, now)));
    const codes = (await db.select().from(loginCodes).where(eq(loginCodes.phone, phone))).filter(
      (c) => c.createdAt.getTime() > now.getTime() - 3600_000 && c.createdAt.getTime() <= now.getTime()
    );
    expect(codes.length).toBe(5);
  });

  it('SMS i en körning som passerar 21:00 skjuts upp', async () => {
    const [row] = await db
      .insert(messages)
      .values({ channel: 'sms', recipient: '+46708888888', body: 'Sent i körningen', kind: 'customer_day_before', sendAfter: at('2027-01-08', '20:50') })
      .returning();
    await processOutbox(db, at('2027-01-08', '20:59'), { ids: [row.id], clock: () => at('2027-01-08', '21:01') });
    const [after] = await db.select().from(messages).where(eq(messages.id, row.id));
    expect(after.status).toBe('queued');
    expect(after.sendAfter.toISOString()).toBe(at('2027-01-09', '07:00').toISOString());
  });

  it('ett misslyckat kartuppslag görs om efter en kvart, inte efter 30 dagar', async () => {
    const [p] = await db.select().from(properties).limit(1);
    const [failed] = await db
      .update(properties)
      .set({ geocodeStatus: 'error', geocodedAt: at('2027-01-08', '12:00') })
      .where(eq(properties.id, p.id))
      .returning();
    // Utan Google-nyckel blir ett nytt försök "disabled" – det visar att uppslaget gjordes om.
    expect((await ensureFreshGeocode(db, failed, at('2027-01-08', '12:05'))).geocodeStatus).toBe('error');
    expect((await ensureFreshGeocode(db, failed, at('2027-01-08', '12:20'))).geocodeStatus).toBe('disabled');
  });
});

describe('fjärde granskningen', () => {
  it('två likadana förfrågningar samtidigt blir ett jobb', async () => {
    const T = at('2027-01-10', '10:00');
    const input = { ...intake, phone: '073-212 12 12', street: 'Samtidigvägen 1' };
    const [a, b] = await Promise.all([createJobFromIntake(db, input, T), createJobFromIntake(db, input, T)]);
    expect(a.jobId).toBe(b.jobId);
    expect([a.duplicate, b.duplicate].sort()).toEqual([false, true]);
  });

  it('en avvisad putsares SMS-länkar slutar fungera', async () => {
    const T = at('2027-01-10', '11:00');
    const { invite } = await createCleanerInvite(db, { name: 'X', phone: null, email: null, sendSms: false }, T);
    const c = await submitOnboarding(db, invite.id, { ...baseCleaner, phone: '070-555 12 34', email: 'x@example.com', coversAllAreas: true, postalPrefixes: [] }, T);
    await setCleanerStatus(db, c.id, 'active', { fSkattVerified: true }, T);
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-222 12 12', street: 'Avvisadvägen 1' }, T);
    const [inv] = await db.select().from(jobInvitations).where(and(eq(jobInvitations.jobId, jobId), eq(jobInvitations.cleanerId, c.id)));
    const token = invitationLink(inv).split('/j/')[1];
    expect(await getInvitationByToken(db, token)).not.toBeNull();
    await setCleanerStatus(db, c.id, 'rejected', {}, T);
    expect(await getInvitationByToken(db, token)).toBeNull();
    const [after] = await db.select().from(jobInvitations).where(eq(jobInvitations.id, inv.id));
    expect(after.status).toBe('withdrawn');
  });

  it('inloggningskoder som gått ut eller ersatts skickas inte', async () => {
    const [old, newer] = await db
      .insert(messages)
      .values([
        { channel: 'sms', recipient: '+46707777777', body: 'Din kod: 111111', kind: 'login_code', sendAfter: at('2027-01-10', '11:55'), createdAt: at('2027-01-10', '11:40') },
        { channel: 'sms', recipient: '+46707777778', body: 'Din kod: 222222', kind: 'login_code', sendAfter: at('2027-01-10', '11:55'), createdAt: at('2027-01-10', '11:58') },
      ])
      .returning();
    const [newest] = await db
      .insert(messages)
      .values({ channel: 'sms', recipient: '+46707777778', body: 'Din kod: 333333', kind: 'login_code', sendAfter: at('2027-01-10', '12:30'), createdAt: at('2027-01-10', '11:59') })
      .returning();
    await processOutbox(db, at('2027-01-10', '12:00'), { ids: [old.id, newer.id] });
    const rows = await db.select().from(messages).where(inArray(messages.id, [old.id, newer.id, newest.id]));
    expect(rows.find((r) => r.id === old.id)?.status).toBe('cancelled'); // gått ut
    expect(rows.find((r) => r.id === newer.id)?.status).toBe('cancelled'); // ersatt
    expect(rows.find((r) => r.id === newest.id)?.status).toBe('queued');
  });

  it('påminnelser som inte längre stämmer med jobbets läge skickas inte, och klarmarkering stoppar påminnelsen', async () => {
    const T = at('2027-01-11', '10:00');
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-232 32 32', street: 'Lägesvägen 1' }, T);
    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, jobId)).limit(1);
    const { bidId } = await submitBid(db, inv.id, { priceExVatOre: 150000, slots: [at('2027-01-11', '15:00')] }, T);
    await sendOffer(db, jobId, bidId, { markupOre: 30000 }, T);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const slot = (await getCleanerJobView(db, inv.id, T)).slots[0];
    await confirmBooking(db, jobId, { offerRevision: job.offerSentAt!.getTime(), slotId: slot.id, useRut: false, buyers: [], acceptedTerms: true }, T);
    // Påminnelse om klarmarkering köas 22:00 → skjuts till 07:00.
    await runScheduler(db, at('2027-01-11', '22:00'));
    const [reminder] = await msgs({ kind: 'cleaner_completion_reminder', jobId });
    expect(reminder.status).toBe('queued');
    await markDone(db, jobId, { workedMinutes: 90 }, 'admin', at('2027-01-11', '22:30'));
    expect((await db.select().from(messages).where(eq(messages.id, reminder.id)))[0].status).toBe('cancelled');
    // Och en köad dagen-innan-påminnelse för ett klart jobb stoppas vid utskick.
    const [stale] = await db
      .insert(messages)
      .values({ channel: 'sms', recipient: '+46709990000', body: 'x', kind: 'customer_day_before', jobId, sendAfter: at('2027-01-12', '07:00') })
      .returning();
    await processOutbox(db, at('2027-01-12', '07:01'), { ids: [stale.id] });
    const [s2] = await db.select().from(messages).where(eq(messages.id, stale.id));
    expect(s2.status).toBe('cancelled');
    expect(s2.error).toContain('Inte längre aktuellt');
  });

  it('påminnelserna säger datum i stället för "imorgon"', () => {
    const start = at('2027-01-14', '09:00');
    const summary = { id: 1001, windowCount: 10, cleaningSides: 'all' as const, hasSprojs: false, propertyType: 'house' as const, city: 'Bromma' };
    expect(tpl.customerDayBefore(start)).not.toContain('imorgon');
    expect(tpl.customerDayBefore(start)).toContain('tor 14 jan kl 09:00');
    expect(tpl.cleanerDayBefore(summary, { start, street: 'Gatan 1' }, 'x')).toContain('tor 14 jan kl 09:00');
  });
});

describe('inloggning som varar och avvisade putsare', () => {
  const DAY = 24 * 60 * 60 * 1000;

  it('inloggningen förnyas när den används, men gäller högst ett år', async () => {
    const T = at('2027-03-01', '12:00');
    await requestLoginCode(db, ADMIN, T);
    const { token } = await verifyLoginCode(db, ADMIN, codeSentTo(ADMIN), T);
    const later = (days: number) => new Date(T.getTime() + days * DAY);
    // Används den var 80:e dag gäller den hela året, utan ny kod.
    for (const days of [80, 160, 240, 320, 364]) {
      expect(await userForSessionToken(db, token, later(days))).not.toBeNull();
    }
    expect(await userForSessionToken(db, token, later(366))).toBeNull();
  });

  it('den sista förlängningen når ända fram till ettårsgränsen', async () => {
    const T = at('2027-03-07', '12:00');
    await requestLoginCode(db, ADMIN, T);
    const { token } = await verifyLoginCode(db, ADMIN, codeSentTo(ADMIN), T);
    const later = (days: number) => new Date(T.getTime() + days * DAY);
    // Besök dag 274 ger utgång dag 364; besöket dag 276 ska förlänga till dag 365 (mindre än ett dygn).
    for (const days of [80, 160, 240, 274, 276]) {
      expect(await userForSessionToken(db, token, later(days))).not.toBeNull();
    }
    expect(await userForSessionToken(db, token, later(364.5))).not.toBeNull();
    expect(await userForSessionToken(db, token, later(365.1))).toBeNull();
  });

  it('en inloggning som inte används går ut efter 90 dagar', async () => {
    const T = at('2027-03-02', '12:00');
    await requestLoginCode(db, ADMIN, T);
    const { token } = await verifyLoginCode(db, ADMIN, codeSentTo(ADMIN), T);
    expect(await userForSessionToken(db, token, new Date(T.getTime() + 91 * DAY))).toBeNull();
  });

  it('bara misslyckade meddelanden kan skickas om, aldrig inloggningskoder', async () => {
    const T = at('2027-03-03', '12:00');
    const [code, sms, sent] = await db
      .insert(messages)
      .values([
        { channel: 'sms', recipient: ADMIN, body: 'Din kod till Rutputs: ******', kind: 'login_code', status: 'failed', sendAfter: T },
        { channel: 'sms', recipient: ADMIN, body: 'Nytt bud', kind: 'admin_new_bid', status: 'failed', sendAfter: T },
        { channel: 'sms', recipient: ADMIN, body: 'Nytt bud', kind: 'admin_new_bid', status: 'sent', sendAfter: T },
      ])
      .returning();
    expect(await retryFailedMessage(db, code.id, T)).toBe(false);
    expect(await retryFailedMessage(db, sms.id, T)).toBe(true);
    expect(await retryFailedMessage(db, sent.id, T)).toBe(false);
  });

  it('köade meddelanden till en avvisad putsare skickas inte, utom avbokningsbesked', async () => {
    const T = at('2027-03-04', '10:00');
    const { invite } = await createCleanerInvite(db, { name: 'Y', phone: null, email: null, sendSms: false }, T);
    const c = await submitOnboarding(db, invite.id, { ...baseCleaner, phone: '070-555 98 76', email: 'y@example.com', coversAllAreas: true, postalPrefixes: [] }, T);
    await setCleanerStatus(db, c.id, 'active', { fSkattVerified: true }, T);

    // En förfrågan som kommer in på kvällen väntar i kön till kl 07.
    const { jobId } = await createJobFromIntake(db, { ...intake, phone: '073-298 76 54', street: 'Kvällsvägen 1' }, at('2027-03-04', '22:00'));
    const [queued] = (await msgs({ kind: 'cleaner_invitation', jobId })).filter((m) => m.cleanerId === c.id);
    expect(queued.status).toBe('queued');

    await setCleanerStatus(db, c.id, 'rejected', {}, at('2027-03-04', '22:10'));
    const [cancelled] = await db.select().from(messages).where(eq(messages.id, queued.id));
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.error).toBe('Putsaren är avvisad');

    // Det som köas efter avvisningen (t.ex. en påminnelse) stoppas vid utskick; avbokningsbeskedet går fram.
    const [reminder, cancelNotice] = await db
      .insert(messages)
      .values([
        { channel: 'sms', recipient: c.phone, body: 'påminnelse', kind: 'cleaner_day_before', cleanerId: c.id, sendAfter: at('2027-03-05', '07:00') },
        { channel: 'sms', recipient: c.phone, body: 'avbokat', kind: 'cleaner_cancelled', cleanerId: c.id, sendAfter: at('2027-03-05', '07:00') },
      ])
      .returning();
    await processOutbox(db, at('2027-03-05', '07:01'), { ids: [reminder.id, cancelNotice.id] });
    const rows = await db.select().from(messages).where(inArray(messages.id, [reminder.id, cancelNotice.id]));
    expect(rows.find((r) => r.id === reminder.id)?.status).toBe('cancelled');
    expect(rows.find((r) => r.id === cancelNotice.id)?.status).toBe('sent');
  });

  it('en putsares inloggningskod är kopplad till putsaren och stoppas och maskeras vid avvisning', async () => {
    const T = at('2027-03-06', '10:00');
    const { invite } = await createCleanerInvite(db, { name: 'Z', phone: null, email: null, sendSms: false }, T);
    const c = await submitOnboarding(db, invite.id, { ...baseCleaner, phone: '070-555 45 45', email: 'z@example.com' }, T);
    await setCleanerStatus(db, c.id, 'active', { fSkattVerified: true }, T);

    await requestLoginCode(db, c.phone, T);
    const [sent] = (await msgs({ kind: 'login_code', recipient: c.phone })).slice(-1);
    expect(sent.cleanerId).toBe(c.id);

    // En kod som väntar på omförsök (t.ex. efter ett fel hos SMS-leverantören).
    const [retry] = await db
      .insert(messages)
      .values({ channel: 'sms', recipient: c.phone, body: 'Din kod till Rutputs: 482913', kind: 'login_code', cleanerId: c.id, sendAfter: at('2027-03-06', '10:05'), createdAt: T })
      .returning();
    await setCleanerStatus(db, c.id, 'rejected', {}, at('2027-03-06', '10:01'));
    const [after] = await db.select().from(messages).where(eq(messages.id, retry.id));
    expect(after.status).toBe('cancelled');
    expect(after.body).toBe('Din kod till Rutputs: ******');
  });
});

describe('räknade fönster i tidigare jobb', () => {
  async function doneJobAt(jobIdOfNeighbour: number, counted: number, createdAt: Date, completedAt: Date) {
    const [src] = await db.select().from(jobs).where(eq(jobs.id, jobIdOfNeighbour));
    const [row] = await db
      .insert(jobs)
      .values({
        customerId: src.customerId,
        propertyId: src.propertyId,
        windowCount: 10,
        cleaningSides: 'all',
        riktprisOre: 100000,
        status: 'done',
        countedWindowCount: counted,
        createdAt,
        completedAt,
        updatedAt: completedAt,
      })
      .returning();
    return row;
  }

  it('en grannes lägenhet på samma gatuadress räknas inte som samma bostad', async () => {
    const T = at('2027-05-01', '10:00');
    const flat = { ...intake, propertyType: 'apartment' as const, street: 'Höghusgatan 3' };
    const a = await createJobFromIntake(db, { ...flat, name: 'Granne A', email: 'a@example.com', phone: '073-501 01 01' }, T);
    const neighbourJob = await doneJobAt(a.jobId, 30, at('2027-01-10', '10:00'), at('2027-01-20', '10:00'));
    const b = await createJobFromIntake(db, { ...flat, name: 'Granne B', email: 'b@example.com', phone: '073-502 02 02' }, T);
    const detail = await getJobDetail(db, b.jobId);
    expect(detail.previousJobs.find((p) => p.id === neighbourJob.id)).toBeUndefined();
    expect(detail.lastCountedAtAddress).toBeNull();
  });

  it('senast räknat är det jobb som blev klart sist, inte det som kom in sist', async () => {
    const T = at('2027-05-02', '10:00');
    const house = { ...intake, street: 'Ordningsvägen 5', name: 'Villa V', email: 'v@example.com', phone: '073-503 03 03' };
    const current = await createJobFromIntake(db, house, T);
    // Januariförfrågan klar i mars (20 fönster), februariförfrågan klar i februari (10 fönster).
    const january = await doneJobAt(current.jobId, 20, at('2027-01-15', '10:00'), at('2027-03-10', '10:00'));
    await doneJobAt(current.jobId, 10, at('2027-02-01', '10:00'), at('2027-02-05', '10:00'));
    const detail = await getJobDetail(db, current.jobId);
    expect(detail.lastCountedAtAddress?.id).toBe(january.id);
    expect(detail.lastCountedAtAddress?.countedWindowCount).toBe(20);
  });
});

describe('Street View som saknas', () => {
  /** Låtsas-Google: geokodningen lyckas alltid, Street View svarar med det som står på tur i listan. */
  function fakeGoogle(streetView: { status: string; error_message?: string }[]) {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string | URL) => {
      const u = String(url);
      calls.push(u.includes('/geocode/') ? 'geocode' : 'streetview');
      const body = u.includes('/geocode/')
        ? { status: 'OK', results: [{ formatted_address: 'Gatan 1, Bromma', geometry: { location: { lat: 59.33, lng: 17.95 } } }] }
        : { ...streetView.shift()!, pano_id: 'pano-1', location: { lat: 59.3301, lng: 17.9501 } };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    return calls;
  }

  async function freshProperty(street: string, T: Date) {
    const { jobId } = await createJobFromIntake(db, { ...intake, street, phone: '073-600 00 00', email: `${street.replace(/\W/g, '')}@example.com` }, T);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    const [property] = await db.select().from(properties).where(eq(properties.id, job.propertyId));
    return property;
  }

  it('försöker igen efter en kvart när Google nekar Street View, och behåller kartan under tiden', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const T = at('2027-06-01', '10:00');
      const calls = fakeGoogle([{ status: 'REQUEST_DENIED', error_message: 'not authorized' }, { status: 'OK' }]);
      const denied = await ensureFreshGeocode(db, await freshProperty('Nekadvägen 1', T), T);
      expect(denied.geocodeStatus).toBe('ok');
      expect(denied.lat).not.toBeNull();
      expect(denied.panoId).toBeNull();
      expect(denied.streetViewStatus).toBe('error');
      expect(errors.mock.calls.some((c) => String(c[0]).includes('Street View svarade REQUEST_DENIED'))).toBe(true);

      // Efter 5 minuter: inget nytt anrop. Efter 20 minuter: bara ett nytt Street View-anrop
      // (adressen slås inte upp igen) som lyckas.
      const calledBefore = calls.length;
      expect(await ensureFreshGeocode(db, denied, at('2027-06-01', '10:05'))).toBe(denied);
      expect(calls.length).toBe(calledBefore);
      const fixed = await ensureFreshGeocode(db, denied, at('2027-06-01', '10:20'));
      expect(calls.slice(calledBefore)).toEqual(['streetview']);
      expect(fixed.panoId).toBe('pano-1');
      expect(fixed.streetViewStatus).toBe('ok');
      expect(fixed.geocodedAt).toEqual(denied.geocodedAt);
    } finally {
      delete process.env.GOOGLE_MAPS_SERVER_KEY;
      vi.unstubAllGlobals();
      errors.mockRestore();
    }
  });

  it('två samtidiga försök frågar Google en gång, och ett sent svar skriver inte över ett nyare resultat', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const T = at('2027-06-04', '10:00');
      fakeGoogle([{ status: 'REQUEST_DENIED' }]);
      const stale = await ensureFreshGeocode(db, await freshProperty('Samtidiggatan 1', T), T);
      expect(stale.streetViewStatus).toBe('error');

      // Två sidvisningar samtidigt efter 20 minuter: bara den ena anropar Google.
      const calls = fakeGoogle([{ status: 'OK' }, { status: 'ZERO_RESULTS' }]);
      const later = at('2027-06-04', '10:20');
      const [a, b] = await Promise.all([ensureFreshGeocode(db, stale, later), ensureFreshGeocode(db, stale, later)]);
      expect(calls).toEqual(['streetview']);
      const [row] = await db.select().from(properties).where(eq(properties.id, stale.id));
      expect(row.panoId).toBe('pano-1');
      expect([a.panoId, b.panoId]).toContain('pano-1');

      // Ett försök vars svar kommer efter att någon annan hunnit uppdatera raden sparas inte.
      const [reset] = await db
        .update(properties)
        .set({ panoId: null, streetViewStatus: 'error', streetViewCheckedAt: at('2027-06-04', '10:00') })
        .where(eq(properties.id, stale.id))
        .returning();
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => {
          await gate;
          return new Response(JSON.stringify({ status: 'ZERO_RESULTS' }), { status: 200 });
        })
      );
      const slow = ensureFreshGeocode(db, reset, at('2027-06-04', '10:40'));
      await new Promise((r) => setTimeout(r, 20));
      // Under tiden: en ny uppslagning sparar ett panorama med en annan tidsstämpel.
      await db
        .update(properties)
        .set({ panoId: 'pano-2', streetViewStatus: 'ok', streetViewCheckedAt: at('2027-06-04', '10:41') })
        .where(eq(properties.id, stale.id));
      release();
      expect((await slow).panoId).toBe('pano-2');
      const [after] = await db.select().from(properties).where(eq(properties.id, stale.id));
      expect(after.panoId).toBe('pano-2');
      expect(after.streetViewStatus).toBe('ok');
    } finally {
      delete process.env.GOOGLE_MAPS_SERVER_KEY;
      vi.unstubAllGlobals();
      errors.mockRestore();
    }
  });

  it('kollar igen efter tre dagar när Google inte har någon bild vid adressen', async () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    try {
      const T = at('2027-06-02', '10:00');
      const calls = fakeGoogle([{ status: 'ZERO_RESULTS' }, { status: 'OK' }]);
      const none = await ensureFreshGeocode(db, await freshProperty('Bildlösa vägen 1', T), T);
      expect(none.streetViewStatus).toBe('none');
      const calledBefore = calls.length;
      expect(await ensureFreshGeocode(db, none, at('2027-06-04', '10:00'))).toBe(none);
      expect(calls.length).toBe(calledBefore);
      expect((await ensureFreshGeocode(db, none, at('2027-06-05', '10:01'))).panoId).toBe('pano-1');
    } finally {
      delete process.env.GOOGLE_MAPS_SERVER_KEY;
      vi.unstubAllGlobals();
    }
  });

  it('ett adressuppslag från före ändringen utan Street View kollas om direkt, utan att adressen slås upp igen', async () => {
    const T = at('2027-06-03', '10:00');
    const [p] = await db.select().from(properties).limit(1);
    const [old] = await db
      .update(properties)
      .set({ geocodeStatus: 'ok', lat: 59.3, lng: 17.9, panoId: null, streetViewStatus: null, streetViewCheckedAt: null, geocodedAt: at('2027-06-03', '09:00') })
      .where(eq(properties.id, p.id))
      .returning();

    // Utan nyckel ändras ingenting: kartan ligger kvar.
    expect(await ensureFreshGeocode(db, old, T)).toBe(old);

    process.env.GOOGLE_MAPS_SERVER_KEY = 'test-key';
    try {
      const calls = fakeGoogle([{ status: 'OK' }]);
      const fixed = await ensureFreshGeocode(db, old, T);
      expect(calls).toEqual(['streetview']);
      expect(fixed.panoId).toBe('pano-1');
      expect(fixed.lat).toBe(59.3);
      expect(fixed.geocodeStatus).toBe('ok');
    } finally {
      delete process.env.GOOGLE_MAPS_SERVER_KEY;
      vi.unstubAllGlobals();
    }
  });
});

describe('manuellt inlagd bokning', () => {
  const T = at('2027-07-01', '10:00');
  const START = at('2027-07-10', '09:00');
  const base = {
    ...intake,
    name: 'Bokad Före',
    email: 'bokad@example.com',
    phone: '073-700 70 70',
    street: 'Förbokadvägen 3',
    windowCount: 20,
    useRut: true,
    buyers: [{ personnummer: '811218-9876', sharePercent: 100 }],
    start: START,
    cleanerPriceOre: 230000,
    customerPaysOre: null,
    notifyCustomer: false,
  };
  let nisse: Awaited<ReturnType<typeof onboard>>;
  let bookedId: number;

  it('bokas direkt, putsaren får allt och kunden ingenting', async () => {
    nisse = await onboard({ companyName: 'Städnisse', phone: '070-777 77 77', email: 'nisse@example.com', coversAllAreas: true, postalPrefixes: [] }, T);
    const { job, duplicate } = await createManualBooking(db, { ...base, cleanerId: nisse.id }, 'admin', T);
    expect(duplicate).toBe(false);
    bookedId = job.id;
    expect(job.status).toBe('booked');
    expect(job.scheduledStart).toEqual(START);
    expect(job.quietCustomer).toBe(true);
    // 2 300 kr + formelns pålägg (150 + 10 %) → 1 675 kr efter RUT, avrundat uppåt till 1 680 kr.
    expect(job.customerPaysOre).toBe(168000);
    expect(job.totalExVatOre! - 230000).toBe(job.markupOre);
    expect(decryptPii(job.rutBuyers![0].pnrEnc)).toBe('198112189876');

    const [inv] = await db.select().from(jobInvitations).where(eq(jobInvitations.jobId, job.id));
    expect(inv.status).toBe('won');
    expect(inv.cleanerId).toBe(nisse.id);
    const [bid] = await db.select().from(bids).where(eq(bids.jobId, job.id));
    expect(bid.status).toBe('accepted');
    expect(bid.priceExVatOre).toBe(230000);

    const jobMsgs = await msgs({ jobId: job.id });
    expect(jobMsgs.map((m) => m.kind).sort()).toEqual(['cleaner_won', 'cleaner_won_email']);
    const wonSms = jobMsgs.find((m) => m.kind === 'cleaner_won')!.body;
    expect(wonSms).toContain('Förbokadvägen 3');
    expect(wonSms).toContain('Kund: Bokad');

    // Putsaren ser jobbet som bokat på sin länk.
    expect((await getCleanerJobView(db, inv.id, T)).mode).toBe('booked');

    // Dubbelklick: samma jobb igen.
    const again = await createManualBooking(db, { ...base, cleanerId: nisse.id }, 'admin', at('2027-07-01', '10:01'));
    expect(again.duplicate).toBe(true);
    expect(again.job.id).toBe(job.id);
  });

  it('en avbokad inmatning som läggs in igen inom tio minuter blir ett nytt jobb', async () => {
    const input = { ...base, email: 'ratta@example.com', phone: '073-700 70 75', cleanerId: nisse.id };
    const first = await createManualBooking(db, input, 'admin', T);
    await cancelJob(db, first.job.id, { reason: 'Fel pris', notifyCustomer: false, notifyCleaner: false }, at('2027-07-01', '10:02'));
    const second = await createManualBooking(db, { ...input, cleanerPriceOre: 240000 }, 'admin', at('2027-07-01', '10:03'));
    expect(second.duplicate).toBe(false);
    expect(second.job.id).not.toBe(first.job.id);
    expect(await msgs({ kind: 'cleaner_won', jobId: second.job.id })).toHaveLength(1);
  });

  it('dagen innan får bara putsaren SMS, och efter klarmarkering får kunden tack-SMS:et', async () => {
    const [booked] = await db.select().from(jobs).where(eq(jobs.id, bookedId));
    await runScheduler(db, at('2027-07-09', '18:30'));
    expect(await msgs({ kind: 'cleaner_day_before', jobId: booked.id })).toHaveLength(1);
    expect(await msgs({ kind: 'customer_day_before', jobId: booked.id })).toHaveLength(0);

    await markDone(db, booked.id, { workedMinutes: 120, countedWindows: 20 }, `cleaner:${nisse.id}`, at('2027-07-10', '12:00'));
    expect(await msgs({ kind: 'customer_thanks', jobId: booked.id })).toHaveLength(1);
  });

  it('tar kundens överenskomna pris och stoppar ett pris som inte täcker putsaren', async () => {
    const agreed = await createManualBooking(
      db,
      { ...base, email: 'pris@example.com', phone: '073-700 70 71', cleanerId: nisse.id, customerPaysOre: 170000 },
      'admin',
      T
    );
    // 1 700 kr efter RUT = 3 400 kr inkl. moms = 2 720 kr exkl. moms → marginal 420 kr.
    expect(agreed.job.totalInclVatOre).toBe(340000);
    expect(agreed.job.markupOre).toBe(42000);

    await expect(
      createManualBooking(db, { ...base, email: 'lagt@example.com', phone: '073-700 70 72', cleanerId: nisse.id, customerPaysOre: 100000 }, 'admin', T)
    ).rejects.toThrow('täcker inte');
  });

  it('utan RUT är det överenskomna priset kundens totalpris inkl. moms', async () => {
    const noRut = { ...base, useRut: false, buyers: [], cleanerId: nisse.id };
    const agreed = await createManualBooking(db, { ...noRut, email: 'utanrut@example.com', phone: '073-700 70 76', customerPaysOre: 340000 }, 'admin', T);
    // 3 400 kr inkl. moms = 2 720 kr exkl. moms → marginal 420 kr, inget RUT-avdrag.
    expect(agreed.job.useRut).toBe(false);
    expect(agreed.job.customerPaysOre).toBe(340000);
    expect(agreed.job.totalInclVatOre).toBe(340000);
    expect(agreed.job.rutDeductionOre).toBe(0);
    expect(agreed.job.markupOre).toBe(42000);
    expect(agreed.job.rutBuyers).toBeNull();

    // Utan angivet pris: formeln utan RUT (2 300 + 380 kr) × 1,25 = 3 350 kr.
    const formula = await createManualBooking(db, { ...noRut, email: 'formel@example.com', phone: '073-700 70 77', customerPaysOre: null }, 'admin', T);
    expect(formula.job.customerPaysOre).toBe(335000);
    expect(formula.job.markupOre).toBe(38000);

    // 2 800 kr inkl. moms = 2 240 kr exkl. moms, mindre än putsarens 2 300 kr.
    await expect(
      createManualBooking(db, { ...noRut, email: 'forlagt@example.com', phone: '073-700 70 78', customerPaysOre: 280000 }, 'admin', T)
    ).rejects.toThrow('täcker inte');
  });

  it('kan skicka bekräftelse till kunden om man vill, och visar vilket fält som är fel', async () => {
    const loud = await createManualBooking(
      db,
      { ...base, email: 'bekr@example.com', phone: '073-700 70 73', cleanerId: nisse.id, notifyCustomer: true },
      'admin',
      T
    );
    expect(loud.job.quietCustomer).toBe(false);
    expect(await msgs({ kind: 'customer_booked', jobId: loud.job.id })).toHaveLength(1);

    await expect(createManualBooking(db, { ...base, email: 'inte-en-adress', cleanerId: nisse.id }, 'admin', T)).rejects.toThrow('E-post');
    await expect(
      createManualBooking(db, { ...base, email: 'utan@example.com', phone: '073-700 70 74', cleanerId: nisse.id, buyers: [] }, 'admin', T)
    ).rejects.toThrow('RUT');
  });
});

describe('områden utanför Stockholm', () => {
  it('skickar jobb utanför Stockholm bara till putsare med ortens postnummer', async () => {
    const T = at('2027-06-01', '10:00');
    const orebro = { ...intake, phone: '073-270 70 70', street: 'Örebrovägen 1', postalCode: '702 10', city: 'Örebro' };
    const none = await createJobFromIntake(db, orebro, T);
    expect(none.invited).toBe(0);
    const [notice] = await msgs({ kind: 'admin_new_job', jobId: none.jobId });
    expect(notice.body).toContain('Ingen putsare täcker området');

    const local = await onboard({ companyName: 'Örebroputs', phone: '070-270 70 70', email: 'orebro@example.com', postalPrefixes: ['70'] }, T);
    const { jobId: localJob, invited } = await createJobFromIntake(db, { ...orebro, street: 'Örebrovägen 2' }, T);
    expect(invited).toBe(1);
    const invites = await msgs({ kind: 'cleaner_invitation', jobId: localJob });
    expect(invites.map((m) => m.recipient)).toEqual(['+46702707070']);
    await setCleanerStatus(db, local.id, 'paused', {}, T);
  });

  it('hela Örebroområdet täcker orterna där och kan kombineras med hela Stockholmsområdet', () => {
    const all = AREA_REGIONS[1].allValue!.split(',');
    const orebro = { coversAllAreas: false, postalPrefixes: all };
    expect(['702 10', '692 30', '713 31', '719 30'].every((p) => coversPostalCode(orebro, p))).toBe(true);
    expect(['168 30', '732 30'].some((p) => coversPostalCode(orebro, p))).toBe(false);
    expect(areaText(orebro)).toBe('Hela Örebroområdet');
    expect(extraPrefixes({ postalPrefixes: [...all, '761'] })).toEqual(['761']);

    const both = { coversAllAreas: true, postalPrefixes: all };
    expect(coversPostalCode(both, '168 30') && coversPostalCode(both, '702 10')).toBe(true);
    expect(coversPostalCode(both, '411 01')).toBe(false);
    expect(areaText(both)).toBe('Hela Stockholmsområdet, Hela Örebroområdet');
    expect(areaText({ coversAllAreas: false, postalPrefixes: ['70', '692'] })).toBe('Örebro, Kumla');
  });
});
