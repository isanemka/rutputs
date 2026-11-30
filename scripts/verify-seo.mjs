// Checks the built (not browser-rendered) HTML in dist/static for every URL in
// the generated sitemap.xml and prints a table. Runs at the end of
// `npm run build`, so a deploy fails instead of shipping duplicate pages.
//
// Errors (exit 1): missing file, duplicate title or description, canonical or
// og:url not equal to the page's own URL, not exactly one <h1>, noindex on a
// sitemap URL, <html lang> other than "sv", a 404.html that is missing or
// indexable, or an internal link that would redirect or 404 (http://, no www,
// index.html, trailing slash, or a path that was not prerendered).
// Warnings: title > 60 or description > 155 characters, thin content, and
// area/service/guide pages with few contextual links from other pages.
//
// The "In" column counts other sitemap pages that link to the page from their
// main content (header and footer links are left out, they are on every page).

import { readFile } from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.argv[2] || 'dist/static');
const SITE_URL = 'https://www.rutputs.nu';
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 155;

// Minimum number of other pages linking to a page from their main content.
const MIN_INBOUND = 3;
const needsInbound = (p) => /^\/(omrade|tjanst|guide)\//.test(p);

// Minimum words of main content (inside <main>) per page type.
const WORD_TARGETS = [
  { test: (p) => p === '/pris', min: 900 },
  { test: (p) => p.startsWith('/omrade/'), min: 600 },
  { test: () => true, min: 250 },
];

const decodeEntities = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&');

// Attribute values may be unquoted in minified markup.
const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3]) : null;
};

const findTags = (html, tagName, predicate) =>
  (html.match(new RegExp(`<${tagName}\\b[^>]*>`, 'gi')) || []).filter(predicate);

