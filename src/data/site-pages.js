// Registry of every prerendered route: head tags, JSON-LD, hero image and
// sitemap metadata. It is the single source of truth for:
//   - usePageSeo() in the Vue app (title, description, canonical, og, JSON-LD)
//   - scripts/prerender.mjs (which routes get their own HTML file)
//   - the generated sitemap.xml and llms.txt
//   - scripts/verify-seo.mjs
// Plain JS so the Node build scripts can import it without a bundler.

import siteSeoContent from './seo-content.js';
import guides from './guides-content.js';
import areaGroups from './area-groups.js';
import { MIN_PRICE } from './prices.js';
import {
  absoluteUrl,
  areaBusinessSchema,
  articleSchema,
  breadcrumbSchema,
  businessSchema,
  faqSchema,
  fullBusinessSchema,
  guideListSchema,
  itemListSchema,
  priceListSchema,
  serviceSchema,
  SITE_URL,
  webPageSchema,
  websiteSchema,
} from './schema.js';

export { SITE_URL, absoluteUrl };

const { home, company, price, areaHub, serviceHub, guideHub, privacy, areas, services } = siteSeoContent;

export const DEFAULT_IMAGE = `${SITE_URL}/og-image.jpg`;
const BRAND_SUFFIX = ' | Rutputs';
const START = { name: 'Start', path: '/' };
const AREAS = { name: 'Områden', path: '/omrade' };
const SERVICES = { name: 'Tjänster', path: '/tjanst' };

// Landscape photos in public/img. widths lists the resized files made by
// scripts/generate-hero-images.mjs (25050-800.webp); the original is only the
// source, except for 25053, which is too small to resize.
export const LANDSCAPE_PHOTOS = [
  { name: '25050', widths: [800, 1200, 1600], alt: 'Fönsterputsare tvättar ett fönster med tvättpäls och skrapa' },
  { name: '25051', widths: [800, 1200, 1600], alt: 'Fönsterputsare drar av vattnet från ett fönster som öppnas inåt' },
  { name: '25052', widths: [800, 1200, 1600], alt: 'Fönsterputsare putsar insidan av ett fönster' },
  { name: '25053', widths: [], alt: 'Fönsterputsare drar av vattnet från ett fönster med skrapa' },
  { name: '25054', widths: [800, 1200, 1600], alt: 'Fönsterputsare med skrapa och tvättpäls vid ett öppet fönster' },
  { name: '25055', widths: [800, 1200, 1600], alt: 'Fönsterputsare drar skrapan över en våt ruta' },
];
const PORTRAIT_IMAGES = ['/img/15050.webp', '/img/15051.webp', '/img/15052.webp', '/img/15053.webp'];

// Page types whose layout starts with a full-width hero photo.
const PAGE_TYPES_WITH_HERO = new Set(['home', 'area', 'service']);

/** "i Kista", "på Östermalm". */
export const areaLocative = (area) => `${area.prep || 'i'} ${area.name}`;

const TITLE_MAX = 60;

/**
 * <title> for an area page: price and benefit up front, because these pages
 * already rank on page 1–2 but get few clicks. Picks the first variant that
 * fits in 60 characters, shortening the brand before the selling point.
 * An area can set titleOverride instead.
 */
export function areaTitle(area) {
  if (area.titleOverride) {
    return area.titleOverride;
  }
  const from = `från ${MIN_PRICE} kr`;
  const variants = [
    `Fönsterputs ${area.name} ${from} – fast pris efter RUT${BRAND_SUFFIX}`,
    `Fönsterputs ${area.name} ${from} – fast pris efter RUT`,
    `Fönsterputs ${area.name} ${from} efter RUT${BRAND_SUFFIX}`,
    `Fönsterputs ${area.name} ${from}${BRAND_SUFFIX}`,
  ];
  return variants.find((title) => title.length <= TITLE_MAX) ?? variants.at(-1);
}

const withBrand = (title) => (title.endsWith(BRAND_SUFFIX.trim()) ? title : `${title}${BRAND_SUFFIX}`);

export const guidesByDate = () =>
  [...guides].sort((a, b) =>
    a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : a.slug.localeCompare(b.slug),
  );

const latestDate = (dates) => dates.filter(Boolean).sort().at(-1);

// Stable per-path pick so the server-rendered <img> matches the client and
// the same page always shows the same hero (no hydration mismatch).
function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function landscapeSources({ name, widths }) {
  if (!widths.length) {
    return { src: `/img/${name}.webp`, srcset: undefined };
  }
  return {
    src: `/img/${name}-1200.webp`,
    srcset: widths.map((width) => `/img/${name}-${width}.webp ${width}w`).join(', '),
  };
}

/** Rendered width of the hero: full width up to the 1180px page column. */
export const HERO_SIZES = '(min-width: 1204px) 1180px, 100vw';

