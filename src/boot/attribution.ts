import { boot } from 'quasar/wrappers';

/**
 * Where this visit came from, sent with the quote form so the portal can show
 * which pages, searches and ads lead to booked jobs.
 *
 * Kept only in memory for the current visit: no cookie and no localStorage or
 * sessionStorage, so it needs no consent. Navigation inside the site is
 * client-side, so the values survive until the form is sent; a full reload
 * starts a new record.
 */
export type Attribution = {
  landingPage: string | null;
  previousPage: string | null;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  clickIdType: 'gclid' | 'gbraid' | 'wbraid' | 'fbclid' | 'msclkid' | null;
  clickId: string | null;
  pagesViewed: number;
};

const FORM_PATH = '/pris';
const CLICK_IDS = ['gclid', 'gbraid', 'wbraid', 'msclkid', 'fbclid'] as const;

let attribution: Attribution | null = null;

// Control characters are dropped (PostgreSQL refuses NUL in jsonb), and a cut
// never leaves half of an emoji's surrogate pair at the end.
function clip(value: string | null, max: number): string | null {
  if (!value) return null;
  // A pair is matched first, so a surrogate left over afterwards is a lone one.
  // (No lookbehind: Safari before 16.4 cannot parse it.)
  const text = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max)
    .replace(/([\uD800-\uDBFF][\uDC00-\uDFFF])|[\uD800-\uDFFF]/g, (_, pair: string | undefined) => pair ?? '');
  return text || null;
}

/** Host of an external referrer; null for direct visits and links inside the site. */
function externalReferrer(): string | null {
  if (!document.referrer) return null;
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    const own = window.location.hostname.toLowerCase().replace(/^www\./, '');
    return host.replace(/^www\./, '') === own ? null : clip(host, 200);
  } catch {
    return null;
  }
}

function capture(): Attribution {
  const params = new URLSearchParams(window.location.search);
  const clickIdType = CLICK_IDS.find((id) => params.get(id)) ?? null;
  return {
    landingPage: clip(window.location.pathname, 300),
    previousPage: null,
    referrer: externalReferrer(),
    utmSource: clip(params.get('utm_source'), 100),
    utmMedium: clip(params.get('utm_medium'), 100),
    utmCampaign: clip(params.get('utm_campaign'), 200),
    utmTerm: clip(params.get('utm_term'), 200),
    utmContent: clip(params.get('utm_content'), 200),
    clickIdType,
    clickId: clickIdType ? clip(params.get(clickIdType), 500) : null,
    pagesViewed: 0,
  };
}

/** The record for this visit, or null on the server. */
export function getAttribution(): Attribution | null {
  return attribution ? { ...attribution } : null;
}

export default boot(({ router }) => {
  attribution = capture();

  router.afterEach((to, from, failure) => {
    if (!attribution || failure) return;
    // A hash link (#priser) or a query change on the same page is not a new
    // page. The first route has nothing matched in `from`, so it is counted.
    if (from.matched.length && to.path === from.path) return;
    attribution.pagesViewed += 1;
    // The page the visitor was reading when they went to the quote form,
    // e.g. an area page or a guide. Not set when the visit starts on /pris.
    if (to.path === FORM_PATH && from.matched.length && from.path !== FORM_PATH) {
      attribution.previousPage = clip(from.path, 300);
    }
  });
});
