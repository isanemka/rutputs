'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@/db';
import { retryFailedMessage } from '@/lib/messaging/outbox';
import { ok, toResult, type ActionResult } from '@/lib/action-result';
import { createCleanerInvite, setCleanerStatus, updateCleanerAreas } from '@/lib/cleaners';
import { adminStep, cancelJob, markDone, remindInvitation, sendInvitations, sendOffer, withdrawOffer } from '@/lib/jobs';
import { parseKronor } from '@/lib/money';
import { FlowError } from '@/lib/notify';
import { flushOutboxSoon, requireAdmin } from '@/lib/session';
import { getSettings, saveSettings, type AppSettings } from '@/lib/settings';
import { parsePostalPrefixes } from '@/lib/validation';

/** Alla admin-actions börjar här: server actions är publika anrop och måste kontrollera behörighet själva. */
async function admin() {
  await requireAdmin();
  return getDb();
}

const num = (fd: FormData, name: string) => Number(fd.get(name));
const str = (fd: FormData, name: string) => String(fd.get(name) ?? '').trim();

function done(message: string) {
  flushOutboxSoon();
  revalidatePath('/admin', 'layout');
  return ok(message);
}

export async function sendOfferAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const db = await admin();
    const markupOre = parseKronor(str(fd, 'markup'));
    if (markupOre === null) throw new FlowError('Ange pålägget i kronor');
    const { price } = await sendOffer(db, num(fd, 'jobId'), num(fd, 'bidId'), { markupOre });
    return done(`Offerten är skickad till kunden (${(price.customerPaysOre / 100).toLocaleString('sv-SE')} kr efter RUT).`);
  } catch (e) {
    return toResult(e);
  }
}

export async function withdrawOfferAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    await withdrawOffer(await admin(), num(fd, 'jobId'));
    return done('Offerten är tillbakadragen.');
  } catch (e) {
    return toResult(e);
  }
}

export async function inviteMoreAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ids = fd.getAll('cleanerId').map(Number).filter(Boolean);
    if (!ids.length) throw new FlowError('Välj minst en putsare');
    const created = await sendInvitations(await admin(), num(fd, 'jobId'), ids, new Date(), 'admin');
    return done(`Förfrågan skickad till ${created.length} putsare.`);
  } catch (e) {
    return toResult(e);
  }
}

export async function remindAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    await remindInvitation(await admin(), num(fd, 'invitationId'));
    return done('Påminnelse skickad.');
  } catch (e) {
    return toResult(e);
  }
}

export async function adminMarkDoneAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const workedMinutes = Math.round(Number(str(fd, 'hours').replace(',', '.')) * 60);
    const windows = str(fd, 'windows');
    const countedWindows = windows ? Number(windows) : null;
    await markDone(await admin(), num(fd, 'jobId'), { workedMinutes, countedWindows, note: str(fd, 'note') }, 'admin');
    return done('Jobbet är markerat som utfört.');
  } catch (e) {
    return toResult(e);
  }
}

export async function adminStepAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const step = str(fd, 'step') as 'invoiced' | 'cleaner_invoice' | 'closed';
    if (!['invoiced', 'cleaner_invoice', 'closed'].includes(step)) throw new FlowError('Okänt steg');
    await adminStep(await admin(), num(fd, 'jobId'), step);
    return done('Sparat.');
  } catch (e) {
    return toResult(e);
  }
}

export async function cancelJobAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    await cancelJob(await admin(), num(fd, 'jobId'), {
      reason: str(fd, 'reason'),
      notifyCustomer: fd.get('notifyCustomer') === 'on',
      notifyCleaner: fd.get('notifyCleaner') === 'on',
    });
    return done('Jobbet är avbokat.');
  } catch (e) {
    return toResult(e);
  }
}

export async function retryMessageAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const db = await admin();
    if (!(await retryFailedMessage(db, num(fd, 'messageId'), new Date()))) {
      throw new FlowError('Meddelandet kan inte skickas om.');
    }
    return done('Meddelandet ligger i kö igen.');
  } catch (e) {
    return toResult(e);
  }
}

// --- Putsare -----------------------------------------------------------------

export interface InviteResult extends ActionResult {
  link?: string;
}

export async function createInviteAction(_: InviteResult | null, fd: FormData): Promise<InviteResult> {
  try {
    const db = await admin();
    const { link } = await createCleanerInvite(db, {
      name: str(fd, 'name'),
      phone: str(fd, 'phone') || null,
      email: str(fd, 'email') || null,
      sendSms: fd.get('sendSms') === 'on',
    });
    flushOutboxSoon();
    revalidatePath('/admin/putsare');
    return { ok: true, message: fd.get('sendSms') === 'on' ? 'Inbjudan skickad via SMS.' : 'Inbjudan skapad.', link };
  } catch (e) {
    return toResult(e);
  }
}