export function heroImagesFor(path) {
  const hash = path === '/' ? 0 : hashString(path);
  const { src, srcset } = landscapeSources(LANDSCAPE_PHOTOS[hash % LANDSCAPE_PHOTOS.length]);
  return {
    portrait: PORTRAIT_IMAGES[hash % PORTRAIT_IMAGES.length],
    landscape: src,
    landscapeSrcset: srcset ?? src,
    sizes: HERO_SIZES,
  };
}

/** A photo for the page's content: sharp enough, and not the page's own hero. */
export function workPhotoFor(path) {
  const hash = path === '/' ? 0 : hashString(path);
  const hero = LANDSCAPE_PHOTOS[hash % LANDSCAPE_PHOTOS.length];
  const candidates = LANDSCAPE_PHOTOS.filter((photo) => photo.widths.length && photo !== hero);
  const photo = candidates[hash % candidates.length];
  return { ...landscapeSources(photo), alt: photo.alt };
}

/**
 * Normalises a router path for registry lookups: decoded, no trailing slash
 * (except the root) and no index.html.
 */
export function normalizePath(path) {
  let normalized = path || '/';
  try {
    normalized = decodeURI(normalized);
  } catch {
    // Keep the raw path if it is not valid URI encoding.
  }
  normalized = normalized.replace(/\/index(\.html)?$/, '/');
  if (normalized.length > 1) {
    normalized = normalized.replace(/\/+$/, '');
  }
  return normalized || '/';
}

