'use client';

import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/forms';
import { formatKr, parseKronor } from '@/lib/money';
import type { PropertyType } from '@/db/schema';
import { customerPrice, rangeCheck, rangeText, siteMinOre, type PricingSettings } from '@/lib/pricing';
import { sendOfferAction } from '../../actions';

/** Pålägg med direkt förhandsvisning av kundpris och marginal. */
export function OfferForm({
  jobId,
  bidId,
  bidOre,
  suggestedMarkupOre,
  pricing,
  propertyType,
  label,
}: {
  jobId: number;
  bidId: number;
  bidOre: number;
  suggestedMarkupOre: number;
  pricing: PricingSettings;
  propertyType: PropertyType;
  label: string;
}) {
  // Behåll ören: ett sparat pålägg på 877,90 kr får inte bli 878 kr, då ändras kundpriset när offerten skickas om.
  const [markup, setMarkup] = useState(
    suggestedMarkupOre % 100 === 0 ? String(suggestedMarkupOre / 100) : (suggestedMarkupOre / 100).toFixed(2).replace('.', ',')
  );
  const markupOre = parseKronor(markup);
  const price = markupOre !== null ? customerPrice(bidOre, markupOre, pricing, true, siteMinOre(propertyType, pricing)) : null;
  const range = price ? rangeCheck(price.customerPaysOre, propertyType, pricing) : null;

  return (
    <ActionForm action={sendOfferAction} className="mt-3 rounded-tile bg-slate-50 p-3">
      <input type="hidden" name="jobId" value={jobId} />
      <input type="hidden" name="bidId" value={bidId} />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32">
          <label className="label" htmlFor={`markup-${bidId}`}>
            Pålägg (kr)
          </label>
          <input id={`markup-${bidId}`} name="markup" inputMode="numeric" value={markup} onChange={(e) => setMarkup(e.target.value)} className="field" />
        </div>
        <div className="min-w-0 flex-1 text-sm">
          {price ? (
            <>
              <p>
                Kunden betalar <strong className="text-base">{formatKr(price.customerPaysOre)}</strong> efter RUT
                <span className="text-slate-500"> ({formatKr(price.totalInclVatOre)} inkl. moms)</span>
              </p>
              <p className="text-slate-600">
                Din marginal {formatKr(price.markupOre)} exkl. moms
                {price.raisedToMinimum ? '' : price.markupOre !== markupOre ? ' (efter avrundning)' : ''}
              </p>
              {price.raisedToMinimum ? (
                <p className="text-sky-800">Höjt till hemsidans lägsta pris ({formatKr(price.customerPaysOre)}) – pålägget blir högre än formeln.</p>
              ) : range && (
                <p className={range.status === 'above' ? 'font-medium text-red-700' : range.status === 'below' ? 'text-sky-800' : 'text-green-700'}>
                  {rangeText(range)}
                </p>
              )}
            </>
          ) : (
            <p className="text-red-700">Ange pålägget i kronor</p>
          )}
        </div>
        <SubmitButton>{label}</SubmitButton>
      </div>
    </ActionForm>
  );
}
