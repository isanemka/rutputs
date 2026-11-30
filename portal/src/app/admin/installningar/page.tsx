import type { Metadata } from 'next';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, PageShell } from '@/components/ui';
import { getDb } from '@/db';
import { env } from '@/lib/env';
import { formatKr } from '@/lib/money';
import { customerPrice, siteMinOre, suggestedMarkupOre } from '@/lib/pricing';
import { getSettings } from '@/lib/settings';
import { saveSettingsAction } from '../actions';

export const metadata: Metadata = { title: 'Inställningar' };

function Num({ name, label, value, hint, suffix }: { name: string; label: string; value: number | string; hint?: string; suffix?: string }) {
  return (
    <div>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input id={name} name={name} defaultValue={String(value)} inputMode="decimal" required className="field" />
        {suffix && <span className="shrink-0 text-sm text-slate-500">{suffix}</span>}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function Text({ name, label, value, hint, rows }: { name: string; label: string; value: string; hint?: string; rows?: number }) {
  return (
    <div>
      <label htmlFor={name} className="label">
        {label}
      </label>
      {rows ? (
        <textarea id={name} name={name} defaultValue={value} rows={rows} className="field" />
      ) : (
        <input id={name} name={name} defaultValue={value} className="field" />
      )}
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

export default async function SettingsPage() {
  const s = await getSettings(await getDb());
  const p = s.pricing;
  const t = s.timing;
  const examples = [40000, 60000, 100000, 150000, 250000, 400000].map((bid) => ({
    bid,
    apartment: customerPrice(bid, suggestedMarkupOre(bid, p), p, true, siteMinOre('apartment', p)),
    house: customerPrice(bid, suggestedMarkupOre(bid, p), p, true, siteMinOre('house', p)),
  }));
  const integrations: [string, boolean][] = [
    ['SMS via 46elks', env.smsConfigured],
    ['Mejl via Amazon SES', env.emailConfigured],
    ['Google Maps (geokodning och Street View)', !!env.googleServerKey],
    ['Google Maps (interaktiv karta)', !!env.googleEmbedKey],
    ['Cron-hemlighet', !!env.cronSecret],
  ];

  return (
    <PageShell>
      <h1 className="mb-5 text-3xl font-medium text-slate-700">Inställningar</h1>
      <ActionForm action={saveSettingsAction} className="space-y-5">
        <Card title="Hemsidans priser (efter RUT)">
          <p className="mb-3 text-sm text-slate-600">
            Varje bud jämförs mot intervallet för bostadstypen, så att du ser om kundpriset håller sig inom det som står på rutputs.nu/pris. Kunden betalar aldrig
            mindre än lägsta priset: blir priset lägre höjs pålägget automatiskt, även över taket nedan. Lägenheter jämförs mot hela spannet 1–4 rok.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Num name="apartmentMin" label="Lägenhet från" value={p.siteRanges.apartment.minOre / 100} suffix="kr" />
            <Num name="apartmentMax" label="Lägenhet till" value={p.siteRanges.apartment.maxOre / 100} suffix="kr" />
            <Num name="houseMin" label="Villa/radhus från" value={p.siteRanges.house.minOre / 100} suffix="kr" />
            <Num name="houseMax" label="Villa/radhus till" value={p.siteRanges.house.maxOre / 100} suffix="kr" />
          </div>
        </Card>

        <Card title="Pris och pålägg">
          <div className="grid gap-4 sm:grid-cols-2">
            <Num name="perWindow4" label="Riktpris per fönster, 4 sidor (exkl. moms)" value={(p.perSideOre * 4) / 100} suffix="kr" hint="Visas som jämförelse (kr/fönster) bredvid varje bud. Delas lika per sida." />
            <Num name="sprojsPercent" label="Påslag för spröjs" value={Math.round((p.sprojsFactor - 1) * 100)} suffix="%" />
            <Num name="markupBase" label="Pålägg: grundbelopp" value={p.markupBaseOre / 100} suffix="kr" />
            <Num name="markupPercent" label="Pålägg: andel av budet" value={p.markupPercent} suffix="%" />
            <Num name="markupMin" label="Lägsta pålägg" value={p.markupMinOre / 100} suffix="kr" />
            <Num name="markupMax" label="Högsta pålägg" value={p.markupMaxOre / 100} suffix="kr" />
            <Num name="roundTo" label="Avrunda kundens pris uppåt till" value={p.roundCustomerPriceToOre / 100} suffix="kr" hint="0 = ingen avrundning." />
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-3 font-medium">Bud exkl. moms</th>
                  <th className="py-1 pr-3 font-medium">Lägenhet: kunden betalar (din marginal)</th>
                  <th className="py-1 pr-3 font-medium">Villa: kunden betalar (din marginal)</th>
                </tr>
              </thead>
              <tbody>
                {examples.map(({ bid, apartment, house }) => (
                  <tr key={bid} className="border-t border-slate-100">
                    <td className="py-1 pr-3">{formatKr(bid)}</td>
                    {[apartment, house].map((x, i) => (
                      <td key={i} className="py-1 pr-3">
                        <span className="font-medium">{formatKr(x.customerPaysOre)}</span> ({formatKr(x.markupOre)}){x.raisedToMinimum ? ' *' : ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">
              * Höjt till hemsidans lägsta pris. Exemplen räknas med de sparade inställningarna. Du kan alltid ändra pålägget per jobb.
            </p>
          </div>
        </Card>

        <Card title="Tider och påminnelser">
          <div className="grid gap-4 sm:grid-cols-2">
            <Num name="bidWindowHours" label="Budtid för putsare" value={t.bidWindowHours} suffix="timmar" />
            <Num name="bidReminderAfterHours" label="Påminn putsare som inte svarat efter" value={t.bidReminderAfterHours} suffix="timmar" />
            <Num name="offerValidHours" label="Offerten gäller i" value={t.offerValidHours} suffix="timmar" />
            <Num name="offerReminderAfterHours" label="Påminn kunden om offerten efter" value={t.offerReminderAfterHours} suffix="timmar" />
            <Num name="dayBeforeReminderHour" label="Påminnelse dagen innan, klockan" value={t.dayBeforeReminderHour} suffix=":00" />
            <Num name="completionReminderAfterHours" label="Påminn om klarmarkering efter starttid" value={t.completionReminderAfterHours} suffix="timmar" />
            <Num name="completionAlertAfterHours" label="Larma dig om inte klarmarkerat efter" value={t.completionAlertAfterHours} suffix="timmar" />
            <div className="grid grid-cols-2 gap-3">
              <Num name="quietStart" label="Inga SMS från" value={t.quietStart} suffix=":00" />
              <Num name="quietEnd" label="till" value={t.quietEnd} suffix=":00" />
            </div>
          </div>
          <label className="mt-4 flex items-center gap-3 text-sm">
            <input type="checkbox" name="autoSendInvitations" defaultChecked={s.autoSendInvitations} className="size-5 accent-accent" />
            Skicka nya förfrågningar automatiskt till putsarna i området
          </label>
        </Card>

        <Card title="Notiser till dig">
          <div className="space-y-4">
            <Text name="adminPhones" label="Mobilnummer för SMS-notiser" value={s.adminPhones.join(', ')} hint={`Kommaseparerat. Tomt = numren i ADMIN_PHONES (${env.adminPhones.join(', ') || 'inte satt'}).`} />
            <Text name="adminEmail" label="Kontakt-e-post som visas för kunder" value={s.adminEmail} />
            <Text name="reviewUrl" label="Länk till Google-recension" value={s.reviewUrl} hint="Skickas till kunden efter utfört jobb. Tomt = ingen länk." />
          </div>
        </Card>

        <Card title="Fakturering (visas för putsarna)">
          <div className="grid gap-4 sm:grid-cols-2">
            <Text name="legalName" label="Företagsnamn" value={s.company.legalName} />
            <Text name="orgNr" label="Organisationsnummer" value={s.company.orgNr} />
            <Text name="invoiceEmail" label="Fakturor skickas till" value={s.company.invoiceEmail} />
            <Text name="invoiceAddress" label="Fakturaadress" value={s.company.invoiceAddress} />
            <Num name="paymentTermsDays" label="Betalningsvillkor" value={s.company.paymentTermsDays} suffix="dagar" />
            <Text name="contactPhone" label="Telefon som visas för kunder" value={s.company.contactPhone} />
          </div>
          <div className="mt-4">
            <Text name="invoiceInstructions" label="Instruktioner till putsarna" value={s.company.invoiceInstructions} rows={3} />
          </div>
        </Card>

        <Card title="Avtal och villkor">
          <div className="space-y-4">
            <Text name="termsVersion" label="Version" value={s.terms.version} hint="Ändra versionen när du ändrar avtalen – nya putsare godkänner den versionen." />
            <Text name="cleanerAgreement" label="Underleverantörsavtal" value={s.terms.cleanerAgreement} rows={10} />
            <Text name="dataProcessingAgreement" label="Personuppgiftsbiträdesavtal" value={s.terms.dataProcessingAgreement} rows={6} />
            <Text name="customerTerms" label="Villkor för kunder (vid bokning)" value={s.terms.customerTerms} rows={6} />
          </div>
        </Card>

        <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-page/95 px-4 py-3 backdrop-blur">
          <SubmitButton>Spara inställningar</SubmitButton>
        </div>
      </ActionForm>

      <Card title="Kopplingar" className="mt-5">
        <ul className="space-y-1 text-sm">
          {integrations.map(([label, on]) => (
            <li key={label} className="flex items-center gap-2">
              <span className={on ? 'text-green-700' : 'text-slate-400'}>{on ? '●' : '○'}</span>
              {label}
              {!on && <span className="text-slate-500">– inte inställd (miljövariabler i Vercel)</span>}
            </li>
          ))}
        </ul>
      </Card>
    </PageShell>
  );
}