function buildPages() {
  const sortedGuides = guidesByDate();
  const pages = [];

  pages.push({
    path: '/',
    type: 'home',
    title: home.title,
    description: home.description,
    lastmod: home.updatedAt,
    changefreq: 'weekly',
    priority: '1.0',
    breadcrumbs: [START],
    schemas: () => [fullBusinessSchema({ areas, services }), websiteSchema(), faqSchema(home.faq)],
  });

  pages.push({
    path: '/pris',
    type: 'price',
    title: price.title,
    description: price.description,
    lastmod: price.updatedAt,
    changefreq: 'weekly',
    priority: '0.9',
    breadcrumbs: [START, { name: 'Pris', path: '/pris' }],
    schemas: () => [
      webPageSchema({ path: '/pris', name: price.bodyTitle, description: price.description, dateModified: price.updatedAt }),
      businessSchema(),
      priceListSchema({ name: 'Fönsterputs i Stockholm', description: price.description, path: '/pris' }),
      faqSchema(price.faq),
    ],
  });

  pages.push({
    path: '/foretag',
    type: 'company',
    title: company.title,
    description: company.description,
    lastmod: company.updatedAt,
    changefreq: 'monthly',
    priority: '0.8',
    breadcrumbs: [START, { name: 'Företag', path: '/foretag' }],
    schemas: () => [
      businessSchema(),
      serviceSchema({
        name: company.bodyTitle,
        description: company.description,
        path: '/foretag',
        serviceType: 'Fönsterputsning för företag',
        audience: 'Företag',
        rutOffer: false,
      }),
      faqSchema(company.faq),
    ],
  });

  const areasBySlug = new Map(areas.map((area) => [area.slug, area]));

  // The overview must list every area page exactly once.
  const groupedSlugs = areaGroups.flatMap((group) => group.slugs);
  const ungrouped = areas.filter((area) => !groupedSlugs.includes(area.slug)).map((area) => area.slug);
  const invalid = groupedSlugs.filter((slug, index) => !areasBySlug.has(slug) || groupedSlugs.indexOf(slug) !== index);
  if (ungrouped.length || invalid.length) {
    throw new Error(
      `area-groups.js: missing [${ungrouped.join(', ')}], unknown or duplicate [${invalid.join(', ')}]`,
    );
  }

  pages.push({
    path: AREAS.path,
    type: 'areaHub',
    title: areaHub.title,
    description: areaHub.description,
    lastmod: areaHub.updatedAt,
    changefreq: 'monthly',
    priority: '0.7',
    breadcrumbs: [START, AREAS],
    schemas: () => [
      itemListSchema(
        groupedSlugs.map((slug) => ({
          name: `Fönsterputs ${areaLocative(areasBySlug.get(slug))}`,
          path: `/omrade/${slug}`,
        })),
      ),
    ],
  });

  pages.push({
    path: SERVICES.path,
    type: 'serviceHub',
    title: serviceHub.title,
    description: serviceHub.description,
    lastmod: serviceHub.updatedAt,
    changefreq: 'monthly',
    priority: '0.7',
    breadcrumbs: [START, SERVICES],
    schemas: () => [
      itemListSchema(
        serviceHub.groups.flatMap((group) => group.items).map((item) => ({ name: item.label, path: item.to })),
      ),
    ],
  });

  for (const area of areas) {
    const path = `/omrade/${area.slug}`;
    // Sub-areas (Viksjö) sit under their parent (Järfälla) in the breadcrumb,
    // so Google sees the parent page as the hub for the municipality.
    const parent = area.parent ? areasBySlug.get(area.parent) : null;
    if (area.parent && !parent) {
      throw new Error(`Area ${area.slug} has unknown parent "${area.parent}"`);
    }
    pages.push({
      path,
      type: 'area',
      title: areaTitle(area),
      description: area.description,
      lastmod: area.updatedAt,
      changefreq: 'monthly',
      priority: '0.8',
      breadcrumbs: [
        START,
        AREAS,
        ...(parent ? [{ name: parent.name, path: `/omrade/${parent.slug}` }] : []),
        { name: area.name, path },
      ],
      schemas: () => [areaBusinessSchema(area), faqSchema(area.faq)],
    });
  }

  for (const service of services) {
    const path = `/tjanst/${service.slug}`;
    pages.push({
      path,
      type: 'service',
      title: service.title,
      description: service.description,
      lastmod: service.updatedAt,
      changefreq: 'monthly',
      priority: '0.8',
      breadcrumbs: [START, SERVICES, { name: service.name, path }],
      schemas: () => [
        businessSchema(),
        serviceSchema({ name: service.bodyTitle, description: service.description, path }),
        faqSchema(service.faq),
      ],
    });
  }

  pages.push({
    path: '/guide',
    type: 'guideHub',
    title: guideHub.title,
    description: guideHub.description,
    lastmod: latestDate([guideHub.updatedAt, ...sortedGuides.map((g) => g.updatedAt || g.publishedAt)]),
    changefreq: 'weekly',
    priority: '0.7',
    breadcrumbs: [START, { name: 'Guider', path: '/guide' }],
    schemas: () => [guideListSchema(sortedGuides)],
  });

  for (const guide of sortedGuides) {
    const path = `/guide/${guide.slug}`;
    const image = guide.ogImage ? `${SITE_URL}/og/guide-${guide.slug}.jpg` : DEFAULT_IMAGE;
    pages.push({
      path,
      type: 'guide',
      title: withBrand(guide.title),
      description: guide.description,
      image,
      ogType: 'article',
      lastmod: guide.updatedAt || guide.publishedAt,
      changefreq: 'monthly',
      priority: '0.7',
      breadcrumbs: [START, { name: 'Guider', path: '/guide' }, { name: guide.h1, path }],
      schemas: () => [articleSchema(guide, path, image), faqSchema(guide.faq)],
    });
  }

  pages.push({
    path: '/integritetspolicy',
    type: 'privacy',
    title: privacy.title,
    description: privacy.description,
    lastmod: privacy.updatedAt,
    changefreq: 'yearly',
    priority: '0.3',
    breadcrumbs: [START, { name: 'Integritetspolicy', path: '/integritetspolicy' }],
    schemas: () => [],
  });

  // Utility pages: prerendered so direct visits work, but kept out of the index.
  pages.push(
    {
      path: '/bekraftelse',
      type: 'utility',
      title: 'Tack för din förfrågan | Rutputs',
      description: 'Vi har tagit emot din förfrågan och återkommer med en offert.',
      noindex: true,
    },
    {
      path: '/fel',
      type: 'utility',
      title: 'Något gick fel | Rutputs',
      description: 'Din förfrågan kunde inte skickas. Ring eller mejla oss så hjälper vi dig.',
      noindex: true,
    },
  );

  return pages.map((page) => ({
    image: DEFAULT_IMAGE,
    ogType: 'website',
    noindex: false,
    breadcrumbs: [],
    ...page,
    canonical: absoluteUrl(page.path),
    hero: PAGE_TYPES_WITH_HERO.has(page.type) ? heroImagesFor(page.path) : null,
  }));
}

const pages = buildPages();
const pagesByPath = new Map(pages.map((page) => [page.path, page]));

export const NOT_FOUND_PAGE = {
  path: null,
  type: 'notFound',
  title: 'Sidan kunde inte hittas | Rutputs',
  description: 'Sidan du letar efter finns inte. Gå till startsidan, se priser eller välj ditt område.',
  image: DEFAULT_IMAGE,
  ogType: 'website',
  noindex: true,
  breadcrumbs: [],
  hero: null,
};

/** All routes that get a prerendered HTML file (indexable and utility). */
export const getPrerenderPages = () => pages;

/** Routes that belong in the sitemap. */
export const getIndexablePages = () => pages.filter((page) => !page.noindex);

export const getPage = (path) => pagesByPath.get(normalizePath(path));

/** JSON-LD objects for a page: page-specific schemas plus a BreadcrumbList. */
export function getPageSchemas(page) {
  if (page.noindex || !page.schemas) {
    return [];
  }
  const schemas = page.schemas().filter(Boolean);
  if (page.breadcrumbs.length) {
    schemas.push(breadcrumbSchema(page.breadcrumbs));
  }
  return schemas;
}
