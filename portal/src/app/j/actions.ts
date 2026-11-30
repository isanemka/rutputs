'use server';

import { and, eq } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { getDb } from '@/db';
import { jobInvitations } from '@/db/schema';
import { ok, toResult, type ActionResult } from '@/lib/action-result';
import { declineInvitation, getCleanerJobView, getInvitationByToken, markDone, submitBid } from '@/lib/jobs';
import { parseKronor } from '@/lib/money';
import { FlowError } from '@/lib/notify';
import { flushOutboxSoon, requireCleaner } from '@/lib/session';
import { stockholmDateTime } from '@/lib/time';

/** Länken (token) eller inloggad putsare (invitationId) avgör vilken förfrågan det gäller. */
async function resolveInvitationId(formData: FormData) {
  const db = await getDb();
  const token = formData.get('token');
  if (typeof token === 'string' && token) {
    const inv = await getInvitationByToken(db, token);
    if (!inv) throw new FlowError('Länken är inte giltig');
    return inv.id;
  }
  const id = Number(formData.get('invitationId'));
  const { cleaner } = await requireCleaner();
  const [inv] = await db
    .select()
    .from(jobInvitations)
    .where(and(eq(jobInvitations.id, id), eq(jobInvitations.cleanerId, cleaner.id)));
  if (!inv) throw new FlowError('Förfrågan finns inte');
  return inv.id;
}

function readSlots(formData: FormData) {
  const slots: Date[] = [];
  for (let i = 0; i < 3; i++) {
    const date = String(formData.get(`slot_date_${i}`) ?? '').trim();
    const time = String(formData.get(`slot_time_${i}`) ?? '').trim();
    if (!date && !time) continue;
    if (!date || !time) throw new FlowError('Fyll i både datum och klockslag för varje tid');
    const at = stockholmDateTime(date, time);
    if (!at) throw new FlowError('Ogiltigt datum eller klockslag');
    slots.push(at);
  }
  return slots;
}

export async function submitBidAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const invitationId = await resolveInvitationId(formData);
    const db = await getDb();
    const view = await getCleanerJobView(db, invitationId);
    const slots = readSlots(formData);
    let priceExVatOre = view.bid?.priceExVatOre ?? 0;
    if (view.mode === 'bid') {
      const parsed = parseKronor(String(formData.get('price') ?? ''));
      if (parsed === null) throw new FlowError('Ange priset i kronor, t.ex. 1200');
      priceExVatOre = parsed;
    }
    const result = await submitBid(db, invitationId, {
      priceExVatOre,
      slots,
      comment: String(formData.get('comment') ?? ''),
    });
    flushOutboxSoon();
    revalidatePath('/', 'layout');
    return ok(result.resentOffer ? 'Tack! De nya tiderna är skickade till kunden.' : 'Tack! Ditt pris är skickat. Du får SMS om du får jobbet.');
  } catch (error) {
    return toResult(error);
  }
}

export async function declineAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const invitationId = await resolveInvitationId(formData);
    await declineInvitation(await getDb(), invitationId, String(formData.get('reason') ?? ''));
    revalidatePath('/', 'layout');
    return ok('Tack för beskedet!');
  } catch (error) {
    return toResult(error);
  }
}

export async function markDoneAction(_: ActionResult | null, formData: FormData): Promise<ActionResult> {
  try {
    const invitationId = await resolveInvitationId(formData);
    const db = await getDb();
    const view = await getCleanerJobView(db, invitationId);
    if (view.mode !== 'booked') throw new FlowError('Jobbet kan inte klarmarkeras');
    const workedHours = Number(formData.get('workedHours') ?? 0);
    const extraMinutes = Number(formData.get('workedMinutes') ?? 0);
    if (!Number.isInteger(workedHours) || !Number.isInteger(extraMinutes)) throw new FlowError('Ange tiden i hela timmar och minuter');
    const workedMinutes = workedHours * 60 + extraMinutes;
    const countedWindows = Number(formData.get('windowCount') || NaN);
    if (!Number.isInteger(countedWindows)) throw new FlowError('Ange hur många fönster du putsade');
    await markDone(db, view.job.id, { workedMinutes, countedWindows, note: String(formData.get('note') ?? '') }, `cleaner:${view.cleaner.id}`);
    flushOutboxSoon();
    revalidatePath('/', 'layout');
    return ok('Bra jobbat! Jobbet är klarmarkerat.');
  } catch (error) {
    return toResult(error);
  }
}
