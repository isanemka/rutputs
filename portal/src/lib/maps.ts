import { and, eq, isNull } from 'drizzle-orm';
import type { Executor } from '@/db';
import { properties, type Property, type StreetViewStatus } from '@/db/schema';
import { signImageParams } from './crypto';
import { env } from './env';
import { hours } from './time';

/**
 * Google Maps:
 * - Geocoding API: adress → koordinater (när jobbet skapas).
 * - Street View metadata (gratis): närmaste panorama och åt vilket håll huset ligger.
 * - Street View Static API: förhandsbild, hämtas via vår proxy (/api/streetview)
 *   så att API-nyckeln inte syns och bilderna inte sparas (Googles villkor).
 * - Maps Embed API (gratis): Street View och satellitbild man kan vrida och zooma i.
 * Googles villkor tillåter att koordinater cachas i högst 30 dagar; äldre
 * uppslag görs om när jobbet visas.
 */

/** Hur länge ett uppslag gäller: lyckade 30 dagar (Googles villkor), adress som inte hittas 7 dagar, fel 15 minuter. */
const GEOCODE_MAX_AGE: Record<string, number> = { ok: hours(24 * 30), not_found: hours(24 * 7), error: hours(0.25) };

/**
 * När adressen hittades men Street View saknas: nytt försök efter 15 minuter om
 * Google nekade eller inte svarade (t.ex. fel inställd nyckel), efter 3 dagar om
 * Google inte har någon bild där. Rader utan status (från före kolumnen) räknas som fel.
 */
const STREET_VIEW_RETRY: Record<'none' | 'error', number> = { none: hours(24 * 3), error: hours(0.25) };

export function mapsSearchUrl(address: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

/** Kompassriktning (0–360°) från punkt a till b. */
export function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const φ1 = toRad(a.lat);
  const φ2 = toRad(b.lat);
  const Δλ = toRad(b.lng - a.lng);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

async function googleJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Google svarade ${response.status}`);
  return (await response.json()) as T;
}

interface GeocodeResponse {
  status: string;
  error_message?: string;
  results: { formatted_address: string; geometry: { location: { lat: number; lng: number } } }[];
}

interface MetadataResponse {
  status: string;
  error_message?: string;
  pano_id?: string;
  location?: { lat: number; lng: number };
}

/** Närmaste panorama vid koordinaterna. Kastar aldrig: fel ger status error och loggas. */
async function lookupStreetView(key: string, lat: number, lng: number) {
  try {
    const meta = await googleJson<MetadataResponse>(
      `https://maps.googleapis.com/maps/api/streetview/metadata?location=${lat},${lng}&radius=60&source=outdoor&key=${key}`
    );
    if (meta.status === 'OK' && meta.pano_id && meta.location) {
      return { panoId: meta.pano_id, heading: Math.round(bearing(meta.location, { lat, lng })), streetViewStatus: 'ok' as StreetViewStatus };
    }
    if (meta.status === 'ZERO_RESULTS' || meta.status === 'NOT_FOUND') {
      return { panoId: null, heading: null, streetViewStatus: 'none' as StreetViewStatus };
    }
    console.error(`[maps] Street View svarade ${meta.status}`, meta.error_message ?? '');
  } catch (error) {
    console.error('[maps] Street View-uppslag misslyckades', error instanceof Error ? error.message : error);
  }
  return { panoId: null, heading: null, streetViewStatus: 'error' as StreetViewStatus };
}

/**
 * Nytt Street View-försök för en adress som redan har giltiga koordinater.
 * Adressuppslaget görs inte om, så ett tillfälligt fel där kan inte skriva över
 * koordinaterna eller dölja kartan.
 */
async function refreshStreetView(db: Executor, property: Property, now: Date): Promise<Property> {
  const key = env.googleServerKey;
  if (!key || property.lat === null || property.lng === null) return property;
  const current = async () => (await db.select().from(properties).where(eq(properties.id, property.id)))[0] ?? property;

  // Ta försöket med en villkorad uppdatering: bara den sidvisning som hinner först
  // frågar Google. Två samtidiga försök kan då inte skriva över varandras resultat.
  const [claimed] = await db
    .update(properties)
    .set({ streetViewCheckedAt: now })
    .where(
      and(
        eq(properties.id, property.id),
        property.streetViewCheckedAt ? eq(properties.streetViewCheckedAt, property.streetViewCheckedAt) : isNull(properties.streetViewCheckedAt),
        eq(properties.geocodeStatus, 'ok'),
        isNull(properties.panoId)
      )
    )
    .returning();
  if (!claimed || claimed.lat === null || claimed.lng === null) return current();

  const streetView = await lookupStreetView(key, claimed.lat, claimed.lng);
  // Spara bara om försöket fortfarande är vårt (ingen ny uppslagning eller nytt försök under tiden).
  const [updated] = await db
    .update(properties)
    .set(streetView)
    .where(and(eq(properties.id, property.id), eq(properties.streetViewCheckedAt, now), eq(properties.geocodeStatus, 'ok')))
    .returning();
  return updated ?? current();
}

