// JSON-LD builders shared by the Vue app (via site-pages.js) and the Node
// build scripts. Plain JS on purpose: scripts import it without a bundler.

import business from './business.js';
import reviews, { ratingValue, reviewCount } from './reviews-content.js';
import { MIN_PRICE, priceRows } from './prices.js';

export const SITE_URL = 'https://www.rutputs.nu';

/** Canonical URL for a route path: www, no trailing slash (except the root). */
export const absoluteUrl = (path) => (path === '/' ? `${SITE_URL}/` : `${SITE_URL}${path}`);

const CONTEXT = 'https://schema.org';
const BUSINESS_TYPE = 'HomeAndConstructionBusiness';
const STOCKHOLM_COUNTY = { '@type': 'AdministrativeArea', name: 'Stockholms län' };
export const FROM_PRICE_SEK = MIN_PRICE;

const OREBRO_COUNTY = { '@type': 'AdministrativeArea', name: 'Örebro län' };
const countyOf = (area) => (area.county ? { '@type': 'AdministrativeArea', name: area.county } : STOCKHOLM_COUNTY);

const place = (name, county) => ({ '@type': 'Place', name, containedInPlace: county });

const fromPriceOffer = () => ({
  '@type': 'Offer',
  priceCurrency: 'SEK',
  price: String(FROM_PRICE_SEK),
  description: 'Från-pris efter RUT-avdrag',
  priceSpecification: {
    '@type': 'PriceSpecification',
    priceCurrency: 'SEK',
    minPrice: String(FROM_PRICE_SEK),
    valueAddedTaxIncluded: true,
  },
});

/** Business fields every page can repeat; @id ties them to one entity. */
function businessCore() {
  return {
    '@type': BUSINESS_TYPE,
    '@id': business.id,
    name: business.name,
    url: absoluteUrl('/'),
    logo: business.logo,
    image: business.image,
    telephone: business.telephone,
    email: business.email,
    priceRange: business.priceRange,
    openingHours: business.openingHours,
    openingHoursSpecification: [{ '@type': 'OpeningHoursSpecification', ...business.openingHoursSpecification }],
    address: { '@type': 'PostalAddress', ...business.address },
    hasMap: business.googleBusinessUrl,
    sameAs: business.sameAs,
  };
}

export const businessSchema = () => ({
  '@context': CONTEXT,
  ...businessCore(),
  areaServed: [STOCKHOLM_COUNTY, OREBRO_COUNTY],
});

/** Full entity for the home page: all areas, services and reviews. */
export function fullBusinessSchema({ areas, services }) {
  return {
    '@context': CONTEXT,
    ...businessCore(),
    description: business.description,
    slogan: business.slogan,
    knowsAbout: business.knowsAbout,
    areaServed: areas.map((area) => place(area.name, countyOf(area))),
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: ratingValue.toFixed(1),
      reviewCount: String(reviewCount),
      bestRating: '5',
      worstRating: '1',
    },
    review: reviews.map((review) => ({
      '@type': 'Review',
      author: { '@type': review.authorType ?? 'Person', name: review.author },
      datePublished: review.date,
      reviewBody: review.text,
      reviewRating: {
        '@type': 'Rating',
        ratingValue: String(review.rating),
        bestRating: '5',
        worstRating: '1',
      },
    })),
    hasOfferCatalog: {
      '@type': 'OfferCatalog',
      name: 'Fönsterputsningstjänster',
      itemListElement: services.map((service) => ({
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: service.bodyTitle,
          url: absoluteUrl(`/tjanst/${service.slug}`),
        },
      })),
    },
  };
}

/** Business entity scoped to one area page. */
export function areaBusinessSchema(area) {
  return {
    '@context': CONTEXT,
    ...businessCore(),
    description: area.description,
    areaServed: [area.name, ...area.districts.map((d) => d.name).filter((name) => name !== area.name)].map((name) => place(name, countyOf(area))),
  };
}

export function websiteSchema() {
  return {
    '@context': CONTEXT,
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: absoluteUrl('/'),
    name: business.name,
    inLanguage: 'sv-SE',
    publisher: { '@id': business.id },
  };
}

/**
 * @param {object} options
 * @param {boolean} [options.rutOffer=true] the from-price after RUT; only for
 *   private customers (RUT does not apply to companies)
 */
export function serviceSchema({ name, description, path, serviceType = 'Fönsterputsning', audience, rutOffer = true }) {
  return {
    '@context': CONTEXT,
    '@type': 'Service',
    name,
    serviceType,
    description,
    url: absoluteUrl(path),
    provider: { '@id': business.id },
    areaServed: STOCKHOLM_COUNTY,
    ...(audience ? { audience: { '@type': 'Audience', audienceType: audience } } : {}),
    ...(rutOffer ? { offers: fromPriceOffer() } : {}),
  };
}

/** Service with one Offer per row of the price table (prices after RUT). */
export function priceListSchema({ name, description, path }) {
  return {
    '@context': CONTEXT,
    '@type': 'Service',
    name,
    serviceType: 'Fönsterputsning',
    description,
    url: absoluteUrl(path),
    provider: { '@id': business.id },
    areaServed: STOCKHOLM_COUNTY,
    offers: priceRows.map((row) => ({
      '@type': 'Offer',
      name: `Fönsterputs ${row.label.toLowerCase()}`,
      description: 'Pris efter RUT-avdrag, inklusive moms',
      priceCurrency: 'SEK',
      priceSpecification: {
        '@type': 'PriceSpecification',
        priceCurrency: 'SEK',
        minPrice: String(row.min),
        maxPrice: String(row.max),
        valueAddedTaxIncluded: true,
      },
    })),
  };
}

/** WebPage node with the date the visible content was last changed. */
export function webPageSchema({ path, name, description, dateModified }) {
  return {
    '@context': CONTEXT,
    '@type': 'WebPage',
    '@id': `${absoluteUrl(path)}#webpage`,
    url: absoluteUrl(path),
    name,
    description,
    dateModified,
    inLanguage: 'sv-SE',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    about: { '@id': business.id },
  };
}

export function faqSchema(faq = []) {
  if (!faq.length) {
    return null;
  }
  return {
    '@context': CONTEXT,
    '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  };
}

/** @param {Array<{ name: string, path: string }>} items */
export function breadcrumbSchema(items) {
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(item.path),
    })),
  };
}

export function articleSchema(guide, path, image) {
  return {
    '@context': CONTEXT,
    '@type': 'Article',
    headline: guide.title.replace(/\s*\|\s*Rutputs$/, '').slice(0, 110),
    description: guide.description,
    image: [image],
    datePublished: guide.publishedAt,
    dateModified: guide.updatedAt || guide.publishedAt,
    // Same @id as the business node, so guides point to the same entity.
    author: { '@type': 'Organization', '@id': business.id, name: guide.author, url: absoluteUrl('/') },
    publisher: {
      '@type': 'Organization',
      '@id': business.id,
      name: business.name,
      url: absoluteUrl('/'),
      logo: { '@type': 'ImageObject', url: business.logo },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': absoluteUrl(path) },
    inLanguage: 'sv-SE',
    keywords: (guide.tags || []).join(', ') || undefined,
  };
}

/** @param {Array<{ name: string, path: string }>} items */
export function itemListSchema(items) {
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: absoluteUrl(item.path),
      name: item.name,
    })),
  };
}

export const guideListSchema = (guides) =>
  itemListSchema(guides.map((guide) => ({ name: guide.h1, path: `/guide/${guide.slug}` })));
