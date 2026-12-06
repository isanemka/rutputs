'use client';

import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card } from '@/components/ui';
import type { PropertyType } from '@/db/schema';
import { formatKr, parseKronor } from '@/lib/money';
import { customerPrice, priceFromCustomerPays, SIDES_LABEL, siteMinOre, suggestedMarkupOre, type PricingSettings } from '@/lib/pricing';
import { createManualBookingAction } from '../../actions';

/** Formulär för ett jobb som redan är bokat, med kundpris och marginal direkt. */
export function ManualBookingForm({ cleaners, pricing }: { cleaners: { id: number; companyName: string }[]; pricing: PricingSettings }) {
  const [propertyType, setPropertyType] = useState<PropertyType>('house');
  const [cleanerPrice, setCleanerPrice] = useState('');
  const [customerPays, setCustomerPays] = useState('');
  const [useRut, setUseRut] = useState(true);
  const [split, setSplit] = useState(false);

  const bidOre = parseKronor(cleanerPrice);
  const agreedOre = customerPays.trim() ? parseKronor(customerPays) : null;
  const suggestion =
    bidOre && bidOre > 0
      ? customerPrice(bidOre, suggestedMarkupOre(bidOre, pricing), pricing, useRut, useRut ? siteMinOre(propertyType, pricing) : 0)
      : null;
  const price = bidOre && bidOre > 0 ? (agreedOre !== null ? priceFromCustomerPays(bidOre, agreedOre, useRut) : suggestion) : null;
  const paysLabel = useRut ? 'efter RUT' : 'inkl. moms';

  return (
    <ActionForm action={createManualBookingAction} className="space-y-5">
      <Card title="Kund">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Namn" name="name" autoComplete="off" />
          <Field label="Mobilnummer" name="phone" type="tel" inputMode="tel" />
          <Field label="E-post" name="email" type="email" className="sm:col-span-2" />
        </div>
      </Card>

      <Card title="Adress och jobb">
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem_1fr]">
          <Field label="Gatuadress" name="street" />
          <Field label="Postnummer" name="postalCode" inputMode="numeric" />
          <Field label="Ort" name="city" />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="propertyType" className="label">
              Bostad
            </label>
            <select id="propertyType" name="propertyType" value={propertyType} onChange={(e) => setPropertyType(e.target.value as PropertyType)} className="field">
              <option value="house">Villa/radhus</option>
              <option value="apartment">Lägenhet</option>
            </select>
          </div>
          <Field label="Antal fönster" name="windowCount" type="number" inputMode="numeric" min={1} />
          <div>
            <label htmlFor="cleaningSides" className="label">
              Sidor
            </label>
            <select id="cleaningSides" name="cleaningSides" defaultValue="all" className="field">
              {(Object.keys(SIDES_LABEL) as (keyof typeof SIDES_LABEL)[]).map((k) => (
                <option key={k} value={k}>
                  {SIDES_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label className="mt-4 flex items-center gap-3 text-sm">
          <input type="checkbox" name="hasSprojs" className="size-5 accent-accent" /> Spröjs
        </label>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="accessInfo" className="label">
              Portkod / info om tillträde (valfritt)
            </label>
            <input id="accessInfo" name="accessInfo" className="field" />
          </div>
          <div>
            <label htmlFor="message" className="label">
              Meddelande till putsaren (valfritt)
            </label>
            <input id="message" name="message" className="field" />
          </div>
        </div>
      </Card>

      <Card title="Bokning och pris">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="cleanerId" className="label">
              Putsare
            </label>
            <select id="cleanerId" name="cleanerId" required defaultValue="" className="field">
              <option value="" disabled>
                Välj putsare
              </option>
              {cleaners.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
          </div>
          <Field label="Datum" name="date" type="date" />
          <Field label="Starttid" name="time" type="time" step={900} />
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="cleanerPrice" className="label">
              Putsarens pris exkl. moms (kr)
            </label>
            <input id="cleanerPrice" name="cleanerPrice" required inputMode="numeric" value={cleanerPrice} onChange={(e) => setCleanerPrice(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="customerPays" className="label">
              Kunden betalar {paysLabel} (kr)
            </label>
            <input
              id="customerPays"
              name="customerPays"
              inputMode="numeric"
              value={customerPays}
              onChange={(e) => setCustomerPays(e.target.value)}
              placeholder={suggestion ? String(suggestion.customerPaysOre / 100) : ''}
              className="field"
            />
            <p className="hint">Det pris kunden har fått. Lämnar du tomt används din vanliga formel.</p>
          </div>
        </div>
        <div className="mt-4 rounded-tile bg-slate-50 p-3 text-sm">
          {price ? (
            <>
              <p>
                Kunden betalar <strong className="text-base">{formatKr(price.customerPaysOre)}</strong> {paysLabel}
                {useRut && <span className="text-slate-500"> ({formatKr(price.totalInclVatOre)} inkl. moms)</span>}
                {agreedOre === null && <span className="text-slate-500"> – enligt formeln</span>}
              </p>
              <p className="text-slate-600">Din marginal {formatKr(price.markupOre)} exkl. moms</p>
            </>
          ) : bidOre && agreedOre !== null ? (
            <p className="text-red-700">Kundpriset täcker inte putsarens pris.</p>
          ) : (
            <p className="text-slate-500">Ange putsarens pris så räknas kundpris och marginal fram.</p>
          )}
        </div>
      </Card>

      <Card title="RUT-avdrag">
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" name="useRut" checked={useRut} onChange={(e) => setUseRut(e.target.checked)} className="size-5 accent-accent" />
          Kunden använder RUT-avdrag
        </label>
        {useRut && (
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="pnr1" className="label">
                Personnummer
              </label>
              <input id="pnr1" name="pnr1" required inputMode="numeric" autoComplete="off" placeholder="ÅÅÅÅMMDD-XXXX" className="field" />
              <p className="hint">Behövs för RUT-ansökan. Sparas krypterat.</p>
            </div>
            <label className="flex items-center gap-3 text-sm">
              <input type="checkbox" name="split" checked={split} onChange={(e) => setSplit(e.target.checked)} className="size-5 accent-accent" />
              Avdraget delas med en person till i hushållet
            </label>
            {split && (
              <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
                <div>
                  <label htmlFor="pnr2" className="label">
                    Personnummer, person 2
                  </label>
                  <input id="pnr2" name="pnr2" required inputMode="numeric" autoComplete="off" placeholder="ÅÅÅÅMMDD-XXXX" className="field" />
                </div>
                <div>
                  <label htmlFor="share2" className="label">
                    Andel person 2
                  </label>
                  <select id="share2" name="share2" defaultValue="50" className="field">
                    {[10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90].map((p) => (
                      <option key={p} value={p}>
                        {p} %
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card title="Utskick">
        <p className="text-sm text-slate-700">Putsaren får SMS och mejl med kundens uppgifter direkt, och påminnelser som vanligt.</p>
        <label className="mt-3 flex items-start gap-3 text-sm">
          <input type="checkbox" name="notifyCustomer" className="mt-0.5 size-5 accent-accent" />
          <span>
            Skicka bokningsbekräftelse och påminnelse till kunden
            <span className="block text-slate-500">Annars får kunden sitt första SMS (tack) när jobbet är klarmarkerat.</span>
          </span>
        </label>
      </Card>

      <SubmitButton>Lägg in bokningen</SubmitButton>
    </ActionForm>
  );
}

function Field({
  label,
  name,
  className,
  ...props
}: { label: string; name: string; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={className}>
      <label htmlFor={name} className="label">
        {label}
      </label>
      <input id={name} name={name} required className="field" {...props} />
    </div>
  );
}