function textOf(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

const countWords = (text) => (text ? text.split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0);

function analyse(html) {
  const head = html.slice(0, html.search(/<\/head>/i));
  const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = findTags(head, 'meta', (t) => attr(t, 'name') === 'description').map((t) => attr(t, 'content'));
  const canonical = findTags(head, 'link', (t) => attr(t, 'rel') === 'canonical').map((t) => attr(t, 'href'));
  const ogUrl = findTags(head, 'meta', (t) => attr(t, 'property') === 'og:url').map((t) => attr(t, 'content'));
  const robots = findTags(head, 'meta', (t) => attr(t, 'name') === 'robots').map((t) => attr(t, 'content'));
  const h1Count = (html.match(/<h1\b/gi) || []).length;
  const htmlTag = (html.match(/<html\b[^>]*>/i) || [''])[0];
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const body = html.slice(html.search(/<body\b/i));
  const hrefs = (html) => findTags(html, 'a', (t) => attr(t, 'href') !== null).map((t) => attr(t, 'href'));

  return {
    lang: attr(htmlTag, 'lang'),
    titles: (head.match(/<title\b/gi) || []).length,
    title: titleMatch ? decodeEntities(titleMatch[1]).trim() : '',
    description,
    canonical,
    ogUrl,
    robots: robots.join(', '),
    h1Count,
    words: countWords(textOf(mainMatch ? mainMatch[1] : html)),
    links: hrefs(body),
    mainLinks: hrefs(mainMatch ? mainMatch[1] : ''),
  };
}

/**
 * Resolves an href to an internal path, or null for external, mailto:, tel:
 * and same-page links. Reports links that would not be served directly.
 */
function internalPath(href, fromPath, problems) {
  if (!href || /^(#|mailto:|tel:|javascript:)/i.test(href)) return null;
  let url;
  try {
    url = new URL(href, `${SITE_URL}${fromPath}`);
  } catch {
    problems.push(`invalid href "${href}"`);
    return null;
  }
  if (!/(^|\.)rutputs\.nu$/i.test(url.hostname)) return null;
  if (url.origin !== SITE_URL) problems.push(`"${href}" is not on ${SITE_URL} and would redirect`);
  if (/\/index(\.html)?$/i.test(url.pathname)) problems.push(`"${href}" points to index.html and would redirect`);
  if (url.pathname.length > 1 && url.pathname.endsWith('/')) problems.push(`"${href}" has a trailing slash and would redirect`);
  let pathname = url.pathname;
  try {
    pathname = decodeURI(pathname);
  } catch {
    // Keep the raw path.
  }
  return pathname.replace(/\/index(\.html)?$/i, '/').replace(/(.)\/+$/, '$1');
}

// Same lookup as Vercel clean URLs (and scripts/preview-static.mjs): a
// directory without index.html, such as /omrade, is a 404.
const isFile = (file) => existsSync(file) && statSync(file).isFile();

const servedPath = (urlPath) =>
  urlPath === '/' ||
  isFile(path.join(distDir, urlPath.slice(1))) ||
  isFile(path.join(distDir, `${urlPath.slice(1)}.html`)) ||
  isFile(path.join(distDir, urlPath.slice(1), 'index.html'));

const fileFor = (urlPath) =>
  urlPath === '/' ? path.join(distDir, 'index.html') : path.join(distDir, urlPath.slice(1), 'index.html');

const pad = (value, width) => {
  const text = String(value);
  return text.length > width ? `${text.slice(0, width - 1)}…` : text.padEnd(width);
};

async function main() {
  const sitemapPath = path.join(distDir, 'sitemap.xml');
  if (!existsSync(sitemapPath)) {
    console.error(`verify-seo: ${sitemapPath} not found. Run the build first.`);
    process.exit(1);
  }
  const sitemap = await readFile(sitemapPath, 'utf8');
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);

  const errors = [];
  const warnings = [];
  const rows = [];
  const sitemapPaths = new Set(urls.map((url) => (url === `${SITE_URL}/` ? '/' : url.replace(SITE_URL, ''))));
  const inbound = new Map([...sitemapPaths].map((p) => [p, new Set()]));

  const checkLinks = (fromPath, page) => {
    const brokenOrRedirecting = new Set();
    for (const href of page.links) {
      const problems = [];
      const target = internalPath(href, fromPath, problems);
      if (target && !servedPath(target)) problems.push(`"${href}" does not match a prerendered page (404)`);
      problems.forEach((problem) => brokenOrRedirecting.add(problem));
    }
    brokenOrRedirecting.forEach((problem) => errors.push(`${fromPath}: internal link ${problem}`));
    for (const href of page.mainLinks) {
      const target = internalPath(href, fromPath, []);
      if (target && target !== fromPath && inbound.has(target)) inbound.get(target).add(fromPath);
    }
  };

  for (const url of urls) {
    const urlPath = url === `${SITE_URL}/` ? '/' : url.replace(SITE_URL, '');
    const file = fileFor(urlPath);
    if (!existsSync(file)) {
      errors.push(`${urlPath}: no HTML file at ${path.relative(process.cwd(), file)}`);
      continue;
    }
    const page = analyse(await readFile(file, 'utf8'));
    rows.push({ urlPath, url, ...page });
    checkLinks(urlPath, page);

    if (page.titles !== 1 || !page.title) errors.push(`${urlPath}: expected exactly one non-empty <title>`);
    if (page.description.length !== 1 || !page.description[0]) {
      errors.push(`${urlPath}: expected exactly one meta description, found ${page.description.length}`);
    }
    if (page.canonical.length !== 1 || page.canonical[0] !== url) {
      errors.push(`${urlPath}: canonical ${JSON.stringify(page.canonical)} should be exactly ["${url}"]`);
    }
    if (page.ogUrl.length !== 1 || page.ogUrl[0] !== url) {
      errors.push(`${urlPath}: og:url ${JSON.stringify(page.ogUrl)} should be "${url}"`);
    }
    if (page.h1Count !== 1) errors.push(`${urlPath}: ${page.h1Count} <h1> elements (expected 1)`);
    if (/noindex/i.test(page.robots)) errors.push(`${urlPath}: in sitemap but robots is "${page.robots}"`);
    if (page.lang !== 'sv') errors.push(`${urlPath}: <html lang="${page.lang}"> should be "sv"`);

    if (page.title.length > TITLE_MAX) warnings.push(`${urlPath}: title is ${page.title.length} characters (max ${TITLE_MAX})`);
    const descriptionLength = (page.description[0] || '').length;
    if (descriptionLength > DESCRIPTION_MAX) {
      warnings.push(`${urlPath}: description is ${descriptionLength} characters (max ${DESCRIPTION_MAX})`);
    }
    const target = WORD_TARGETS.find((t) => t.test(urlPath)).min;
    if (page.words < target) warnings.push(`${urlPath}: ${page.words} words of main content (target ${target})`);
  }

  for (const key of ['title', 'description']) {
    const seen = new Map();
    for (const row of rows) {
      const value = key === 'title' ? row.title : row.description[0];
      if (!value) continue;
      seen.set(value, [...(seen.get(value) || []), row.urlPath]);
    }
    for (const [value, paths] of seen) {
      if (paths.length > 1) errors.push(`duplicate ${key} on ${paths.join(', ')}: "${value}"`);
    }
  }

  const notFoundFile = path.join(distDir, '404.html');
  if (!existsSync(notFoundFile)) {
    errors.push('404.html is missing');
  } else {
    const notFound = analyse(await readFile(notFoundFile, 'utf8'));
    if (!/noindex/i.test(notFound.robots)) errors.push('404.html must be noindex');
    if (notFound.canonical.length) errors.push('404.html must not have a canonical link');
    checkLinks('/404.html', { ...notFound, mainLinks: [] });
  }

  for (const row of rows) {
    row.inbound = inbound.get(row.urlPath)?.size ?? 0;
    if (needsInbound(row.urlPath) && row.inbound < MIN_INBOUND) {
      warnings.push(`${row.urlPath}: linked from the main content of only ${row.inbound} other page(s) (target ${MIN_INBOUND})`);
    }
  }

  console.log(
    `${pad('Path', 44)} ${pad('Title', 62)} ${'T'.padStart(3)} ${'D'.padStart(4)} ${'H1'.padStart(2)} ${'Words'.padStart(5)} ${'In'.padStart(3)}  Canonical`,
  );
  console.log('-'.repeat(140));
  for (const row of rows) {
    const canonicalOk = row.canonical.length === 1 && row.canonical[0] === row.url ? 'ok' : 'FEL';
    console.log(
      `${pad(row.urlPath, 44)} ${pad(row.title, 62)} ${String(row.title.length).padStart(3)} ${String(
        (row.description[0] || '').length,
      ).padStart(4)} ${String(row.h1Count).padStart(2)} ${String(row.words).padStart(5)} ${String(row.inbound).padStart(3)}  ${canonicalOk}`,
    );
  }
  console.log(
    `\n${rows.length} URLs from sitemap.xml checked. T = title length, D = description length, ` +
      'In = other pages linking here from their main content.',
  );

  if (warnings.length) {
    console.log(`\nWarnings (${warnings.length}):`);
    warnings.forEach((w) => console.log(`  - ${w}`));
  }
  if (errors.length) {
    console.error(`\nErrors (${errors.length}):`);
    errors.forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  console.log(
    '\nSEO check passed: unique titles and descriptions, self-canonicals, one H1 per page, ' +
      'internal links go straight to prerendered pages.',
  );
}

main().catch((error) => {
  console.error('verify-seo failed:', error);
  process.exit(1);
});
