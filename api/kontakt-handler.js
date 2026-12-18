import { randomUUID } from 'node:crypto';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { z } from 'zod';

const { AWS_REGION, SES_FROM_EMAIL, SES_TO_EMAIL } = process.env;
// Portalen och mejlet körs efter varandra (mejlet länkar till jobbet i
// portalen). Tillsammans måste de hinna inom formulärets tidsgräns på 10 s
// (src/components/PriceListComponent.vue), annars ser kunden ett fel trots att
// förfrågan kom fram och skickar den igen.
const PORTAL_REQUEST_TIMEOUT_MS = 4500;
const EMAIL_TIMEOUT_MS = 3500;

const ses =
  AWS_REGION && SES_FROM_EMAIL && SES_TO_EMAIL
    ? new SESClient({ region: AWS_REGION })
    : null;

const cleaningSidesSchema = z.enum(['outside', 'both', 'all']);

// Svenskt postnummer, med eller utan mellanslag: "17731" eller "177 31"
const postalCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{3}\s?\d{2}$/)
  .optional()
  .or(z.literal(''));

// Postort: bokstäver, mellanslag, bindestreck och apostrof
const citySchema = z
  .string()
  .trim()
  .max(100)
  .regex(/^\p{L}[\p{L}\s'’-]*$/u)
  .optional()
  .or(z.literal(''));

// Var besökaren kom ifrån (src/boot/attribution.ts). Valfri: ett formulär
// som skickas utan den, eller med något oväntat i den, ska ändå komma fram.
// PostgreSQL tar inte emot NUL eller ensamma UTF-16-surrogater i jsonb, så
// sådana värden får hela källan att slängas i stället för att portalen fallerar.
const STORABLE = /^(?:[^\u0000\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])*$/;
const optionalText = (max) => z.string().trim().max(max).regex(STORABLE).nullable().optional();
const attributionSchema = z
  .object({
    landingPage: optionalText(300),
    previousPage: optionalText(300),
    referrer: optionalText(200),
    utmSource: optionalText(100),
    utmMedium: optionalText(100),
    utmCampaign: optionalText(200),
    utmTerm: optionalText(200),
    utmContent: optionalText(200),
    clickIdType: z.enum(['gclid', 'gbraid', 'wbraid', 'fbclid', 'msclkid']).nullable().optional(),
    clickId: optionalText(500),
    pagesViewed: z.number().int().min(0).max(10000).nullable().optional(),
  })
  .nullable()
  .optional()
  .catch(null);

// Sidan formuläret skickades från, utan frågesträng: kampanjtaggar och
// klick-id sparas i attribution och ska inte ligga kvar i en URL.
function pageWithoutQuery(referer) {
  if (typeof referer !== 'string') return null;
  try {
    const url = new URL(referer);
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

function formatAttribution(attribution) {
  if (!attribution) return '-';
  const utm = [attribution.utmSource, attribution.utmMedium, attribution.utmCampaign].filter(Boolean).join(' / ');
  return [
    attribution.referrer ? `från ${attribution.referrer}` : 'direkt eller okänd',
    attribution.clickIdType ? `annonsklick (${attribution.clickIdType})` : null,
    utm ? `UTM ${utm}` : null,
    attribution.landingPage ? `landade på ${attribution.landingPage}` : null,
    attribution.previousPage ? `till formuläret från ${attribution.previousPage}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

const schema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(200),
  tel: z.string().trim().min(6).max(60),
  address: z.string().trim().max(200).optional().or(z.literal('')),
  postalCode: postalCodeSchema,
  city: citySchema,
  propertyType: z.enum(['house', 'apartment']),
  windowCount: z.number().int().positive(),
  cleaningSides: cleaningSidesSchema,
  hasSprojs: z.boolean().optional(),
  message: z.string().trim().max(10000).optional().or(z.literal('')),
  website: z.string().trim().max(200).optional(),
  attribution: attributionSchema,
});

function formatCleaningSides(sides) {
  if (sides === 'outside') {
    return 'Utsida';
  }

  if (sides === 'both') {
    return 'Utsida + Insida';
  }

  return 'Utsida + Insida + Mellan';
}

// Skriv alltid postnumret som "123 45", oavsett hur det skickades in
function normalizePostalCode(postalCode) {
  const digits = (postalCode || '').replace(/\D/g, '');

  return digits.length === 5 ? `${digits.slice(0, 3)} ${digits.slice(3)}` : '';
}

function formatPostalAddress({ address, postalCode, city }) {
  const postalLine = [postalCode, city].filter(Boolean).join(' ').trim();

  return [address, postalLine].filter(Boolean).join(', ');
}

function getSesErrorDetails(error) {
  if (!(error instanceof Error)) {
    return { raw: error };
  }

  const errorWithMeta = error;

  return {
    name: errorWithMeta.name,
    message: errorWithMeta.message,
    stack: errorWithMeta.stack,
    code: errorWithMeta.Code || errorWithMeta.code,
    type: errorWithMeta.Type,
    fault: errorWithMeta.$fault,
    metadata: errorWithMeta.$metadata,
  };
}

/**
 * Skickar förfrågan till Rutputs-portalen (portal/), som skapar jobbet och
 * skickar det vidare till putsarna. Returnerar portalens jobb-id eller null.
 */
async function sendToPortal(requestLabel, payload) {
  const url = process.env.PORTAL_INTAKE_URL;
  const secret = process.env.PORTAL_INTAKE_SECRET;

  if (!url || !secret) {
    console.error(`${requestLabel} portal skipped: missing PORTAL_INTAKE_URL or PORTAL_INTAKE_SECRET`);
    return { ok: false, jobId: null, invited: 0, duplicate: false };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PORTAL_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-intake-secret': secret },
      signal: controller.signal,
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      console.error(`${requestLabel} portal rejected`, { status: response.status, body: body.slice(0, 500) });
      return { ok: false, jobId: null, invited: 0, duplicate: false };
    }

    const json = await response.json().catch(() => ({}));
    console.info(`${requestLabel} portal accepted`, { jobId: json.jobId, invited: json.invited });
    return { ok: true, jobId: json.jobId ?? null, invited: Number(json.invited) || 0, duplicate: Boolean(json.duplicate) };
  } catch (error) {
    console.error(`${requestLabel} portal failed`, {
      message: error instanceof Error ? error.message : String(error),
      timedOut: error instanceof Error && error.name === 'AbortError',
    });
    return { ok: false, jobId: null, invited: 0, duplicate: false };
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Mottagen i portalen betyder inte att den gått till någon putsare: utan
 * automatiska utskick, eller utan putsare i området, väntar jobbet på dig.
 */
function portalStatusLine(portal, adminLink) {
  const link = adminLink ? `: ${adminLink}` : '.';
  if (!portal.ok) return 'OBS: Förfrågan kom INTE in i portalen – hantera den manuellt.';
  if (portal.duplicate) return `Samma förfrågan kom redan in för en stund sedan, inget nytt jobb skapades${link}`;
  if (portal.invited > 0) return `Mottagen i portalen och skickad till ${portal.invited} putsare${link}`;
  return `Mottagen i portalen men INTE skickad till någon putsare – välj putsare i portalen${link}`;
}

function portalSubject(portal) {
  if (!portal.ok) return 'Ny förfrågan – hantera manuellt';
  const ref = portal.jobId ? ` #${portal.jobId}` : '';
  if (portal.duplicate) return `Ny förfrågan${ref} (dubblett)`;
  return portal.invited > 0 ? `Ny förfrågan${ref}` : `Ny förfrågan${ref} – välj putsare`;
}

function portalAdminLink(jobId) {
  const url = process.env.PORTAL_INTAKE_URL;
  if (!url || !jobId) return null;
  try {
    return `${new URL(url).origin}/admin/jobb/${jobId}`;
  } catch {
    return null;
  }
}

async function sendEmailCopy(requestLabel, subject, text) {
  if (!ses || !SES_FROM_EMAIL || !SES_TO_EMAIL) {
    console.error(`${requestLabel} SES email skipped: missing AWS_REGION, SES_FROM_EMAIL or SES_TO_EMAIL`);
    return false;
  }

  try {
    await ses.send(
      new SendEmailCommand({
        Source: SES_FROM_EMAIL,
        Destination: { ToAddresses: [SES_TO_EMAIL] },
        Message: {
          Subject: { Data: subject, Charset: 'UTF-8' },
          Body: { Text: { Data: text, Charset: 'UTF-8' } },
        },
      }),
      { abortSignal: AbortSignal.timeout(EMAIL_TIMEOUT_MS) }
    );
    console.info(`${requestLabel} SES send succeeded`);
    return true;
  } catch (error) {
    console.error(`${requestLabel} SES send failed`, getSesErrorDetails(error));
    return false;
  }
}

/**
 * Offertformuläret. Förfrågan går till portalen och som mejl till Rutputs.
 * Kunden får ett OK så länge minst en av dem lyckas, så att inget lead tappas
 * om den ena vägen ligger nere.
 */
export default async function handleKontaktRequest(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false });
  }

  const parsed = schema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: 'Ogiltig data' });
  }

  if (parsed.data.website?.trim()) {
    return res.status(200).json({ ok: true });
  }

  const propertyTypeLabel =
    parsed.data.propertyType === 'house' ? 'Villa/Radhus' : 'Lägenhet';
  const cleaningSidesLabel = formatCleaningSides(parsed.data.cleaningSides);
  const postalCode = normalizePostalCode(parsed.data.postalCode);
  const postalAddress = formatPostalAddress({ ...parsed.data, postalCode });
  const requestLabel = `[kontakt:${randomUUID()}]`;

  const portal = await sendToPortal(requestLabel, {
    name: parsed.data.name,
    email: parsed.data.email,
    phone: parsed.data.tel,
    street: parsed.data.address || '',
    postalCode,
    city: parsed.data.city || '',
    propertyType: parsed.data.propertyType,
    windowCount: parsed.data.windowCount,
    cleaningSides: parsed.data.cleaningSides,
    hasSprojs: Boolean(parsed.data.hasSprojs),
    message: parsed.data.message || null,
    sourcePage: pageWithoutQuery(req.headers.referer),
    attribution: parsed.data.attribution ?? null,
  });

  const adminLink = portalAdminLink(portal.jobId);
  const detailedMessage = [
    'Ny offertförfrågan från Rutputs.',
    '',
    portalStatusLine(portal, adminLink),
    '',
    `Namn: ${parsed.data.name}`,
    `E-post: ${parsed.data.email}`,
    `Telefon: ${parsed.data.tel}`,
    `Adress: ${postalAddress || '-'}`,
    `Bostadstyp: ${propertyTypeLabel}`,
    `Antal fönster: ${parsed.data.windowCount}`,
    `Sidor: ${cleaningSidesLabel}`,
    `Spröjs: ${parsed.data.hasSprojs ? 'Ja' : 'Nej'}`,
    `Källa: ${formatAttribution(parsed.data.attribution)}`,
    '',
    parsed.data.message
      ? `Kundens meddelande:\n${parsed.data.message}`
      : 'Kundens meddelande: -',
  ].join('\n');

  const emailed = await sendEmailCopy(requestLabel, portalSubject(portal), detailedMessage);

  if (!portal.ok && !emailed) {
    return res.status(502).json({ ok: false, error: 'Kunde inte skicka förfrågan just nu' });
  }

  return res.status(200).json({ ok: true });
}
