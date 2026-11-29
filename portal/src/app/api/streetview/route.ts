import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { properties } from '@/db/schema';
import { verifyImageParams } from '@/lib/crypto';
import { streetViewStaticUrl } from '@/lib/maps';

/**
 * Hämtar Street View-bilden från Google åt sidan, så att API-nyckeln inte
 * syns i webbläsaren. Länken är signerad och tidsbegränsad; bilden sparas inte.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const propertyId = Number(url.searchParams.get('p'));
  const expires = Number(url.searchParams.get('e'));
  const sig = url.searchParams.get('s') ?? '';
  if (!propertyId || !expires || !verifyImageParams(propertyId, expires, sig)) {
    return new Response('Forbidden', { status: 403 });
  }

  const db = await getDb();
  const [property] = await db.select().from(properties).where(eq(properties.id, propertyId));
  const googleUrl = property ? streetViewStaticUrl(property) : null;
  if (!googleUrl) return new Response('Not found', { status: 404 });

  const upstream = await fetch(googleUrl, { signal: AbortSignal.timeout(8000) });
  if (!upstream.ok || !upstream.body) return new Response('Bad gateway', { status: 502 });

  return new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'cache-control': 'private, max-age=3600',
    },
  });
}