export async function cleanerStatusAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const status = str(fd, 'status') as 'active' | 'paused' | 'rejected';
    if (!['active', 'paused', 'rejected'].includes(status)) throw new FlowError('Okänd status');
    await setCleanerStatus(await admin(), num(fd, 'cleanerId'), status, { fSkattVerified: fd.get('fSkattVerified') === 'on' });
    return done(status === 'active' ? 'Putsaren är aktiv.' : status === 'paused' ? 'Putsaren är pausad.' : 'Putsaren är avvisad.');
  } catch (e) {
    return toResult(e);
  }
}

export async function updateCleanerAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    await updateCleanerAreas(await admin(), num(fd, 'cleanerId'), {
      coversAllAreas: fd.get('allAreas') === 'on',
      postalPrefixes: parsePostalPrefixes([...fd.getAll('area').map(String), str(fd, 'extraPrefixes')].join(',')),
      services: { sprojs: fd.get('sprojs') === 'on', balcony: fd.get('balcony') === 'on', highWindows: fd.get('highWindows') === 'on' },
      notes: str(fd, 'notes'),
    });
    return done('Sparat.');
  } catch (e) {
    return toResult(e);
  }
}

// --- Inställningar -------------------------------------------------------------

export async function saveSettingsAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const db = await admin();
    const current = await getSettings(db);
    const kr = (name: string) => {
      const v = parseKronor(str(fd, name));
      if (v === null) throw new FlowError(`Ogiltigt belopp i fältet "${name}"`);
      return v;
    };
    const n = (name: string, min: number, max: number) => {
      const v = Number(str(fd, name).replace(',', '.'));
      if (!Number.isFinite(v) || v < min || v > max) throw new FlowError(`Värdet i "${name}" ska vara mellan ${min} och ${max}`);
      return v;
    };

    const next: AppSettings = {
      ...current,
      pricing: {
        siteRanges: {
          apartment: { minOre: kr('apartmentMin'), maxOre: kr('apartmentMax') },
          house: { minOre: kr('houseMin'), maxOre: kr('houseMax') },
        },
        perSideOre: Math.round(kr('perWindow4') / 4),
        sprojsFactor: 1 + n('sprojsPercent', 0, 300) / 100,
        markupBaseOre: kr('markupBase'),
        markupPercent: n('markupPercent', 0, 100),
        markupMinOre: kr('markupMin'),
        markupMaxOre: kr('markupMax'),
        roundCustomerPriceToOre: kr('roundTo'),
      },
      timing: {
        bidWindowHours: n('bidWindowHours', 0.5, 72),
        bidReminderAfterHours: n('bidReminderAfterHours', 0.25, 72),
        offerReminderAfterHours: n('offerReminderAfterHours', 1, 240),
        offerValidHours: n('offerValidHours', 1, 720),
        dayBeforeReminderHour: n('dayBeforeReminderHour', 0, 23),
        completionReminderAfterHours: n('completionReminderAfterHours', 1, 72),
        completionAlertAfterHours: n('completionAlertAfterHours', 1, 240),
        quietStart: n('quietStart', 0, 23),
        quietEnd: n('quietEnd', 0, 23),
      },
      company: {
        legalName: str(fd, 'legalName'),
        orgNr: str(fd, 'orgNr'),
        invoiceEmail: str(fd, 'invoiceEmail'),
        invoiceAddress: str(fd, 'invoiceAddress'),
        paymentTermsDays: n('paymentTermsDays', 0, 120),
        invoiceInstructions: str(fd, 'invoiceInstructions'),
        contactPhone: str(fd, 'contactPhone'),
      },
      terms: {
        version: str(fd, 'termsVersion') || current.terms.version,
        cleanerAgreement: str(fd, 'cleanerAgreement'),
        dataProcessingAgreement: str(fd, 'dataProcessingAgreement'),
        customerTerms: str(fd, 'customerTerms'),
      },
      adminPhones: str(fd, 'adminPhones')
        .split(/[,\n]/)
        .map((p) => p.trim())
        .filter(Boolean),
      adminEmail: str(fd, 'adminEmail'),
      reviewUrl: str(fd, 'reviewUrl'),
      autoSendInvitations: fd.get('autoSendInvitations') === 'on',
    };
    if (next.pricing.markupMinOre > next.pricing.markupMaxOre) throw new FlowError('Lägsta pålägg kan inte vara högre än högsta');
    for (const r of Object.values(next.pricing.siteRanges)) {
      if (r.minOre > r.maxOre) throw new FlowError('Hemsidans lägsta pris kan inte vara högre än högsta');
    }
    await saveSettings(db, next);
    revalidatePath('/admin', 'layout');
    return ok('Inställningarna är sparade.');
  } catch (e) {
    return toResult(e);
  }
}
