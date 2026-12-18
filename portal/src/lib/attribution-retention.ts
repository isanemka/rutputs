import { and, isNotNull, like, lt, or, sql } from 'drizzle-orm';
import type { Executor } from '@/db';
import { jobs } from '@/db/schema';
import { hours } from './time';

/** The privacy policy keeps request data that is not needed for bookings for at most 12 months. */
export const ATTRIBUTION_DETAIL_DAYS = 365;

/**
 * Removes the parts of a request's source that can point at a person: the ad
 * click id and the campaign's search term and content, and the query string
 * of the page the form was sent from (older requests saved it with
 * ?gclid=… in it). Channel, landing page, referring site and campaign name
 * stay, so the Källor report keeps working.
 * Runs from the cron job; returns how many jobs were changed.
 */
export async function scrubOldAttribution(db: Executor, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - hours(24 * ATTRIBUTION_DETAIL_DAYS));
  const changed = await db
    .update(jobs)
    .set({
      attribution: sql`${jobs.attribution} - 'clickId' - 'utmTerm' - 'utmContent'`,
      sourcePage: sql`split_part(${jobs.sourcePage}, '?', 1)`,
    })
    .where(
      and(
        lt(jobs.createdAt, cutoff),
        or(
          and(isNotNull(jobs.attribution), sql`${jobs.attribution} ?| array['clickId', 'utmTerm', 'utmContent']`),
          like(jobs.sourcePage, '%?%')
        )
      )
    )
    .returning({ id: jobs.id });
  return changed.length;
}
