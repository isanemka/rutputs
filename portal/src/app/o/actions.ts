'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db';
import { ok, toResult, type ActionResult } from '@/lib/action-result';
import { confirmBooking, getJobByOfferToken, reportNoTimeFits } from '@/lib/jobs';
import { FlowError } from '@/lib/notify';
import { flushOutboxSoon } from '@/lib/session';

async function jobIdFromToken(formData: FormData) {
  const job = await getJobByOfferToken(await getDb(), String(formData.get('token') ?? ''));
  if (!job) throw new FlowError('Länken är inte giltig');
  return job.id;
}

export async function bookAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const jobId = await jobIdFromToken(formData);
    const useRut = formData.get('useRut') === 'on';
    const buyers: { personnummer: string; sharePercent: number }[] = [];
    if (useRut) {
      buyers.push({ personnummer: String(formData.get('pnr1') ?? ''), sharePercent: 100 });
      if (formData.get('split') === 'on') {
        const share2 = Number(formData.get('share2') ?? 50);
        buyers[0].sharePercent = 100 - share2;
        buyers.push({ personnummer: String(formData.get('pnr2') ?? ''), sharePercent: share2 });
      }
    }
    await confirmBooking(await getDb(), jobId, {
      offerRevision: Number(formData.get('revision')),
      slotId: Number(formData.get('slotId')),
      useRut,
      buyers,
      accessInfo: String(formData.get('accessInfo') ?? ''),
      acceptedTerms: formData.get('terms') === 'on',
    });
    flushOutboxSoon();
    revalidatePath('/', 'layout');
    return ok('Tack! Din bokning är bekräftad.');
  } catch (error) {
    return toResult(error);
  }
}

export async function noTimeFitsAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const jobId = await jobIdFromToken(formData);
    await reportNoTimeFits(await getDb(), jobId, String(formData.get('comment') ?? ''));
    flushOutboxSoon();
    revalidatePath('/', 'layout');
    return ok('Tack! Vi tar fram nya tider och hör av oss.');
  } catch (error) {
    return toResult(error);
  }
}
