/** Svenska format: mobilnummer, personnummer, organisationsnummer, postnummer. */

/** "070-123 45 67", "+46701234567", "0046 70…" → "+46701234567". null om ogiltigt. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) digits = `+${digits.slice(2)}`;
  if (digits.startsWith('+')) {
    const rest = digits.slice(1).replace(/\D/g, '');
    if (rest.startsWith('46')) {
      const national = rest.slice(2).replace(/^0/, '');
      return /^\d{7,10}$/.test(national) ? `+46${national}` : null;
    }
    return /^\d{8,15}$/.test(rest) ? `+${rest}` : null;
  }
  digits = digits.replace(/\D/g, '');
  if (digits.startsWith('0') && /^0\d{6,10}$/.test(digits)) return `+46${digits.slice(1)}`;
  return null;
}

/** "+46701234567" → "070-123 45 67" för visning. */
export function formatPhone(e164: string): string {
  if (!e164.startsWith('+46')) return e164;
  const n = `0${e164.slice(3)}`;
  if (n.length === 10) return `${n.slice(0, 3)}-${n.slice(3, 6)} ${n.slice(6, 8)} ${n.slice(8)}`;
  return n;
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export interface ParsedPersonnummer {
  /** "198501011234" */
  normalized: string;
  /** "19850101-XXXX" */
  masked: string;
  birthDate: Date;
}

/**
 * Tar emot ÅÅÅÅMMDD-XXXX, ÅÅMMDD-XXXX (med eller utan bindestreck/plus).
 * Kontrollerar datum och kontrollsiffra. Samordningsnummer (dag + 60) godtas.
 */
export function parsePersonnummer(input: string, now = new Date()): ParsedPersonnummer | null {
  const compact = input.trim().replace(/\s/g, '');
  const match = compact.match(/^(\d{2})?(\d{2})(\d{2})(\d{2})([-+]?)(\d{4})$/);
  if (!match) return null;
  const [, centuryRaw, yy, mm, dd, sep, last4] = match;
  let century = centuryRaw;
  if (!century) {
    // Välj det senaste sekel där hela födelsedatumet (inte bara året) har
    // passerat. "+" betyder att personen fyllt 100 år.
    const yyNum = Number(yy);
    const dayOfMonth = Number(dd) > 60 ? Number(dd) - 60 : Number(dd);
    let full = Math.floor(now.getFullYear() / 100) * 100 + yyNum;
    if (new Date(Date.UTC(full, Number(mm) - 1, dayOfMonth)) > now) full -= 100;
    if (sep === '+') full -= 100;
    century = String(Math.floor(full / 100));
  }
  const ten = `${yy}${mm}${dd}${last4}`;
  if (!luhnValid(ten)) return null;
  const year = Number(`${century}${yy}`);
  const month = Number(mm);
  let day = Number(dd);
  if (day > 60) day -= 60;
  const birthDate = new Date(Date.UTC(year, month - 1, day));
  if (
    birthDate.getUTCFullYear() !== year ||
    birthDate.getUTCMonth() !== month - 1 ||
    birthDate.getUTCDate() !== day ||
    birthDate > now
  ) {
    return null;
  }
  const normalized = `${century}${ten}`;
  return { normalized, masked: `${normalized.slice(0, 8)}-XXXX`, birthDate };
}

/** RUT kräver att köparen fyller minst 18 under året. */
export function isAdultForRut(p: ParsedPersonnummer, now = new Date()) {
  return now.getFullYear() - p.birthDate.getUTCFullYear() >= 18;
}

/** Organisationsnummer (eller personnummer för enskild firma): 10 siffror med kontrollsiffra. */
export function normalizeOrgNr(input: string): string | null {
  let digits = input.replace(/\D/g, '');
  if (digits.length === 12) digits = digits.slice(2);
  if (digits.length !== 10 || !luhnValid(digits)) return null;
  return `${digits.slice(0, 6)}-${digits.slice(6)}`;
}

/** "17731" / "177 31" → "177 31". */
export function normalizePostalCode(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  return digits.length === 5 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : null;
}

/** "16, 175 ,19" → ["16", "175", "19"]. Prefix är 1–5 siffror. */
export function parsePostalPrefixes(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(/[,;\s]+/)
        .map((p) => p.replace(/\D/g, ''))
        .filter((p) => p.length >= 1 && p.length <= 5)
    )
  ).sort();
}

export function postalCodeMatches(postalCode: string, prefixes: string[]) {
  const digits = postalCode.replace(/\D/g, '');
  return prefixes.some((p) => digits.startsWith(p));
}
