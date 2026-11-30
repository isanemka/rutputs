import { TZDate } from '@date-fns/tz';

/** All tidslogik (påminnelser, tysta timmar, visning) sker i svensk tid. */
export const TZ = 'Europe/Stockholm';

const weekdayShort = ['sön', 'mån', 'tis', 'ons', 'tor', 'fre', 'lör'];
const monthShort = ['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

export function inStockholm(date: Date) {
  return new TZDate(date.getTime(), TZ);
}

/** Svensk lokaltid → absolut tidpunkt. "2026-12-03", "09:00" → Date. */
export function stockholmDateTime(dateStr: string, timeStr: string): Date | null {
  const d = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const t = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (!d || !t) return null;
  const [y, m, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [h, min] = [Number(t[1]), Number(t[2])];
  if (h > 23 || min > 59) return null;
  const result = new TZDate(y, m - 1, day, h, min, 0, TZ);
  if (result.getMonth() !== m - 1 || result.getDate() !== day) return null;
  return new Date(result.getTime());
}

/** "tis 3 dec kl 09:00" */
export function formatSlot(date: Date) {
  const s = inStockholm(date);
  const hh = String(s.getHours()).padStart(2, '0');
  const mm = String(s.getMinutes()).padStart(2, '0');
  return `${weekdayShort[s.getDay()]} ${s.getDate()} ${monthShort[s.getMonth()]} kl ${hh}:${mm}`;
}

/** "3 dec 2026" */
export function formatDate(date: Date) {
  const s = inStockholm(date);
  return `${s.getDate()} ${monthShort[s.getMonth()]} ${s.getFullYear()}`;
}

/** "3 dec 14:05" */
export function formatDateTime(date: Date) {
  const s = inStockholm(date);
  const hh = String(s.getHours()).padStart(2, '0');
  const mm = String(s.getMinutes()).padStart(2, '0');
  return `${s.getDate()} ${monthShort[s.getMonth()]} ${hh}:${mm}`;
}

/** "2026-12-03" i svensk tid, t.ex. för datumfält. */
export function stockholmDateKey(date: Date) {
  const s = inStockholm(date);
  return `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
}

/** "09:00" i svensk tid. */
export function stockholmTimeKey(date: Date) {
  const s = inStockholm(date);
  return `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`;
}

export interface QuietHours {
  /** Timme då tysta timmar börjar, t.ex. 21. */
  start: number;
  /** Timme då utskick får börja igen, t.ex. 7. */
  end: number;
}

/** Om `at` ligger inom tysta timmar returneras nästa tillåtna tidpunkt, annars `at`. */
export function nextAllowedSendTime(at: Date, quiet: QuietHours): Date {
  const s = inStockholm(at);
  const hour = s.getHours();
  const inQuiet = quiet.start > quiet.end ? hour >= quiet.start || hour < quiet.end : hour >= quiet.start && hour < quiet.end;
  if (!inQuiet) return at;
  // På kvällen: nästa morgon. Efter midnatt: samma morgon.
  const dayOffset = hour >= quiet.end ? 1 : 0;
  const next = new TZDate(s.getFullYear(), s.getMonth(), s.getDate() + dayOffset, quiet.end, 0, 0, TZ);
  return new Date(next.getTime());
}

/** Kl. `hour` svensk tid dagen före `date`. */
export function dayBeforeAt(date: Date, hour: number): Date {
  const s = inStockholm(date);
  const prev = new TZDate(s.getFullYear(), s.getMonth(), s.getDate() - 1, hour, 0, 0, TZ);
  return new Date(prev.getTime());
}

export const hours = (n: number) => n * 60 * 60 * 1000;
export const minutes = (n: number) => n * 60 * 1000;
