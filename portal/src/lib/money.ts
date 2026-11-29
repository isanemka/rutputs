/** Alla belopp lagras i öre (heltal) för att slippa avrundningsfel. */

export const VAT_RATE = 0.25;
export const RUT_SHARE = 0.5;

export const kronorToOre = (kronor: number) => Math.round(kronor * 100);

/** 123450 → "1 234,50 kr", 120000 → "1 200 kr". */
export function formatKr(ore: number | null | undefined, opts: { decimals?: boolean } = {}): string {
  if (ore === null || ore === undefined) return '–';
  const negative = ore < 0;
  const abs = Math.abs(ore);
  const kronor = Math.floor(abs / 100);
  const rest = abs % 100;
  const grouped = String(kronor).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const showDecimals = opts.decimals ?? rest !== 0;
  const decimals = showDecimals ? `,${String(rest).padStart(2, '0')}` : '';
  return `${negative ? '−' : ''}${grouped}${decimals} kr`;
}

/** Tolkar "1 200", "1200,50" eller "1200.5" som kronor och returnerar öre. */
export function parseKronor(input: string): number | null {
  const cleaned = input.replace(/\s| |kr/gi, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return kronorToOre(Number(cleaned));
}
