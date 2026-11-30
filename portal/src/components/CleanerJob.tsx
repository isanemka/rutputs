import { MAX_WINDOWS } from '@/lib/constants';
import type { CleanerJobView } from '@/lib/jobs';
import type { MapViews } from '@/lib/maps';
import { formatKr } from '@/lib/money';
import { sidesLabel } from '@/lib/pricing';
import type { CompanySettings } from '@/lib/settings';
import { propertyLabel } from '@/lib/templates';
import { formatSlot, stockholmDateKey, stockholmTimeKey } from '@/lib/time';
import { jobRef } from '@/lib/urls';
import { formatPhone } from '@/lib/validation';
import { declineAction, markDoneAction, submitBidAction } from '@/app/j/actions';
import { ActionForm, SubmitButton } from './forms';
import { MapCard } from './MapCard';
import { Card, Facts, Notice } from './ui';

type Ref = { token: string } | { invitationId: number };

function RefFields({ refValue }: { refValue: Ref }) {
  return 'token' in refValue ? (
    <input type="hidden" name="token" value={refValue.token} />
  ) : (
    <input type="hidden" name="invitationId" value={refValue.invitationId} />
  );
}

function SlotInputs({ existing, now }: { existing: Date[]; now: Date }) {
  const min = stockholmDateKey(now);
  return (
    <fieldset className="space-y-2">
      <legend className="label">Tider du kan (1–3 st)</legend>
      {[0, 1, 2].map((i) => (
        <div key={i} className="grid grid-cols-[1fr_7.5rem] gap-2">
          <input
            type="date"
            name={`slot_date_${i}`}
            min={min}
            required={i === 0}
            defaultValue={existing[i] ? stockholmDateKey(existing[i]) : ''}
            className="field"
            aria-label={`Datum ${i + 1}`}
          />
          <input
            type="time"
            name={`slot_time_${i}`}
            step={900}
            required={i === 0}
            defaultValue={existing[i] ? stockholmTimeKey(existing[i]) : ''}
            className="field"
            aria-label={`Starttid ${i + 1}`}
          />
        </div>
      ))}
      <p className="hint">Kunden väljer en av tiderna. Ange starttid.</p>
    </fieldset>
  );
}

const MINUTE_OPTIONS = Array.from({ length: 12 }, (_, i) => i * 5);

