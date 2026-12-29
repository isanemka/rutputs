import { and, eq, isNull } from 'drizzle-orm';
import type { DB, Executor } from '@/db';
import { cleanerInvites, cleaners, jobInvitations, users, type CleanerServices } from '@/db/schema';
import { parseToken, randomSalt, verifyToken } from './crypto';
import { FlowError, notifyAdmins, quietHours } from './notify';
import { cancelQueuedForCleaner, queueMessage } from './messaging/outbox';
import { getSettings } from './settings';
import { tpl } from './templates';
import { hours } from './time';
import { absoluteUrl, onboardingLink } from './urls';
import { normalizeOrgNr, normalizePhone, normalizePostalCode, postalCodeMatches } from './validation';

const INVITE_VALID_DAYS = 30;

export async function createCleanerInvite(
  db: DB,
  input: { name?: string | null; phone?: string | null; email?: string | null; sendSms: boolean },
  now = new Date()
) {
  const phone = input.phone ? normalizePhone(input.phone) : null;
  if (input.phone && !phone) throw new FlowError('Ogiltigt mobilnummer');
  if (input.sendSms && !phone) throw new FlowError('Ange mobilnummer för att skicka inbjudan via SMS');

  const [invite] = await db
    .insert(cleanerInvites)
    .values({
      tokenSalt: randomSalt(),
      name: input.name?.trim() || null,
      phone,
      email: input.email?.trim() || null,
      expiresAt: new Date(now.getTime() + hours(24 * INVITE_VALID_DAYS)),
      createdAt: now,
    })
    .returning();
  const link = onboardingLink(invite);

  if (input.sendSms && phone) {
    const settings = await getSettings(db);
    await queueMessage(
      db,
      { channel: 'sms', recipient: phone, body: tpl.cleanerInviteSms(invite.name, link), kind: 'cleaner_invite' },
      now,
      quietHours(settings)
    );
  }
  return { invite, link };
}

export async function getInviteByToken(db: Executor, token: string, now = new Date()) {
  const parsed = parseToken(token);
  if (!parsed) return null;
  const [invite] = await db.select().from(cleanerInvites).where(eq(cleanerInvites.id, parsed.id));
  if (!invite || !verifyToken('invite', invite.id, invite.tokenSalt, parsed.sig)) return null;
  const state = invite.revokedAt
    ? 'revoked'
    : invite.usedAt
      ? 'used'
      : invite.expiresAt < now
        ? 'expired'
        : 'open';
  return { invite, state } as const;
}

export interface OnboardingInput {
  companyName: string;
  orgNr: string;
  fSkatt: boolean;
  contactName: string;
  phone: string;
  email: string;
  street: string;
  postalCode: string;
  city: string;
  coversAllAreas: boolean;
  postalPrefixes: string[];
  services: CleanerServices;
  insuranceCompany: string;
  insuranceConfirmed: boolean;
  acceptedAgreement: boolean;
  acceptedDpa: boolean;
}

export async function submitOnboarding(db: DB, inviteId: number, input: OnboardingInput, now = new Date()) {
  const [invite] = await db.select().from(cleanerInvites).where(eq(cleanerInvites.id, inviteId));
  if (!invite || invite.usedAt || invite.revokedAt || invite.expiresAt < now) {
    throw new FlowError('Inbjudan är inte längre giltig');
  }
  const orgNr = normalizeOrgNr(input.orgNr);
  if (!orgNr) throw new FlowError('Organisationsnumret är inte giltigt');
  const phone = normalizePhone(input.phone);
  if (!phone) throw new FlowError('Mobilnumret är inte giltigt');
  if (!input.fSkatt) throw new FlowError('Du behöver ha F-skatt för att utföra uppdrag åt Rutputs');
  if (!input.insuranceConfirmed || !input.insuranceCompany.trim()) throw new FlowError('Ange ditt försäkringsbolag och bekräfta att du har ansvarsförsäkring');
  if (!input.acceptedAgreement || !input.acceptedDpa) throw new FlowError('Du behöver godkänna båda avtalen');
  if (!input.coversAllAreas && input.postalPrefixes.length === 0) throw new FlowError('Välj minst ett område');
  for (const field of ['companyName', 'contactName', 'email', 'street', 'city'] as const) {
    if (!input[field].trim()) throw new FlowError('Fyll i alla obligatoriska fält');
  }
  const postalCode = normalizePostalCode(input.postalCode);
  if (!postalCode) throw new FlowError('Postnumret är inte giltigt');

  const [existingUser] = await db.select().from(users).where(eq(users.phone, phone));
  if (existingUser) throw new FlowError('Det finns redan ett konto med det mobilnumret. Kontakta Rutputs.');

  const settings = await getSettings(db);
  const cleaner = await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(users)
      .values({ role: 'cleaner', phone, name: input.contactName.trim(), email: input.email.trim() })
      .returning();
    const [c] = await tx
      .insert(cleaners)
      .values({
        userId: user.id,
        status: 'pending',
        companyName: input.companyName.trim(),
        orgNr,
        fSkatt: true,
        contactName: input.contactName.trim(),
        phone,
        email: input.email.trim(),
        street: input.street.trim(),
        postalCode,
        city: input.city.trim(),
        coversAllAreas: input.coversAllAreas,
        postalPrefixes: prefixesToSave(input),
        services: input.services,
        insuranceCompany: input.insuranceCompany.trim(),
        insuranceConfirmed: true,
        termsVersion: settings.terms.version,
        termsAcceptedAt: now,
        dpaAcceptedAt: now,
        createdAt: now,
      })
      .returning();
    const [claimed] = await tx
      .update(cleanerInvites)
      .set({ usedAt: now, cleanerId: c.id })
      .where(and(eq(cleanerInvites.id, inviteId), isNull(cleanerInvites.usedAt)))
      .returning();
    if (!claimed) throw new FlowError('Inbjudan har redan använts');

    // Notiserna köas i samma transaktion: misslyckas något är inbjudan inte förbrukad och kan användas igen.
    const mail = tpl.cleanerOnboardingEmail(c.contactName, settings.company);
    await queueMessage(
      tx,
      { channel: 'email', recipient: c.email, subject: mail.subject, body: mail.body, kind: 'cleaner_onboarding_email', cleanerId: c.id },
      now,
      quietHours(settings)
    );
    await notifyAdmins(tx, settings, 'admin_cleaner_signup', tpl.adminCleanerSignup(c.companyName, absoluteUrl(`/admin/putsare/${c.id}`)), null, now);
    return c;
  });
  return cleaner;
}

