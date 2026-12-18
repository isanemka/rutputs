import { z } from 'zod';

/**
 * Where a request came from, as rutputs.nu saw it in the browser: the page the
 * visitor entered on, the site that sent them, campaign tags and ad click ids.
 * Kept in memory on the site (no cookie, no storage) and sent with the form.
 */
// PostgreSQL refuses NUL and lone UTF-16 surrogates in jsonb, so such values
// are rejected here rather than failing the insert.
const STORABLE = /^(?:[^\u0000\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])*$/;
const short = (max: number) => z.string().trim().max(max).regex(STORABLE).optional().nullable();

export const attributionSchema = z.object({
  /** Path the visitor entered the site on, e.g. "/omrade/bromma". */
  landingPage: short(300),
  /** Last page viewed before the quote form, e.g. "/omrade/bromma". */
  previousPage: short(300),
  /** Host of the referring site, e.g. "www.google.com". Null for direct visits. */
  referrer: short(200),
  utmSource: short(100),
  utmMedium: short(100),
  utmCampaign: short(200),
  utmTerm: short(200),
  utmContent: short(200),
  /** Which ad click id was in the URL: gclid, gbraid, wbraid, fbclid or msclkid. */
  clickIdType: z.enum(['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid']).optional().nullable(),
  /** The click id itself, so a booked job can be reported back to Google Ads. */
  clickId: short(500),
  /** Pages viewed in this visit before the form was sent. */
  pagesViewed: z.number().int().min(0).max(10000).optional().nullable(),
});

export type Attribution = z.infer<typeof attributionSchema>;

const SEARCH_ENGINES: [RegExp, string][] = [
  // Only the search hosts: mail.google.com or docs.google.com are referrals.
  [/^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/, 'Google'],
  [/^(www\.|cn\.)?bing\.com$/, 'Bing'],
  [/^(www\.|html\.)?duckduckgo\.com$/, 'DuckDuckGo'],
  [/(^|\.)search\.yahoo\.com$/, 'Yahoo'],
  [/^(www\.)?ecosia\.org$/, 'Ecosia'],
];

// utm_source values for the same engines and networks, so tagged links count
// in the same channel as untagged visits from them.
const SEARCH_SOURCES = new Map<string, string>(Object.entries({
  google: 'Google',
  bing: 'Bing',
  duckduckgo: 'DuckDuckGo',
  yahoo: 'Yahoo',
  ecosia: 'Ecosia',
}));
const SOCIAL_SOURCES = new Map<string, string>(Object.entries({
  facebook: 'Facebook',
  fb: 'Facebook',
  instagram: 'Instagram',
  ig: 'Instagram',
  linkedin: 'LinkedIn',
}));
const ORGANIC_MEDIUMS = new Set(['organic', 'seo']);
const SOCIAL_MEDIUMS = new Set(['social', 'social-media', 'social_media', 'socialmedia', 'sm']);
const META_SOURCE = /facebook|instagram|^(meta|fb|ig)$/;

/** "google", "google.com" and "www.google.se" all give "google". */
const sourceKey = (source: string) => source.replace(/^www\./, '').replace(/\.[a-z.]+$/, '');

const SOCIAL: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
];

// AI assistants send visitors with a referrer like any other site.
const AI: [RegExp, string][] = [
  [/(^|\.)(chatgpt\.com|openai\.com)$/, 'ChatGPT'],
  [/(^|\.)(claude\.ai)$/, 'Claude'],
  [/(^|\.)perplexity\.ai$/, 'Perplexity'],
  [/(^|\.)gemini\.google\.com$/, 'Gemini'],
  [/(^|\.)copilot\.microsoft\.com$/, 'Copilot'],
];

const nameFor = (host: string, list: [RegExp, string][]) => list.find(([re]) => re.test(host))?.[1];

const PAID_MEDIUMS = new Set(['cpc', 'ppc', 'paid', 'paidsearch', 'paid_search', 'paid-social', 'paid_social', 'paidsocial', 'cpm', 'display']);

