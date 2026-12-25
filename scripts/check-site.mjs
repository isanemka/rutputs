// Checks every URL in the sitemap of a running site over HTTP. Complements
// verify-seo.mjs, which only reads the built files: this one also sees status
// codes, redirects and headers.
//
//   npm run check:site                              the live site
//   npm run check:site -- http://localhost:4173     npm run preview
//   npm run check:site -- https://….vercel.app      a preview deployment
//
// Errors (exit 1), per URL: status other than 200 (a redirect counts), wrong
// canonical, noindex in HTML or X-Robots-Tag, not exactly one <h1>, missing or
// duplicate title or description, invalid JSON-LD. Internal links must answer
// 200 without a redirect, and an unknown URL must answer 404.

import { analyse, jsonLdProblems } from './lib/seo-html.mjs';

const SITE_URL = 'https://www.rutputs.nu';
const base = (process.argv[2] || SITE_URL).replace(/\/+$/, '');
const CONCURRENCY = 6;
const TIMEOUT_MS = 15_000;

const errors = [];

/** Fetches without following redirects; canonical URLs are mapped to the base. */
async function request(url) {
  const target = url.startsWith(SITE_URL) ? `${base}${url.slice(SITE_URL.length)}` : url;
  try {
    const response = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: response.status, headers: response.headers, body: await response.text() };
  } catch (error) {
    return { status: 0, headers: new Headers(), body: '', error: error.cause?.code || error.message };
  }
}

const describe = ({ status, headers, error }) =>
  error ? `failed (${error})` : `${status}${headers.get('location') ? ` → ${headers.get('location')}` : ''}`;

async function mapPool(items, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) await worker(queue.shift());
    }),
  );
}

const sitemap = await request(`${SITE_URL}/sitemap.xml`);
const urls = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (sitemap.status !== 200 || !urls.length) {
  console.error(`check-site: ${base}/sitemap.xml ${describe(sitemap)}, ${urls.length} URLs`);
  process.exit(1);
}

const pages = new Map();
const linkedFrom = new Map();
const addLink = (target, from) => {
  if (!linkedFrom.has(target)) linkedFrom.set(target, from);
};

await mapPool(urls, async (url) => {
  const response = await request(url);
  if (response.status !== 200) {
    errors.push(`${url}: ${describe(response)}`);
    return;
  }
  const page = analyse(response.body);
  pages.set(url, page);

  if (page.canonical.length !== 1 || page.canonical[0] !== url) errors.push(`${url}: canonical is ${JSON.stringify(page.canonical)}`);
  if (/noindex/i.test(`${page.robots} ${response.headers.get('x-robots-tag') ?? ''}`)) errors.push(`${url}: noindex`);
  if (page.h1Count !== 1) errors.push(`${url}: ${page.h1Count} <h1> elements`);
  if (page.titles !== 1 || !page.title) errors.push(`${url}: expected one title`);
  if (page.description.length !== 1 || !page.description[0]) errors.push(`${url}: expected one description`);
  if (!page.jsonLd.length) errors.push(`${url}: no JSON-LD`);
  for (const problem of jsonLdProblems(page.jsonLd, url)) errors.push(`${url}: ${problem.message}`);

  for (const href of [...page.links, ...page.jsonLdUrls]) {
    if (/^(#|mailto:|tel:|javascript:)/i.test(href)) continue;
    const target = new URL(href, url);
    target.hash = '';
    if (/(^|\.)rutputs\.nu$/i.test(target.hostname)) addLink(target.href, url);
  }
});

for (const [label, valueOf] of [
  ['title', (page) => page.title],
  ['description', (page) => page.description[0]],
]) {
  const seen = new Map();
  for (const [url, page] of pages) {
    const value = valueOf(page);
    if (value && seen.has(value)) errors.push(`duplicate ${label} on ${seen.get(value)} and ${url}`);
    else seen.set(value, url);
  }
}

// Links to pages already checked above are known to answer 200.
const otherLinks = [...linkedFrom.keys()].filter((target) => !pages.has(target));
await mapPool(otherLinks, async (target) => {
  const response = await request(target);
  if (response.status !== 200) errors.push(`${linkedFrom.get(target)}: link to ${target} answers ${describe(response)}`);
});

const unknown = await request(`${SITE_URL}/finns-inte-${Date.now()}`);
if (unknown.status !== 404) errors.push(`unknown URL answers ${describe(unknown)}, expected 404`);

console.log(`${base}: ${pages.size} of ${urls.length} sitemap URLs answered 200, ${linkedFrom.size} internal links checked.`);
if (errors.length) {
  console.error(`\nErrors (${errors.length}):`);
  errors.sort().forEach((error) => console.error(`  - ${error}`));
  process.exit(1);
}
console.log('Site check passed.');
