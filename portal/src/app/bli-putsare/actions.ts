'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db';
import { ok, toResult, type ActionResult } from '@/lib/action-result';
import { getInviteByToken, submitOnboarding } from '@/lib/cleaners';
import { FlowError } from '@/lib/notify';
import { flushOutboxSoon } from '@/lib/session';
import { parsePostalPrefixes } from '@/lib/validation';

export async function onboardingAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const db = await getDb();
    const found = await getInviteByToken(db, String(formData.get('token') ?? ''));
    if (!found || found.state !== 'open') throw new FlowError('Inbjudan är inte längre giltig');

    const s = (name: string) => String(formData.get(name) ?? '').trim();
    const checked = (name: string) => formData.get(name) === 'on';
    const prefixes = parsePostalPrefixes([...formData.getAll('area').map(String), s('extraPrefixes')].join(','));

    await submitOnboarding(db, found.invite.id, {
      companyName: s('companyName'),
      orgNr: s('orgNr'),
      fSkatt: checked('fSkatt'),
      contactName: s('contactName'),
      phone: s('phone'),
      email: s('email'),
      street: s('street'),
      postalCode: s('postalCode'),
      city: s('city'),
      coversAllAreas: checked('allAreas'),
      postalPrefixes: prefixes,
      services: { sprojs: checked('sprojs'), balcony: checked('balcony'), highWindows: checked('highWindows') },
      insuranceCompany: s('insuranceCompany'),
      insuranceConfirmed: checked('insurance'),
      acceptedAgreement: checked('agreement'),
      acceptedDpa: checked('dpa'),
    });
    flushOutboxSoon();
    revalidatePath('/', 'layout');
    return ok('Tack! Dina uppgifter är skickade.');
  } catch (error) {
    return toResult(error);
  }
}
