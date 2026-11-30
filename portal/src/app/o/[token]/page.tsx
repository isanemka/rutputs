import type { Metadata } from 'next';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, Facts, Notice, PageShell, PublicHeader } from '@/components/ui';
import { getDb } from '@/db';
import { getJobByOfferToken, getOfferView } from '@/lib/jobs';
import { formatKr } from '@/lib/money';
import { sidesLabel } from '@/lib/pricing';
import { getSettings } from '@/lib/settings';
import { propertyLabel } from '@/lib/templates';
import { formatSlot } from '@/lib/time';
import { bookAction, noTimeFitsAction } from '../actions';
import { RutFields } from './RutFields';

export const metadata: Metadata = { title: 'Din offert', referrer: 'no-referrer' };

export default async function OfferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const found = await getJobByOfferToken(db, token);
  const settings = await getSettings(db);
  const contact = (
    <p className="text-center text-sm text-slate-500">
      Frågor? Ring {settings.company.contactPhone} eller mejla{' '}
      <a href={`mailto:${settings.adminEmail}`} className="link">
        {settings.adminEmail}
      </a>
    </p>
  );

  if (!found) {
    return (
      <>
        <PublicHeader />
        <PageShell>
          <Notice tone="error" title="Länken fungerar inte">
            Kontrollera att hela länken kom med, eller kontakta oss.
          </Notice>
          <div className="mt-6">{contact}</div>
        </PageShell>
      </>
    );
  }

  const { job, property, customer, bookableSlots, selectedSlot, expired } = await getOfferView(db, found.id);
  const firstName = customer.name.split(' ')[0];
  const jobFacts: [string, string][] = [
    ['Adress', `${property.street}, ${property.city}`],
    ['Bostad', propertyLabel(property.propertyType)],
    ['Fönster', `${job.windowCount} st – ${sidesLabel(job.cleaningSides)}${job.hasSprojs ? ', spröjs' : ''}`],
  ];
  const isBooked = ['booked', 'done', 'invoiced', 'closed'].includes(job.status);

  return (
    <>
      <PublicHeader subtitle="Fönsterputs" />
      <PageShell>
        <div className="space-y-4">
          <div>
            <span className="kicker">{isBooked ? 'Bokning' : 'Din offert'}</span>
            <h1 className="text-3xl font-medium text-slate-700">
              {isBooked ? `Tack ${firstName}, din tid är bokad!` : `Hej ${firstName}! Här är ditt pris`}
            </h1>
          </div>

          {job.customerPaysOre !== null && (
            <section className="rounded-panel bg-linear-135 from-brand/95 to-brand/85 p-6 text-white shadow-panel">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/75">{job.useRut ? 'Du betalar efter RUT-avdrag' : 'Du betalar'}</p>
              <p className="font-display text-4xl font-bold">{formatKr(job.customerPaysOre)}</p>
              {job.useRut && job.totalInclVatOre !== null && (
                <p className="mt-1 text-sm text-white/75">{formatKr(job.totalInclVatOre)} inkl. moms före avdrag</p>
              )}
            </section>
          )}

          {isBooked && selectedSlot && (
            <Notice tone="success" title={formatSlot(selectedSlot.startsAt)}>
              {job.status === 'booked'
                ? 'Vi skickar en påminnelse dagen innan. Faktura kommer efter utfört arbete.'
                : 'Jobbet är utfört. Tack för att du anlitade Rutputs!'}
            </Notice>
          )}
          {job.status === 'needs_new_times' && (
            <Notice tone="info" title="Vi tar fram nya tider">
              Du får ett SMS så snart putsaren har föreslagit nya tider.
            </Notice>
          )}
          {job.status === 'cancelled' && <Notice tone="warning" title="Bokningen är avbokad">Hör av dig om du vill boka en ny tid.</Notice>}
          {['new', 'awaiting_bids'].includes(job.status) && (
            <Notice tone="info" title="Offerten är inte längre aktuell">
              Vi återkommer med ett nytt förslag.
            </Notice>
          )}
          {job.status === 'offer_sent' && expired && (
            <Notice tone="warning" title="Offerten har gått ut">
              Kontakta oss så tar vi fram nya tider.
            </Notice>
          )}

          <Card title="Det här ingår">
            <Facts items={jobFacts} />
          </Card>

          {job.status === 'offer_sent' && !expired && bookableSlots.length > 0 && (
            <Card title="Välj tid och boka">
              <ActionForm action={bookAction} className="space-y-5">
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="revision" value={job.offerSentAt?.getTime() ?? ''} />
                <fieldset className="space-y-2">
                  <legend className="label">Lediga tider</legend>
                  {bookableSlots.map((slot, i) => (
                    <label
                      key={slot.id}
                      className="tile flex cursor-pointer items-center gap-3 px-4 py-3 transition has-[:checked]:border-accent has-[:checked]:bg-accent-soft"
                    >
                      <input type="radio" name="slotId" value={slot.id} required defaultChecked={i === 0} className="size-5 accent-accent" />
                      <span className="font-medium text-slate-900">{formatSlot(slot.startsAt)}</span>
                    </label>
                  ))}
                </fieldset>

                <RutFields withRut={job.customerPaysOre ?? 0} withoutRut={job.totalInclVatOre ?? 0} />

                <div>
                  <label htmlFor="accessInfo" className="label">
                    Portkod eller annat putsaren behöver veta (valfritt)
                  </label>
                  <textarea id="accessInfo" name="accessInfo" rows={2} className="field" />
                </div>

                <details className="rounded-tile border border-slate-200 px-3 py-2 text-sm text-slate-700">
                  <summary className="cursor-pointer font-medium">Villkor</summary>
                  <div className="mt-2 space-y-2 whitespace-pre-line">{settings.terms.customerTerms}</div>
                </details>
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" name="terms" required className="mt-0.5 size-5 accent-accent" />
                  <span>Jag godkänner villkoren</span>
                </label>

                <SubmitButton className="w-full py-3 text-base" pendingText="Bokar…">
                  Boka
                </SubmitButton>
              </ActionForm>

              <details className="mt-5 border-t border-slate-100 pt-4">
                <summary className="cursor-pointer text-sm font-medium text-slate-600">Passar ingen av tiderna?</summary>
                <ActionForm action={noTimeFitsAction} className="mt-3 space-y-3">
                  <input type="hidden" name="token" value={token} />
                  <textarea name="comment" rows={2} className="field" placeholder="När passar det dig? T.ex. vardagar efter 16" />
                  <SubmitButton variant="secondary">Be om nya tider</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          )}

          {job.status === 'offer_sent' && !expired && bookableSlots.length === 0 && (
            <Notice tone="warning" title="Tiderna har passerat">
              Kontakta oss så tar vi fram nya tider.
            </Notice>
          )}

          {contact}
        </div>
      </PageShell>
    </>
  );
}
