import type { CleaningSides, PropertyType } from '@/db/schema';
import { formatKr, RUT_SHARE, VAT_RATE } from './money';

/** Prisintervall efter RUT, i öre. */
export interface PriceRange {
  minOre: number;
  maxOre: number;
}

/**
 * Prisintervallen på rutputs.nu/pris (kundens pris efter RUT). Formuläret
 * frågar inte efter antal rum, så lägenheter jämförs mot hela spannet
 * 1–4 rok (499–1 199 kr).
 */
export interface SiteRanges {
  apartment: PriceRange;
  house: PriceRange;
}

export const defaultSiteRanges: SiteRanges = {
  apartment: { minOre: 49900, maxOre: 119900 },
  house: { minOre: 79900, maxOre: 219900 },
};

export interface PricingSettings {
  /** Hemsidans prisintervall – huvudkontrollen av om kundpriset är rimligt. */
  siteRanges: SiteRanges;
  /** Riktpris ex moms per fönster och sida, i öre (100 kr / 4 sidor = 2 500). */
  perSideOre: number;
  /** Faktor för spröjsade fönster, t.ex. 1.5 = +50 %. */
  sprojsFactor: number;
  /** Pålägg = grund + procent av budet, begränsat till [min, max]. Allt ex moms. */
  markupBaseOre: number;
  markupPercent: number;
  markupMinOre: number;
  markupMaxOre: number;
  /** Kundens pris efter RUT avrundas uppåt till närmaste steg (öre). 0 = ingen avrundning. */
  roundCustomerPriceToOre: number;
}

export const defaultPricing: PricingSettings = {
  siteRanges: defaultSiteRanges,
  perSideOre: 2500,
  sprojsFactor: 1.5,
  markupBaseOre: 15000,
  markupPercent: 10,
  markupMinOre: 20000,
  markupMaxOre: 50000,
  roundCustomerPriceToOre: 1000,
};

export const SIDES_COUNT: Record<CleaningSides, number> = { outside: 1, both: 2, all: 4 };

export const SIDES_LABEL: Record<CleaningSides, string> = {
  outside: 'Utsida',
  both: 'Utsida + insida',
  all: 'Utsida + insida + mellan',
};

export function sidesLabel(sides: CleaningSides) {
  return `${SIDES_LABEL[sides]} (${SIDES_COUNT[sides]} ${SIDES_COUNT[sides] === 1 ? 'sida' : 'sidor'})`;
}

/** Vad ett rimligt bud från putsaren ligger på, ex moms. */
export function riktprisOre(
  job: { windowCount: number; cleaningSides: CleaningSides; hasSprojs: boolean },
  p: PricingSettings
): number {
  const base = job.windowCount * SIDES_COUNT[job.cleaningSides] * p.perSideOre;
  return Math.round(job.hasSprojs ? base * p.sprojsFactor : base);
}

/** Föreslaget pålägg (ex moms) för ett bud, innan avrundning av kundpriset. */
export function suggestedMarkupOre(bidExVatOre: number, p: PricingSettings): number {
  const raw = p.markupBaseOre + (bidExVatOre * p.markupPercent) / 100;
  return Math.round(Math.min(p.markupMaxOre, Math.max(p.markupMinOre, raw)));
}

export interface CustomerPrice {
  bidExVatOre: number;
  /** Ditt pålägg ex moms, efter avrundning av kundpriset. */
  markupOre: number;
  totalExVatOre: number;
  vatOre: number;
  totalInclVatOre: number;
  rutDeductionOre: number;
  customerPaysOre: number;
  /** Putsarens faktura till dig inkl. moms. */
  cleanerInvoiceInclVatOre: number;
  /** Kundpriset höjdes till hemsidans lägsta pris. */
  raisedToMinimum: boolean;
}

/**
 * Räknar fram kundpriset från putsarens bud och ett pålägg.
 * Hela beloppet är arbetskostnad, så RUT-avdraget är halva priset inkl. moms.
 * Kundens del avrundas uppåt (t.ex. till hela tiotal kronor) och skillnaden
 * hamnar i påslaget, så att alla belopp går jämnt ut.
 *
 * Med `minCustomerPaysOre` (hemsidans lägsta pris efter RUT) blir kundpriset
 * aldrig lägre än så: pålägget höjs, även över det vanliga taket, eftersom
 * kunden ändå betalar det som står på hemsidan.
 */