/** The channel a request came through, as a short Swedish label for admin. */
export function channelOf(a: Attribution | null | undefined): string {
  if (!a) return 'Okänd';
  const source = a.utmSource?.toLowerCase() ?? '';
  const medium = a.utmMedium?.toLowerCase() ?? '';
  const host = a.referrer?.toLowerCase() ?? '';

  if (a.clickIdType === 'gclid' || a.clickIdType === 'gbraid' || a.clickIdType === 'wbraid') return 'Google Ads';
  if (a.clickIdType === 'msclkid') return 'Microsoft Ads';
  if (PAID_MEDIUMS.has(medium)) {
    if (/google/.test(source)) return 'Google Ads';
    if (META_SOURCE.test(sourceKey(source)) || a.clickIdType === 'fbclid') return 'Meta-annonser';
    return `Annons: ${a.utmSource || 'okänd källa'}`;
  }
  if (a.clickIdType === 'fbclid') return 'Facebook/Instagram';
  // gemini.google.com must win over the generic Google search match.
  const ai = host && nameFor(host, AI);
  if (ai) return `AI: ${ai}`;
  if (source === 'chatgpt.com' || source === 'openai') return 'AI: ChatGPT';
  if (a.utmSource) {
    const key = sourceKey(source);
    // Maps, not object lookups: a source like "__proto__" must not match.
    const engine = ORGANIC_MEDIUMS.has(medium) ? SEARCH_SOURCES.get(key) : undefined;
    if (engine) return `${engine} (sök)`;
    const network = SOCIAL_MEDIUMS.has(medium) ? SOCIAL_SOURCES.get(key) : undefined;
    if (network) return network;
    return medium ? `${a.utmSource} / ${a.utmMedium}` : a.utmSource;
  }
  if (host) {
    const engine = nameFor(host, SEARCH_ENGINES);
    if (engine) return `${engine} (sök)`;
    const social = nameFor(host, SOCIAL);
    if (social) return social;
    return host.replace(/^www\./, '');
  }
  return 'Direkt';
}

/** One line for admin: channel, the page the visitor entered on and the page before the form. */
export function describeAttribution(a: Attribution | null | undefined): string | null {
  if (!a) return null;
  const parts = [channelOf(a)];
  if (a.landingPage) parts.push(`landade på ${a.landingPage}`);
  if (a.previousPage && a.previousPage !== a.landingPage) parts.push(`formuläret via ${a.previousPage}`);
  if (a.utmCampaign) parts.push(`kampanj ${a.utmCampaign}`);
  return parts.join(' · ');
}

export type SourceRow = {
  source: string;
  createdAt: Date;
  status: string;
  attribution: Attribution | null;
  totalExVatOre: number | null;
  markupOre: number | null;
};

export type SourceGroup = {
  key: string;
  requests: number;
  booked: number;
  revenueOre: number;
  markupOre: number;
};

/** Statuses that mean the customer booked (and the job went ahead or is done). */
export const BOOKED_STATUSES = ['booked', 'done', 'invoiced', 'closed'];

export const BEFORE_TRACKING = 'Okänd (före spårningen)';
export const NO_SOURCE = 'Okänd (ingen källa sparad)';

/**
 * Requests, bookings, revenue and margin per key, most requests first.
 * Jobs added by hand in admin are grouped as "Inlagt manuellt". A request
 * without a source is "före spårningen" only if it came in before the first
 * request that had one (trackingStart); later ones, e.g. where the site
 * dropped a malformed source, are "ingen källa sparad".
 */
export function groupSources(
  rows: SourceRow[],
  keyOf: (a: Attribution) => string | null | undefined,
  trackingStart: Date | null
): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const row of rows) {
    const key =
      row.source === 'manuell'
        ? 'Inlagt manuellt'
        : row.attribution
          ? keyOf(row.attribution) || 'Okänd'
          : trackingStart && row.createdAt >= trackingStart
            ? NO_SOURCE
            : BEFORE_TRACKING;
    const g = groups.get(key) ?? { key, requests: 0, booked: 0, revenueOre: 0, markupOre: 0 };
    g.requests += 1;
    if (BOOKED_STATUSES.includes(row.status)) {
      g.booked += 1;
      g.revenueOre += row.totalExVatOre ?? 0;
      g.markupOre += row.markupOre ?? 0;
    }
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.requests - a.requests || b.booked - a.booked || a.key.localeCompare(b.key, 'sv'));
}
