import rawSiteSeoContent from './seo-content.js';

export interface SeoFaq {
  question: string;
  answer: string;
  linkLabel?: string;
  linkTo?: string;
  links?: Array<{
    label: string;
    to: string;
  }>;
}

export interface SeoPage {
  /** ISO date of the last meaningful content change; becomes <lastmod> in sitemap.xml. */
  updatedAt: string;
  title: string;
  description: string;
  bodyTitle: string;
  bodyIntro: string;
  faq?: SeoFaq[];
  benefits?: string[];
  steps?: string[];
  sections?: Array<{ heading: string; paragraphs: string[] }>;
}

export interface AreaDistrict {
  name: string;
  text: string;
  /** Slug of the district's own area page; the card then links to it. */
  slug?: string;
}

/** A real photo from a job in the area, supplied by Rutputs. */
export interface AreaPhoto {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: string;
}

/** A real, quoted customer review from the area, supplied by Rutputs. */
export interface AreaReview {
  author: string;
  text: string;
  /** Where it was published, e.g. "Google". */
  source: string;
}

export interface AreaSeo {
  slug: string;
  name: string;
  /** Preposition used with the name: "i" (default) or "på" (på Östermalm). */
  prep?: 'i' | 'på';
  /** County for areas outside Stockholms län, e.g. "Örebro län". */
  county?: string;
  /** ISO date of the last meaningful content change; becomes <lastmod> in sitemap.xml. */
  updatedAt: string;
  /** Slug of the area page this one belongs to, e.g. Viksjö → Järfälla. */
  parent?: string;
  /** Replaces the <title> template in site-pages.js (areaTitle); keep it ≤ 60 characters. */
  titleOverride?: string;
  description: string;
  /** Hero lead. */
  content: string;
  /** Extra section on hub pages such as Järfälla. */
  local?: { heading: string; paragraphs: string[] };
  housing: string[];
  districts: AreaDistrict[];
  tips: string[];
  /** How the cleaner gets to the windows: door codes, keys, height. */
  access?: { heading: string; paragraphs: string[] };
  /** Homes in the area matched to a row in prices.js; the amounts come from that row. */
  priceExamples?: Array<{ home: string; row: 'apartmentSmall' | 'apartmentLarge' | 'house'; note: string }>;
  /**
   * Local photos and reviews. The section is hidden until one of them has
   * content. Only add material Rutputs has supplied and the customer approved.
   */
  photos?: AreaPhoto[];
  reviews?: AreaReview[];
  /** Row ids from prices.js, most relevant first. */
  priceRows: Array<'apartmentSmall' | 'apartmentLarge' | 'house'>;
  priceNote: string;
  services: string[];
  /** Adds a link to /foretag. */
  company?: boolean;
  guides: string[];
  faq: SeoFaq[];
  nearbyAreas: Array<{ name: string; slug: string }>;
}

export interface ServiceSeo {
  slug: string;
  /** ISO date of the last meaningful content change; becomes <lastmod> in sitemap.xml. */
  updatedAt: string;
  name: string;
  title: string;
  description: string;
  bodyTitle: string;
  bodyIntro: string;
  benefits: string[];
  faq: SeoFaq[];
  contactOnly?: boolean;
  /** Heading of the price section (shown when priceRows is set). */
  priceHeading?: string;
  /** Row ids from prices.js to show in the price table. */
  priceRows?: Array<'apartmentSmall' | 'apartmentLarge' | 'house'>;
  /** First paragraph of the price section, which is hidden without it. */
  priceNote?: string;
  /** Shows the yearly cost for one, two, three and four visits. */
  frequencyTable?: boolean;
  /** Extra paragraphs after the price table. */
  priceDetails?: string[];
  sections?: Array<{
    heading: string;
    paragraphs: string[];
    links?: Array<{ label: string; to: string }>;
  }>;
  /** Adds a link to /foretag. */
  company?: boolean;
  guides?: string[];
  /** Area slugs to link. */
  areas?: string[];
}

export interface SeasonalHighlight {
  /** Path of the page to feature, e.g. a guide or /tjanst/varputs. */
  to: string;
  /** Month-day window, inclusive, e.g. '11-15' until '01-06' (may wrap over new year). */
  from: string;
  until: string;
  kicker: string;
  heading: string;
  /** Text of the button linking to the page. */
  linkLabel: string;
  text: string;
}

/** True when the ISO date (YYYY-MM-DD) falls inside the highlight's month-day window. */
export function isSeasonActive(season: Pick<SeasonalHighlight, 'from' | 'until'>, isoDate: string): boolean {
  const monthDay = isoDate.slice(5, 10);
  return season.from <= season.until
    ? monthDay >= season.from && monthDay <= season.until
    : monthDay >= season.from || monthDay <= season.until;
}

/** The first seasonal highlight active on the ISO date (YYYY-MM-DD), if any. */
export function activeSeason(seasons: SeasonalHighlight[] | undefined, isoDate: string): SeasonalHighlight | undefined {
  return (seasons ?? []).find((season) => isSeasonActive(season, isoDate));
}

interface SiteSeoContent {
  home: SeoPage & { seasonal?: SeasonalHighlight[]; featuredAreas?: string[] };
  company: SeoPage;
  price: SeoPage & { pricesUpdatedAt: string };
  areaHub: SeoPage;
  serviceHub: SeoPage & {
    groups: Array<{ heading: string; items: Array<{ to: string; label: string; text: string }> }>;
  };
  privacy: SeoPage;
  areas: AreaSeo[];
  services: ServiceSeo[];
}

const siteSeoContent = rawSiteSeoContent as SiteSeoContent;

export const homeSeo = siteSeoContent.home;
export const companySeo = siteSeoContent.company;
export const priceSeo = siteSeoContent.price;
export const areaHubSeo = siteSeoContent.areaHub;
export const serviceHubSeo = siteSeoContent.serviceHub;
export const privacySeo = siteSeoContent.privacy;
export const areaSeoPages = siteSeoContent.areas;
export const servicePages = siteSeoContent.services;

export function getAreaBySlug(slug: string): AreaSeo | undefined {
  return areaSeoPages.find((area) => area.slug === slug);
}

export function getServiceBySlug(slug: string): ServiceSeo | undefined {
  return servicePages.find((service) => service.slug === slug);
}

export default siteSeoContent;