export function CleanerJob({
  view,
  views,
  refValue,
  company,
  now = new Date(),
}: {
  view: CleanerJobView;
  views: MapViews;
  refValue: Ref;
  company: CompanySettings;
  now?: Date;
}) {
  const { job, property, customer, bid, slots, mode } = view;
  const fullAddress = `${property.street}, ${property.postalCode} ${property.city}`;

  return (
    <div className="space-y-4">
      <div>
        <span className="kicker">
          Förfrågan {jobRef(job.id)} · {property.city}
        </span>
        <h1 className="text-3xl font-medium text-slate-700">
          {propertyLabel(property.propertyType)}, {job.windowCount} fönster
        </h1>
      </div>

      {mode === 'waiting' && (
        <Notice tone="info" title="Ditt pris är skickat till kunden">
          Du får ett SMS när kunden har valt tid.
        </Notice>
      )}
      {mode === 'new_times' && (
        <Notice tone="warning" title="Kunden behöver andra tider">
          {job.noTimeFitsComment ? `Kunden skrev: "${job.noTimeFitsComment}". ` : ''}Föreslå nya tider nedan, så skickar vi dem till kunden.
        </Notice>
      )}
      {mode === 'closed' && (
        <Notice tone="info" title="Förfrågan är stängd">
          {view.invitation.status === 'lost'
            ? 'Jobbet gick till någon annan den här gången. Tack för ditt pris!'
            : view.invitation.status === 'declined'
              ? 'Du har tackat nej till den här förfrågan.'
              : 'Den här förfrågan tar inte emot fler bud.'}
        </Notice>
      )}
      {mode === 'done' && (
        <Notice tone="success" title="Jobbet är klarmarkerat">
          Fakturera {company.legalName} {bid ? formatKr(bid.priceExVatOre) : ''} exkl. moms med referens {jobRef(job.id)} till {company.invoiceEmail}.
        </Notice>
      )}

      {(mode === 'booked' || mode === 'done') && customer && (
        <Card title="Bokat jobb">
          <p className="mb-3 text-xl font-semibold text-slate-900">{job.scheduledStart ? formatSlot(job.scheduledStart) : '–'}</p>
          <Facts
            items={[
              ['Kund', customer.name],
              [
                'Telefon',
                <a key="tel" href={`tel:${customer.phone}`} className="link">
                  {formatPhone(customer.phone)}
                </a>,
              ],
              ['E-post', customer.email],
              ['Adress', fullAddress],
              ...(job.accessInfo ? ([['Portkod / info', job.accessInfo]] as [string, string][]) : []),
              ...(bid ? ([['Ditt pris', `${formatKr(bid.priceExVatOre)} exkl. moms`]] as [string, string][]) : []),
            ]}
          />
        </Card>
      )}

      <MapCard views={views} address={fullAddress} />

      <Card title="Jobbet">
        <Facts
          items={[
            ['Bostad', propertyLabel(property.propertyType)],
            ['Adress', fullAddress],
            ['Fönster', `${job.windowCount} st`],
            ['Sidor', sidesLabel(job.cleaningSides)],
            ['Spröjs', job.hasSprojs ? 'Ja' : 'Nej'],
            ...(job.customerMessage ? ([['Kundens meddelande', job.customerMessage]] as [string, string][]) : []),
          ]}
        />
      </Card>

      {mode === 'bid' && (
        <Card title={bid ? 'Ditt bud' : 'Lämna pris'}>
          {bid && (
            <p className="mb-4 text-sm text-slate-600">
              Du har lämnat {formatKr(bid.priceExVatOre)} exkl. moms. Du kan ändra priset och tiderna tills kunden har bokat.
            </p>
          )}
          <ActionForm action={submitBidAction} className="space-y-4">
            <RefFields refValue={refValue} />
            <div>
              <label htmlFor="price" className="label">
                Ditt pris exkl. moms (kr)
              </label>
              <input
                id="price"
                name="price"
                inputMode="decimal"
                required
                className="field"
                placeholder="t.ex. 1200"
                defaultValue={bid ? String(bid.priceExVatOre / 100) : ''}
              />
              <p className="hint">Hela jobbet, exklusive moms. Rutputs sätter kundpriset och sköter RUT-avdraget.</p>
            </div>
            <SlotInputs existing={slots.map((s) => s.startsAt)} now={now} />
            <div>
              <label htmlFor="comment" className="label">
                Kommentar till Rutputs (valfritt)
              </label>
              <textarea id="comment" name="comment" rows={2} className="field" defaultValue={bid?.comment ?? ''} />
            </div>
            <SubmitButton className="w-full sm:w-auto">{bid ? 'Uppdatera bud' : 'Skicka pris'}</SubmitButton>
          </ActionForm>

          <details className="mt-5 border-t border-slate-100 pt-4">
            <summary className="cursor-pointer text-sm font-medium text-slate-600">Kan du inte ta jobbet?</summary>
            <ActionForm action={declineAction} className="mt-3 space-y-3">
              <RefFields refValue={refValue} />
              <input name="reason" className="field" placeholder="Anledning (valfritt), t.ex. fullbokad" />
              <SubmitButton variant="secondary">Tacka nej</SubmitButton>
            </ActionForm>
          </details>
        </Card>
      )}

      {mode === 'new_times' && (
        <Card title="Föreslå nya tider">
          <ActionForm action={submitBidAction} className="space-y-4">
            <RefFields refValue={refValue} />
            <SlotInputs existing={[]} now={now} />
            <p className="text-sm text-slate-600">Priset ligger kvar: {bid ? formatKr(bid.priceExVatOre) : ''} exkl. moms.</p>
            <SubmitButton className="w-full sm:w-auto">Skicka nya tider</SubmitButton>
          </ActionForm>
        </Card>
      )}

      {mode === 'waiting' && bid && (
        <Card title="Ditt bud">
          <Facts
            items={[
              ['Pris', `${formatKr(bid.priceExVatOre)} exkl. moms`],
              ['Tider', slots.map((s) => formatSlot(s.startsAt)).join(', ')],
            ]}
          />
        </Card>
      )}

      {mode === 'booked' && (
        <Card title="Klarmarkera">
          <ActionForm action={markDoneAction} className="space-y-4" confirm="Klarmarkera jobbet?">
            <RefFields refValue={refValue} />
            <div>
              <span className="label">Hur lång tid tog jobbet?</span>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex items-center gap-2">
                  <input name="workedHours" type="number" inputMode="numeric" min={0} max={24} step={1} required className="field" aria-label="Timmar" placeholder="0" />
                  <span className="text-sm text-slate-600">tim</span>
                </label>
                <label className="flex items-center gap-2">
                  <select name="workedMinutes" className="field" aria-label="Minuter" defaultValue="0">
                    {MINUTE_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <span className="text-sm text-slate-600">min</span>
                </label>
              </div>
              <p className="hint">Arbetad tid totalt, behövs för RUT-ansökan.</p>
            </div>
            <div>
              <label htmlFor="windowCount" className="label">
                Hur många fönster putsade du?
              </label>
              <input id="windowCount" name="windowCount" type="number" inputMode="numeric" min={1} max={MAX_WINDOWS} step={1} required className="field w-32" />
              <p className="hint">Kunden angav {job.windowCount}. Ditt antal gör nästa offert till samma adress mer träffsäker.</p>
            </div>
            <div>
              <label htmlFor="note" className="label">
                Något Rutputs bör veta? (valfritt)
              </label>
              <textarea id="note" name="note" rows={2} className="field" />
            </div>
            <SubmitButton className="w-full sm:w-auto">Jobbet är klart</SubmitButton>
          </ActionForm>
          <p className="mt-4 text-sm text-slate-600">
            Efter utfört jobb: fakturera {company.legalName} {bid ? formatKr(bid.priceExVatOre) : ''} exkl. moms, referens {jobRef(job.id)}, till{' '}
            {company.invoiceEmail}.
          </p>
        </Card>
      )}
    </div>
  );
}