export async function setCleanerStatus(
  db: DB,
  cleanerId: number,
  status: 'active' | 'paused' | 'rejected',
  opts: { fSkattVerified?: boolean } = {},
  now = new Date()
) {
  const settings = await getSettings(db);
  // Status och välkomst-SMS sparas tillsammans: misslyckas kön är putsaren inte
  // godkänd än, och nästa försök skickar SMS:et.
  return db.transaction(async (tx) => {
    // FOR NO KEY UPDATE: serialiserar statusändringar men blockerar inte nyckelkontrollen
    // (FOR KEY SHARE) när andra transaktioner köar meddelanden till putsaren. Med FOR UPDATE
    // kunde en avvisning och en samtidig bokning vänta på varandra (deadlock).
    const [current] = await tx.select().from(cleaners).where(eq(cleaners.id, cleanerId)).for('no key update');
    if (!current) throw new FlowError('Putsaren finns inte');
    if (status === 'active' && !current.fSkattVerifiedAt && !opts.fSkattVerified) {
      throw new FlowError('Kontrollera F-skatten (t.ex. på skatteverket.se) innan du godkänner');
    }
    const [updated] = await tx
      .update(cleaners)
      .set({
        status,
        approvedAt: status === 'active' ? (current.approvedAt ?? now) : current.approvedAt,
        fSkattVerifiedAt: opts.fSkattVerified ? (current.fSkattVerifiedAt ?? now) : current.fSkattVerifiedAt,
      })
      .where(eq(cleaners.id, cleanerId))
      .returning();

    if (status === 'rejected') {
      // Gamla SMS-länkar ska sluta fungera: byt salt på putsarens förfrågningar
      // och stäng de som fortfarande är öppna.
      const invs = await tx.select().from(jobInvitations).where(eq(jobInvitations.cleanerId, cleanerId));
      for (const inv of invs) {
        await tx
          .update(jobInvitations)
          .set({ tokenSalt: randomSalt(), status: ['pending', 'bid'].includes(inv.status) ? 'withdrawn' : inv.status })
          .where(eq(jobInvitations.id, inv.id));
      }
      // Köade SMS och mejl (t.ex. en förfrågan som väntar till kl 07) ska inte gå ut.
      await cancelQueuedForCleaner(tx, cleanerId);
    }

    if (status === 'active' && !current.approvedAt) {
      await queueMessage(
        tx,
        { channel: 'sms', recipient: updated.phone, body: tpl.cleanerApproved(absoluteUrl('/logga-in')), kind: 'cleaner_approved', cleanerId },
        now,
        quietHours(settings)
      );
    }
    return updated;
  });
}

export async function updateCleanerAreas(
  db: DB,
  cleanerId: number,
  input: { coversAllAreas: boolean; postalPrefixes: string[]; services: CleanerServices; notes: string | null }
) {
  await db
    .update(cleaners)
    .set({
      coversAllAreas: input.coversAllAreas,
      postalPrefixes: prefixesToSave(input),
      services: input.services,
      notes: input.notes?.trim() || null,
    })
    .where(eq(cleaners.id, cleanerId));
}

export interface AreaPreset {
  prefix: string;
  label: string;
}

