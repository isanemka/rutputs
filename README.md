# fp (rutputs)

A website for a windowcleaner

## Install the dependencies

```bash
yarn
# or
npm install
```

### Start the app in development mode (hot-code reloading, error reporting, etc.)

The following command will start the Quasar app for frontend and also Node.js for the backend

```bash
npm run dev
```

### Access the database

To use the application please update the .env file named ".env-template". Ask the code owner for correct config settings. Please also change the file name to: ".env"

The quote form (`/api/kontakt`) sends each request to the Rutputs portal and emails a copy via SES. Set:

- `PORTAL_INTAKE_URL` (e.g. `https://app.rutputs.nu/api/intake`) and `PORTAL_INTAKE_SECRET` (same value as `INTAKE_SECRET` in the portal)

The customer gets an OK as long as either the portal or the email succeeds.

Each request also carries where the visit came from (`src/boot/attribution.ts`): landing page, the page before the form, referring site, UTM tags and ad click id. It is kept in memory for the visit only (no cookie, no browser storage, so no consent needed) and shown per job and under **Källor** in the portal admin.

### Portal (`portal/`)

The portal is a separate Next.js app in `portal/` that sends requests to the window cleaners, collects bids, sends the customer an offer, books the job and sends reminders. See [portal/README.md](portal/README.md).

### Access the nodemailer

To use the application please update the .env-file with the appropriate e-mail settings. Ask the code owner for correct config settings.

### Lint the files

```bash
yarn lint
# or
npm run lint
```

### Format the files

```bash
yarn format
# or
npm run format
```

### Build the app for production

```bash
npm run build
```

The build has three steps:

1. `quasar build -m ssr` builds the app in SSR mode (`dist/ssr`).
2. `scripts/prerender.mjs` starts that SSR bundle locally and renders every route in the page registry (`src/data/site-pages.js`) to static HTML in `dist/static` (`/omrade/kista` → `omrade/kista/index.html`). It also writes `404.html`, `sitemap.xml` and `llms.txt`. Each page hydrates in the browser as a normal Quasar app.
3. `scripts/verify-seo.mjs` checks the built HTML for every URL in `sitemap.xml` and prints a table. The build fails on duplicate titles or descriptions, a canonical that is not the page's own URL, a page without exactly one `<h1>`, invalid JSON-LD, a business node with another `@id`, or an internal link that would redirect or 404 (`http://`, no `www`, `index.html`, a trailing slash, or a path that was not prerendered). The `In` column shows how many other pages link to the page from their main content; area, service and guide pages with fewer than three get a warning.

To check the output locally the way Vercel serves it (clean URLs, `404.html` with HTTP 404):

```bash
npm run preview
```

To check a running site over HTTP (status codes, redirects, canonicals, `noindex`, JSON-LD and internal links for every URL in its sitemap):

```bash
npm run check:site
```

It checks the live site by default. Pass another address to check a local preview or a preview deployment: `npm run check:site -- http://localhost:4173`.

`npm run dev` still runs the app in SPA mode with hot reload; `npm run dev:ssr` runs it in SSR mode.

### SEO and deploy notes

