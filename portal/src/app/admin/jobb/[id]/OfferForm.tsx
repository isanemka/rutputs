'use client';

import { useState } from 'react';
import { ActionForm, SubmitButton } from '@/components/forms';
import { formatKr, parseKronor } from '@/lib/money';
import { customerPrice, type PricingSettings } from '@/lib/pricing';
import { sendOfferAction } from '../../actions';

/** Pålägg med direkt förhandsvisning av kundpris och marginal. */
export function OfferForm({
  jobId,
  bidId,
  bidOre,
  suggestedMarkupOre,
  pricing,
  label,
}: {
  jobId: number;
  bidId: number;
  bidOre: number;
  suggestedMarkupOre: number;
  pricing: PricingSettings;
  label: string;
}) {
  const [markup, setMarkup] = useState(String(Math.round(suggestedMarkupOre / 100)));
  const markupOre = parseKronor(markup);
  const price = markupOre !== null ? customerPrice(bidOre, markupOre, pricing) : null;

  return (
    <ActionForm action={sendOfferAction} className="mt-3 rounded-lg bg-slate-50 p-3">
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
                {price.markupOre !== markupOre ? ' (efter avrundning)' : ''}
              </p>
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