export function customerPrice(
  bidExVatOre: number,
  requestedMarkupOre: number,
  p: Pick<PricingSettings, 'roundCustomerPriceToOre'>,
  useRut = true,
  minCustomerPaysOre = 0
): CustomerPrice {
  const share = useRut ? RUT_SHARE : 1;
  const rawInclVat = (bidExVatOre + requestedMarkupOre) * (1 + VAT_RATE);
  const rawCustomerPays = rawInclVat * share;
  const step = p.roundCustomerPriceToOre;
  // Avrunda först till hela ören så att flyttalsbrus (t.ex. 87500.00000001)
  // inte knuffar upp beloppet ett helt avrundningssteg.
  const roundedOre = Math.round(rawCustomerPays);
  let customerPaysOre = step > 0 ? Math.ceil(roundedOre / step) * step : roundedOre;
  let raisedToMinimum = false;
  // Upp till lägsta priset landar vi exakt på det (799, inte 800 efter avrundning).
  if (useRut && minCustomerPaysOre > 0 && roundedOre <= minCustomerPaysOre) {
    raisedToMinimum = roundedOre < minCustomerPaysOre;
    customerPaysOre = minCustomerPaysOre;
  }
  const totalInclVatOre = Math.round(customerPaysOre / share);
  const totalExVatOre = Math.round(totalInclVatOre / (1 + VAT_RATE));
  const vatOre = totalInclVatOre - totalExVatOre;

  return {
    bidExVatOre,
    markupOre: totalExVatOre - bidExVatOre,
    totalExVatOre,
    vatOre,
    totalInclVatOre,
    rutDeductionOre: totalInclVatOre - customerPaysOre,
    customerPaysOre,
    cleanerInvoiceInclVatOre: Math.round(bidExVatOre * (1 + VAT_RATE)),
    raisedToMinimum,
  };
}

/**
 * Priser utifrån det kunden redan har kommit överens om att betala (efter RUT,
 * eller inkl. moms utan RUT), t.ex. för ett jobb som bokades utanför portalen.
 * Pålägget blir det som blir över när putsaren har fått sitt. Null om kundpriset
 * inte täcker putsarens pris.
 */
export function priceFromCustomerPays(bidExVatOre: number, customerPaysOre: number, useRut = true): CustomerPrice | null {
  const totalInclVatOre = Math.round(customerPaysOre / (useRut ? RUT_SHARE : 1));
  const totalExVatOre = Math.round(totalInclVatOre / (1 + VAT_RATE));
  const markupOre = totalExVatOre - bidExVatOre;
  if (markupOre < 0) return null;
  return {
    bidExVatOre,
    markupOre,
    totalExVatOre,
    vatOre: totalInclVatOre - totalExVatOre,
    totalInclVatOre,
    rutDeductionOre: totalInclVatOre - customerPaysOre,
    customerPaysOre,
    cleanerInvoiceInclVatOre: Math.round(bidExVatOre * (1 + VAT_RATE)),
    raisedToMinimum: false,
  };
}

/** Hemsidans lägsta pris efter RUT för bostadstypen. */
export const siteMinOre = (propertyType: PropertyType, p: Pick<PricingSettings, 'siteRanges'>) => p.siteRanges[propertyType].minOre;

export type RangeStatus = 'below' | 'within' | 'above';

export interface RangeCheck {
  status: RangeStatus;
  range: PriceRange;
  /** Hur långt utanför intervallet kundpriset hamnar (0 inom). */
  diffOre: number;
}

/** Jämför kundens pris efter RUT med hemsidans intervall för bostadstypen. */
export function rangeCheck(customerPaysOre: number, propertyType: PropertyType, p: Pick<PricingSettings, 'siteRanges'>): RangeCheck {
  const range = p.siteRanges[propertyType];
  if (customerPaysOre > range.maxOre) return { status: 'above', range, diffOre: customerPaysOre - range.maxOre };
  if (customerPaysOre < range.minOre) return { status: 'below', range, diffOre: range.minOre - customerPaysOre };
  return { status: 'within', range, diffOre: 0 };
}

export function rangeText(check: RangeCheck, short = false) {
  const span = `${formatKr(check.range.minOre)}–${formatKr(check.range.maxOre)}`;
  if (check.status === 'above') return short ? `${formatKr(check.diffOre)} över hemsidans maxpris` : `${formatKr(check.diffOre)} över hemsidans maxpris (${formatKr(check.range.maxOre)})`;
  if (check.status === 'below') return short ? 'under hemsidans lägsta pris' : `Under hemsidans lägsta pris (${formatKr(check.range.minOre)})`;
  return short ? 'inom hemsidans pris' : `Inom hemsidans pris (${span})`;
}

export type BidLevel = 'good' | 'high' | 'very_high' | 'low';

/** Hur budet ligger mot riktpriset, för färgmarkering i admin. */
export function bidLevel(bidOre: number, riktOre: number): { level: BidLevel; deviationPercent: number } {
  if (riktOre <= 0) return { level: 'good', deviationPercent: 0 };
  const deviationPercent = Math.round(((bidOre - riktOre) / riktOre) * 100);
  if (deviationPercent > 30) return { level: 'very_high', deviationPercent };
  if (deviationPercent > 10) return { level: 'high', deviationPercent };
  if (deviationPercent < -40) return { level: 'low', deviationPercent };
  return { level: 'good', deviationPercent };
}

export function perWindowOre(bidOre: number, windowCount: number) {
  return windowCount > 0 ? Math.round(bidOre / windowCount) : 0;
}