/** Slår upp koordinater och Street View för en adress och sparar resultatet. */
export async function enrichProperty(db: Executor, property: Property, now = new Date()): Promise<Property> {
  const key = env.googleServerKey;
  if (!key) {
    if (property.geocodeStatus !== 'disabled') {
      const [updated] = await db
        .update(properties)
        .set({ geocodeStatus: 'disabled' })
        .where(eq(properties.id, property.id))
        .returning();
      return updated;
    }
    return property;
  }

  try {
    const address = `${property.street}, ${property.postalCode} ${property.city}, Sverige`;
    const geo = await googleJson<GeocodeResponse>(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&region=se&language=sv&components=country:SE&key=${key}`
    );
    if (geo.status !== 'OK' || !geo.results[0]) {
      // T.ex. REQUEST_DENIED när API:t inte är aktiverat eller nyckeln är fel begränsad. Googles förklaring syns i loggen.
      if (geo.status !== 'ZERO_RESULTS') console.error(`[maps] Geocoding svarade ${geo.status}`, geo.error_message ?? '');
      const [updated] = await db
        .update(properties)
        .set({ geocodeStatus: geo.status === 'ZERO_RESULTS' ? 'not_found' : 'error', geocodedAt: now })
        .where(eq(properties.id, property.id))
        .returning();
      return updated;
    }

    const { lat, lng } = geo.results[0].geometry.location;
    // Misslyckas bara Street View behålls koordinaterna och kartan.
    const streetView = await lookupStreetView(key, lat, lng);

    const [updated] = await db
      .update(properties)
      .set({
        geocodeStatus: 'ok',
        lat,
        lng,
        formattedAddress: geo.results[0].formatted_address,
        ...streetView,
        streetViewCheckedAt: now,
        geocodedAt: now,
      })
      .where(eq(properties.id, property.id))
      .returning();
    return updated;
  } catch (error) {
    console.error('[maps] uppslag misslyckades', error instanceof Error ? error.message : error);
    const [updated] = await db
      .update(properties)
      .set({ geocodeStatus: 'error', geocodedAt: now })
      .where(eq(properties.id, property.id))
      .returning();
    return updated;
  }
}

/**
 * Gör om adressuppslaget om det aldrig gjorts eller har gått ut. Är adressen
 * aktuell men Street View saknas görs bara ett nytt Street View-försök, när det är dags.
 */
export async function ensureFreshGeocode(db: Executor, property: Property, now = new Date()) {
  const since = (d: Date | null) => (d ? now.getTime() - d.getTime() : Infinity);
  const maxAge = GEOCODE_MAX_AGE[property.geocodeStatus];
  const stale =
    property.geocodeStatus === 'pending' ||
    (property.geocodeStatus === 'disabled' && env.googleServerKey) ||
    (maxAge !== undefined && since(property.geocodedAt) > maxAge);
  if (stale) return enrichProperty(db, property, now);

  if (property.geocodeStatus === 'ok' && !property.panoId) {
    // Rader från före kolumnen saknar status och tidpunkt och kontrolleras direkt.
    const retry = STREET_VIEW_RETRY[property.streetViewStatus === 'none' ? 'none' : 'error'];
    if (since(property.streetViewCheckedAt) > retry) return refreshStreetView(db, property, now);
  }
  return property;
}

export interface MapViews {
  /** Länk till Google Maps (fungerar alltid, även utan API-nyckel). */
  mapsUrl: string;
  /** Signerad URL till vår bildproxy, eller null om Street View saknas. */
  streetViewImage: string | null;
  streetViewEmbed: string | null;
  satelliteEmbed: string | null;
}

export function mapViews(property: Property): MapViews {
  const address = `${property.street}, ${property.postalCode} ${property.city}`;
  const mapsUrl = mapsSearchUrl(address);
  const embedKey = env.googleEmbedKey;
  if (property.geocodeStatus !== 'ok' || property.lat === null || property.lng === null) {
    return { mapsUrl, streetViewImage: null, streetViewEmbed: null, satelliteEmbed: null };
  }

  const expires = Date.now() + hours(12);
  const streetViewImage = property.panoId
    ? `/api/streetview?p=${property.id}&e=${expires}&s=${signImageParams(property.id, expires)}`
    : null;

  return {
    mapsUrl,
    streetViewImage,
    streetViewEmbed:
      embedKey && property.panoId
        ? `https://www.google.com/maps/embed/v1/streetview?key=${embedKey}&pano=${property.panoId}&heading=${property.heading ?? 0}&pitch=5&fov=80`
        : null,
    satelliteEmbed: embedKey
      ? `https://www.google.com/maps/embed/v1/place?key=${embedKey}&q=${encodeURIComponent(address)}&center=${property.lat},${property.lng}&zoom=19&maptype=satellite`
      : null,
  };
}

/** URL till Googles Street View Static API – används bara på servern i bildproxyn. */
export function streetViewStaticUrl(property: Property, size = '640x400') {
  if (!property.panoId || !env.googleServerKey) return null;
  return `https://maps.googleapis.com/maps/api/streetview?size=${size}&pano=${property.panoId}&heading=${property.heading ?? 0}&pitch=5&fov=80&source=outdoor&key=${env.googleServerKey}`;
}
