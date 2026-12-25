// HTML checks shared by verify-seo.mjs (built files) and check-site.mjs (a
// running site over HTTP).

import business from '../../src/data/business.js';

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

/** Head tags, JSON-LD, links and word count of one HTML page. */
export function analyse(html) {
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

  const jsonLd = [...html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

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
    jsonLd,
    jsonLdUrls: linkedUrls(jsonLd),
    links: hrefs(body),
    mainLinks: hrefs(mainMatch ? mainMatch[1] : ''),
  };
}

const parseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** Calls visit() for every object inside a JSON-LD value. */
function walk(value, visit) {
  if (!value || typeof value !== 'object') return;
  if (!Array.isArray(value)) visit(value);
  Object.values(value).forEach((child) => walk(child, visit));
}

/** Pages that breadcrumbs and lists point to; they must exist. */
function linkedUrls(blocks) {
  const urls = new Set();
  for (const block of blocks) {
    walk(parseJson(block), (node) => {
      if (node['@type'] !== 'ListItem') return;
      const url = typeof node.item === 'string' ? node.item : node.url;
      if (url) urls.add(url);
    });
  }
  return [...urls];
}

/** Problems in a page's JSON-LD blocks, as [{ message }]. */
export function jsonLdProblems(blocks, pageUrl) {
  const problems = [];
  const report = (message) => problems.push({ message: `JSON-LD: ${message}` });

  for (const block of blocks) {
    const data = parseJson(block);
    if (!data) {
      report('block is not valid JSON');
      continue;
    }
    if (data['@context'] !== 'https://schema.org' || !data['@type']) {
      report(`block lacks @context or @type (${data['@type'] ?? 'no type'})`);
    }
    walk(data, (node) => {
      // Every node that describes Rutputs must be the same entity.
      if (node.name === business.name && ['HomeAndConstructionBusiness', 'Organization'].includes(node['@type'])) {
        if (node['@id'] !== business.id) report(`${node['@type']} "${node.name}" has @id ${node['@id']}, expected ${business.id}`);
      }
      if (node['@type'] === 'BreadcrumbList') {
        const items = node.itemListElement ?? [];
        if (items.some((item, index) => item.position !== index + 1)) report('breadcrumb positions are not 1, 2, 3 …');
        if (items.at(-1)?.item !== pageUrl) report(`last breadcrumb is ${items.at(-1)?.item}, expected the page itself`);
      }
      if (node.aggregateRating) {
        const reviews = node.review ?? [];
        if (Number(node.aggregateRating.reviewCount) !== reviews.length) {
          report(`reviewCount ${node.aggregateRating.reviewCount} does not match ${reviews.length} reviews`);
        }
      }
    });
  }
  return problems;
}
