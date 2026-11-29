import type { CompanySettings } from '@/lib/settings';
import { Facts } from './ui';

export function InvoiceInstructions({ company }: { company: CompanySettings }) {
  return (
    <div className="space-y-3">
      <Facts
        items={[
          ['Fakturamottagare', company.legalName],
          ...(company.orgNr ? ([['Org.nr', company.orgNr]] as [string, string][]) : []),
          ...(company.invoiceAddress ? ([['Adress', company.invoiceAddress]] as [string, string][]) : []),
          ['Skicka till', company.invoiceEmail],
          ['Betalningsvillkor', `${company.paymentTermsDays} dagar`],
        ]}
      />
      <p className="whitespace-pre-line text-sm text-slate-700">{company.invoiceInstructions}</p>
    </div>
  );
}