/** Områdesval i onboarding och admin (postnummerprefix, ungefärlig indelning). */
const STOCKHOLM_AREAS: AreaPreset[] = [
  { prefix: '11', label: 'Stockholm innerstad' },
  { prefix: '12', label: 'Söderort' },
  { prefix: '13', label: 'Nacka, Värmdö, Tyresö' },
  { prefix: '14', label: 'Huddinge, Botkyrka, Haninge' },
  { prefix: '15', label: 'Södertälje, Nykvarn' },
  { prefix: '16', label: 'Västerort (Bromma, Kista, Spånga, Vällingby, Hässelby)' },
  { prefix: '17', label: 'Solna, Sundbyberg, Järfälla, Ekerö' },
  { prefix: '18', label: 'Lidingö, Danderyd, Täby, Vallentuna, Österåker' },
  { prefix: '19', label: 'Sollentuna, Upplands Väsby, Sigtuna, Upplands-Bro' },
];

const OREBRO_AREAS: AreaPreset[] = [
  { prefix: '70', label: 'Örebro (även Glanshammar och Almbro)' },
  { prefix: '691', label: 'Karlskoga' },
  { prefix: '692', label: 'Kumla' },
  { prefix: '693', label: 'Degerfors' },
  { prefix: '694', label: 'Hallsberg' },
  { prefix: '695', label: 'Laxå' },
  { prefix: '696', label: 'Askersund' },
  { prefix: '697', label: 'Pålsboda, Sköllersta' },
  { prefix: '711', label: 'Lindesberg' },
  { prefix: '712', label: 'Hällefors, Grythyttan' },
  { prefix: '713', label: 'Nora' },
  { prefix: '714', label: 'Kopparberg' },
  { prefix: '715', label: 'Odensbacken, Stora Mellösa' },
  { prefix: '716', label: 'Fjugesta, Mullhyttan' },
  { prefix: '718', label: 'Frövi, Ervalla' },
  { prefix: '719', label: 'Vintrosa, Garphyttan' },
];

const prefixesOf = (areas: AreaPreset[]) => areas.map((a) => a.prefix);

/**
 * Hela Stockholmsområdet sparas som `coversAllAreas`. Hela Örebroområdet sparas
 * som alla orternas prefix, så `allValue` är värdet på kryssrutan "area".
 */
export const AREA_REGIONS = [
  { name: 'Stockholm', allLabel: 'Hela Stockholmsområdet', allValue: null, areas: STOCKHOLM_AREAS },
  { name: 'Örebro', allLabel: 'Hela Örebroområdet', allValue: prefixesOf(OREBRO_AREAS).join(','), areas: OREBRO_AREAS },
] as const;

type Coverage = { coversAllAreas: boolean; postalPrefixes: string[] };

export const coversAllOrebro = (c: Pick<Coverage, 'postalPrefixes'>) => prefixesOf(OREBRO_AREAS).every((p) => c.postalPrefixes.includes(p));

/** Prefix att spara: Stockholms förval är överflödiga när hela Stockholmsområdet är valt. */
const prefixesToSave = (c: Coverage) =>
  c.coversAllAreas ? c.postalPrefixes.filter((p) => !prefixesOf(STOCKHOLM_AREAS).includes(p)) : c.postalPrefixes;

/** Prefix som putsaren har skrivit in själv, utöver förvalen. */
export const extraPrefixes = (c: Pick<Coverage, 'postalPrefixes'>) =>
  c.postalPrefixes.filter((p) => !AREA_REGIONS.some((r) => prefixesOf([...r.areas]).includes(p)));

/**
 * Täcker putsaren postnumret? "Hela Stockholmsområdet" betyder områdena i
 * STOCKHOLM_AREAS, inte hela landet: jobb i andra städer går bara till putsare
 * som har valt orten eller lagt in postnumret.
 */
export function coversPostalCode(c: Coverage, postalCode: string) {
  return postalCodeMatches(postalCode, c.coversAllAreas ? [...prefixesOf(STOCKHOLM_AREAS), ...c.postalPrefixes] : c.postalPrefixes);
}

/** Putsarens områden i text, i admin utan parenteserna i förvalen. */
export function areaText(c: Coverage, full = false) {
  const allOrebro = coversAllOrebro(c);
  const single = c.postalPrefixes
    .filter((p) => !(allOrebro && prefixesOf(OREBRO_AREAS).includes(p)))
    .map((p) => {
      const label = AREA_REGIONS.flatMap((r) => [...r.areas]).find((a) => a.prefix === p)?.label;
      if (!label) return full ? `Postnummer ${p}…` : `${p}…`;
      return full ? label : label.split(' (')[0];
    });
  return [...(c.coversAllAreas ? ['Hela Stockholmsområdet'] : []), ...(allOrebro ? ['Hela Örebroområdet'] : []), ...single].join(', ') || '–';
}
