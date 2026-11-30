import { and, desc, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { DB, Executor } from '@/db';
import { cleaners, loginCodes, sessions, users, type User } from '@/db/schema';
import { LOGIN_CODE_TTL_MINUTES } from './constants';
import { randomCode, randomToken, sha256 } from './crypto';
import { env } from './env';
import { FlowError, quietHours } from './notify';
import { processOutbox, queueMessage } from './messaging/outbox';
import { getSettings } from './settings';
import { tpl } from './templates';
import { hours, minutes } from './time';
import { normalizePhone } from './validation';

/**
 * Inloggning utan lösenord: mobilnummer → engångskod via SMS → session-cookie.
 * Admin skapas automatiskt första gången för nummer i ADMIN_PHONES.
 *
 * Inloggningen förnyas när den används, så en kod behövs bara på en ny enhet,
 * efter utloggning eller efter SESSION_IDLE_DAYS utan besök. Efter
 * SESSION_MAX_DAYS loggas man ut oavsett.
 */

export const SESSION_COOKIE = 'rp_session';
export const SESSION_IDLE_DAYS = 90;
export const SESSION_MAX_DAYS = 365;
const MAX_CODES_PER_HOUR = 5;
const MAX_ATTEMPTS = 5;

/** Sessionens yttersta gräns: SESSION_MAX_DAYS efter inloggningen. */
const sessionCap = (createdAt: Date) => createdAt.getTime() + hours(24 * SESSION_MAX_DAYS);

/** När sessionen går ut om den används nu: om SESSION_IDLE_DAYS, men aldrig senare än den yttersta gränsen. */
const sessionExpiry = (createdAt: Date, now: Date) => new Date(Math.min(now.getTime() + hours(24 * SESSION_IDLE_DAYS), sessionCap(createdAt)));

const codeHash = (phone: string, code: string) => sha256(`${env.appSecret}:login:${phone}:${code}`);

const allowedAdminPhones = () => env.adminPhones.map(normalizePhone).filter((p): p is string => !!p);

/**
 * Om användaren får logga in just nu. Admin styrs av ADMIN_PHONES: tas ett
 * nummer bort där spärras både inloggning och befintliga sessioner. Avvisade
 * putsare spärras likadant.
 */
async function isAllowed(db: Executor, user: User) {
  if (user.role === 'admin') return allowedAdminPhones().includes(user.phone);
  const [c] = await db.select().from(cleaners).where(eq(cleaners.userId, user.id));
  return !!c && c.status !== 'rejected';
}

async function findOrBootstrapUser(db: Executor, phone: string): Promise<User | null> {
  const [user] = await db.select().from(users).where(eq(users.phone, phone));
  if (user) return (await isAllowed(db, user)) ? user : null;
  if (allowedAdminPhones().includes(phone)) {
    const [created] = await db.insert(users).values({ role: 'admin', phone, name: 'Admin' }).returning();
    return created;
  }
  return null;
}

/** Skickar en kod om numret har ett konto. Svarar likadant oavsett, så att man inte kan pröva vilka nummer som finns. */
export async function requestLoginCode(db: DB, phoneInput: string, now = new Date()) {
  const phone = normalizePhone(phoneInput);
  if (!phone) throw new FlowError('Ange ett giltigt mobilnummer');
  const settings = await getSettings(db);

  // Ett transaktionslås per nummer (pg_advisory_xact_lock) gör att samtidiga
  // anrop räknar och skapar koder i tur och ordning, så att gränsen på fem
  // koder i timmen inte går att kringgå. Låset släpps när transaktionen slutar.
  const issued = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`login:${phone}`}))`);
    const [{ count }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(loginCodes)
      .where(and(eq(loginCodes.phone, phone), gt(loginCodes.createdAt, new Date(now.getTime() - hours(1)))));
    if (count >= MAX_CODES_PER_HOUR) throw new FlowError('För många försök. Vänta en stund och försök igen.');

    const user = await findOrBootstrapUser(tx, phone);
    if (!user) return null;
    // Kopplas till putsaren, så att koden stoppas om putsaren avvisas innan den hunnit skickas.
    const [cleaner] = user.role === 'cleaner' ? await tx.select({ id: cleaners.id }).from(cleaners).where(eq(cleaners.userId, user.id)) : [];

    const code = randomCode();
    await tx.insert(loginCodes).values({
      phone,
      codeHash: codeHash(phone, code),
      expiresAt: new Date(now.getTime() + minutes(LOGIN_CODE_TTL_MINUTES)),
      createdAt: now,
    });
    return queueMessage(
      tx,
      { channel: 'sms', recipient: phone, body: tpl.loginCode(code), kind: 'login_code', urgent: true, cleanerId: cleaner?.id ?? null },
      now,
      quietHours(settings)
    );
  });

  if (!issued) return { phone, sent: false };
  await processOutbox(db, now, { ids: [issued.id] });
  return { phone, sent: true };
}

export async function verifyLoginCode(db: DB, phoneInput: string, codeInput: string, now = new Date()) {
  const phone = normalizePhone(phoneInput);
  const code = codeInput.replace(/\D/g, '');
  if (!phone || code.length !== 6) throw new FlowError('Fel kod');

  const [row] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.phone, phone), isNull(loginCodes.consumedAt), gt(loginCodes.expiresAt, now)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1);
  if (!row) throw new FlowError('Koden har gått ut. Begär en ny kod.');

  // Reservera ett försök i samma uppdatering som kontrollerar gränsen, så att
  // samtidiga gissningar inte kan läsa samma räknare och komma förbi den.
  const [reserved] = await db
    .update(loginCodes)
    .set({ attempts: sql`${loginCodes.attempts} + 1` })
    .where(
      and(
        eq(loginCodes.id, row.id),
        lt(loginCodes.attempts, MAX_ATTEMPTS),
        isNull(loginCodes.consumedAt),
        gt(loginCodes.expiresAt, now)
      )
    )
    .returning();
  if (!reserved) throw new FlowError('Koden har gått ut. Begär en ny kod.');
  if (reserved.codeHash !== codeHash(phone, code)) throw new FlowError('Fel kod');
  const [consumed] = await db
    .update(loginCodes)
    .set({ consumedAt: now })
    .where(and(eq(loginCodes.id, row.id), isNull(loginCodes.consumedAt)))
    .returning();
  if (!consumed) throw new FlowError('Koden har redan använts');

  const user = await findOrBootstrapUser(db, phone);
  if (!user) throw new FlowError('Kontot är inte aktivt');

  const token = randomToken();
  await db.insert(sessions).values({
    userId: user.id,
    tokenHash: sha256(token),
    expiresAt: sessionExpiry(now, now),
    createdAt: now,
  });
  await db.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id));
  return { token, user };
}

export async function userForSessionToken(db: DB, token: string | undefined, now = new Date()) {
  if (!token) return null;
  const [row] = await db
    .select({ user: users, session: sessions })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, sha256(token)), gt(sessions.expiresAt, now)));
  if (!row || !(await isAllowed(db, row.user))) return null;

  // Förnya högst en gång per dygn, så att inte varje sidvisning blir en skrivning. Den
  // sista förlängningen upp till den yttersta gränsen görs alltid, även om den är kortare.
  const renewed = sessionExpiry(row.session.createdAt, now);
  const gain = renewed.getTime() - row.session.expiresAt.getTime();
  if (gain > hours(24) || (gain > 0 && renewed.getTime() === sessionCap(row.session.createdAt))) {
    await db.update(sessions).set({ expiresAt: renewed }).where(eq(sessions.id, row.session.id));
  }
  return row.user;
}

export async function deleteSession(db: DB, token: string | undefined) {
  if (token) await db.delete(sessions).where(eq(sessions.tokenHash, sha256(token)));
}
