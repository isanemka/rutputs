import { eq } from 'drizzle-orm';
import { NextResponse, after } from 'next/server';
import { ZodError } from 'zod';
import { getDb } from '@/db';
import { properties } from '@/db/schema';
import { verifySharedSecret } from '@/lib/crypto';
import { env } from '@/lib/env';
import { createJobFromIntake } from '@/lib/jobs';
import { enrichProperty } from '@/lib/maps';
import { processOutbox } from '@/lib/messaging/outbox';
import { FlowError } from '@/lib/notify';

/**
 * Tar emot förfrågningar från offertformuläret på rutputs.nu
 * (api/kontakt-handler.js). Skyddas med en delad hemlighet i x-intake-secret.
 */
export async function POST(request: Request) {
  if (!verifySharedSecret(request.headers.get('x-intake-secret'), env.intakeSecret)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid_json' }, { status: 400 });
  }

  try {
    const db = await getDb();
    const result = await createJobFromIntake(db, body as Parameters<typeof createJobFromIntake>[1]);

    after(async () => {
      try {
        const [property] = await db.select().from(properties).where(eq(properties.id, result.propertyId));
        if (property?.geocodeStatus === 'pending') await enrichProperty(db, property);
        await processOutbox(db, new Date());
      } catch (error) {
        console.error('[intake] efterarbete misslyckades', error);
      }
    });

    return NextResponse.json({ ok: true, jobId: result.jobId, invited: result.invited, duplicate: result.duplicate });
  } catch (error) {
    if (error instanceof ZodError || error instanceof FlowError) {
      return NextResponse.json({ ok: false, error: 'invalid_data', message: error.message }, { status: 400 });
    }
    console.error('[intake] fel', error);
    return NextResponse.json({ ok: false, error: 'internal' }, { status: 500 });
  }
}