- Title, description, canonical, Open Graph, robots and JSON-LD for every page come from the page registry `src/data/site-pages.js` (schemas in `src/data/schema.js`) and are applied by `usePageSeo()` in `MainLayout`. Do not hardcode head tags in `index.html` or in page components.
- To add a page: add the route in `src/router/routes.ts` and an entry in the registry (area and service pages are added through `src/data/seo-content.js`, guides through `src/data/guides-content.js`). Pages missing from the registry are not prerendered and get a 404 on Vercel.
- `updatedAt` on each page in `src/data/seo-content.js` (and `updatedAt`/`publishedAt` on guides) becomes `<lastmod>` in `sitemap.xml`. Bump it when a page's content changes meaningfully.
- Vercel serves `dist/static` (`vercel.json` sets `buildCommand` and `outputDirectory`, which override the dashboard settings). There is no SPA fallback rewrite, so unknown URLs get `404.html` with HTTP 404.
- Area pages can have a `parent` (Viksjö, Kallhäll and Veddesta → Järfälla). The parent appears in the breadcrumb and the page links up to it, so the parent is the hub page for the municipality.
- `/omrade` lists every area, grouped in `src/data/area-groups.js`. A new area must be added to exactly one group, or the build fails. The home page, `/pris` and the footer show only `home.featuredAreas`.
- `photos` and `reviews` on an area (`src/data/areas-content.js`) add a section with local material, hidden while they are empty. Only add photos and quotes that Rutputs has supplied and the customer has approved. The photos in `public/img` are all from one job, so never present them as taken in a certain area.
- Landscape photos are served in several widths. After adding or replacing one, list it in `LANDSCAPE_PHOTOS` (`src/data/site-pages.js`) and run `npm run images`.
- Icons are inline SVG. Import them from `@quasar/extras/material-icons`; icon names as strings (`icon="house"`) do not work, because the icon font is not loaded.
- `/pris` has two dates: `updatedAt` for the page and `pricesUpdatedAt` for the prices. Bump the second only when the prices have been checked or changed.
- The home page features a page for part of the year (`home.seasonal` in `src/data/seo-content.js`): the Christmas guide from mid-November through New Year's Eve, Vårputs from February and Höstputs from September. Each entry has a month-day window without a year, so the copy does not go out of date. The prerendered HTML uses the build date (`BUILD_DATE` in `quasar.config.js`); the browser re-checks today's date, so the highlight changes when the season does even without a new deploy.
- A guide in `home.seasonal`, like the Christmas guide, is only linked from the home page and the area and service pages during its window. Outside it the guide keeps its URL, sitemap entry and place on `/guide`.
- Private customers see a price range per home type, never a price per window. Companies always get a quote, priced excluding VAT; agreement terms (no binding period, first visit at the one-off price, 30 days invoice) are on `/foretag` and in its FAQ.
- Area titles come from `areaTitle()` in `src/data/site-pages.js` (price and fixed price first, at most 60 characters). An area can set `titleOverride`.
- Keep `www.rutputs.nu` as the canonical domain.
- Configure the apex domain `rutputs.nu` to redirect permanently to `www.rutputs.nu` in the Vercel Domains dashboard, since domain-level redirects are managed there.

## Ads tracking

- `VITE_GTM_ID` can be set to a Google Tag Manager container ID if you want to manage Google Ads and GA4 conversion tags through GTM.
- If `VITE_GTM_ID` is not set, the site falls back to direct GA4 loading via `VITE_GA_MEASUREMENT_ID`.
- The Tag Manager container (`VITE_GTM_CONTAINER_ID`, default `GTM-TNHXS66B`) loads only after cookie consent, like every other tag. Do not put tag snippets in `index.html`: that runs them before the visitor has chosen.
- The privacy policy (`src/components/PrivacyPolicyComponent.vue`) names the tools in use: Vercel and Google. If you set `VITE_META_PIXEL_ID` or `VITE_CLARITY_ID`, or add non-Google tags in the container, add them to the policy too.
- After cookie consent, the site emits:
  - `lead_form_start` when a visitor picks a property type in the quote form (once per visit)
  - `lead_form_step` when a step is completed: `step_number`/`step_name` 1 `property_type`, 2 `window_details` (with `window_count`, `cleaning_sides`, `has_sprojs`), 3 `contact_details` (with `postal_area`, the first three digits of the postal code)
  - `lead_form_error` with `step_name` and `reason` for validation errors (including `contact_details` / `invalid_contact_details` when a required contact field is missing) and failed submissions
  - `lead_form_submit` when the quote form is submitted successfully
  - `phone_click` when a visitor clicks a `tel:` link
  - Form events also carry `form_name`, `property_type` and `from_path` (the page on the site the visitor came from). They never contain name, phone, e-mail or address.
  - To see the funnel in GA4, register `step_name`, `from_path` and `postal_area` as custom dimensions and build a funnel exploration: `lead_form_start` → `lead_form_step` (step 1, 2, 3) → `lead_form_submit`.
- After deploy, request reindexing in Google Search Console for `/`, `/foretag`, `/pris` and the updated `/omrade/*` pages.

### Customize the configuration

See [Configuring quasar.config.js](https://v2.quasar.dev/quasar-cli-vite/quasar-config-js).
