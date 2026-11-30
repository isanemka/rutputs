import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from './env';

export type TokenKind = 'inv' | 'offer' | 'invite' | 'sv';

export const randomSalt = () => randomBytes(9).toString('base64url');
export const randomToken = () => randomBytes(32).toString('base64url');
export const randomCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

function hmac(value: string) {
  return createHmac('sha256', env.appSecret).update(value).digest('base64url').slice(0, 22);
}

function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Länk-token: "<id i bas 36>.<signatur>". Signaturen bygger på radens salt, så
 * en länk slutar gälla när saltet byts (t.ex. när en ny offert skickas).
 * Token kan återskapas när som helst, så påminnelser kan innehålla samma länk.
 */
export function signToken(kind: TokenKind, id: number, salt: string) {
  return `${id.toString(36)}.${hmac(`${kind}:${id}:${salt}`)}`;
}

export function parseToken(token: string): { id: number; sig: string } | null {
  const match = /^([0-9a-z]{1,10})\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (!match) return null;
  const id = parseInt(match[1], 36);
  return Number.isSafeInteger(id) && id > 0 ? { id, sig: match[2] } : null;
}

export function verifyToken(kind: TokenKind, id: number, salt: string | null | undefined, sig: string) {
  if (!salt) return false;
  return safeEqual(hmac(`${kind}:${id}:${salt}`), sig);
}

/** Signerad, tidsbegränsad bild-URL för Street View-proxyn. */
export function signImageParams(propertyId: number, expiresAt: number) {
  return hmac(`sv:${propertyId}:${expiresAt}`);
}

export function verifyImageParams(propertyId: number, expiresAt: number, sig: string) {
  return expiresAt > Date.now() && safeEqual(signImageParams(propertyId, expiresAt), sig);
}

export function verifySharedSecret(provided: string | null | undefined, expected: string) {
  if (!provided || !expected) return false;
  return safeEqual(sha256(provided), sha256(expected));
}

function piiKey() {
  return createHash('sha256').update(`pii:${env.piiKey}`).digest();
}

/** Krypterar personnummer m.m. med AES-256-GCM. */
export function encryptPii(plain: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', piiKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${Buffer.concat([iv, tag, encrypted]).toString('base64url')}`;
}

export function decryptPii(value: string) {
  if (!value.startsWith('v1:')) throw new Error('Okänt krypteringsformat');
  const raw = Buffer.from(value.slice(3), 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', piiKey(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}
