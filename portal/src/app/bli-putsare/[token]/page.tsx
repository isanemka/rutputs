import type { Metadata } from 'next';
import { ActionForm, SubmitButton } from '@/components/forms';
import { InvoiceInstructions } from '@/components/InvoiceInstructions';
import { Card, Notice, PageShell, PublicHeader } from '@/components/ui';
import { getDb } from '@/db';
import { AREA_REGIONS, getInviteByToken } from '@/lib/cleaners';
import { getSettings } from '@/lib/settings';
import { formatPhone } from '@/lib/validation';
import { onboardingAction } from '../actions';

export const metadata: Metadata = { title: 'Bli putsare', referrer: 'no-referrer' };

function Field({ name, label, type = 'text', required = true, hint, autoComplete, defaultValue, inputMode }: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  hint?: string;
  autoComplete?: string;
  defaultValue?: string | null;
  inputMode?: 'numeric' | 'tel' | 'email' | 'text';
}) {
  return (
    <div>
      <label htmlFor={name} className="label">
        {label}
        {required ? '' : ' (valfritt)'}
      </label>
      <input id={name} name={name} type={type} required={required} autoComplete={autoComplete} defaultValue={defaultValue ?? undefined} inputMode={inputMode} className="field" />
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

function Check({ name, value, children, required = false }: { name: string; value?: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label className="flex items-start gap-3 text-sm text-slate-800">
      <input type="checkbox" name={name} value={value} required={required} className="mt-0.5 size-5 shrink-0 accent-accent" />
      <span>{children}</span>
    </label>
  );
}

export default async function OnboardingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const found = await getInviteByToken(db, token);
  const settings = await getSettings(db);

  if (!found || found.state === 'revoked' || found.state === 'expired') {
    return (
      <>
        <PublicHeader />
        <PageShell>
          <Notice tone="error" title="Inbjudan gäller inte längre">
            Be Rutputs om en ny länk.
          </Notice>
        </PageShell>
      </>
    );
  }

  if (found.state === 'used') {
    return (
      <>
        <PublicHeader subtitle="Bli putsare" />
        <PageShell>
          <div className="space-y-4">
            <h1 className="text-3xl font-medium text-slate-700">Tack, dina uppgifter är mottagna!</h1>
            <Notice tone="success">
              Vi går igenom uppgifterna och kontrollerar F-skatten. Du får ett SMS när du är godkänd och kan börja få förfrågningar.
            </Notice>
            <Card title="Så fakturerar du Rutputs">
              <InvoiceInstructions company={settings.company} />
            </Card>
          </div>
        </PageShell>
      </>
    );
  }

  const { invite } = found;

  return (
    <>
      <PublicHeader subtitle="Bli putsare" />
      <PageShell>
        <div className="space-y-4">
          <div>
            <span className="kicker">Underleverantör</span>
            <h1 className="text-3xl font-medium text-slate-700">Bli putsare hos Rutputs</h1>
            <p className="mt-2 text-slate-600">
              Du får förfrågningar via SMS från kunder i ditt område. Du lämnar pris exkl. moms och några tider som passar. Rutputs sköter kunden,
              faktureringen och RUT-avdraget – du fakturerar oss när jobbet är gjort.
            </p>
          </div>

          <ActionForm action={onboardingAction} className="space-y-4">
            <input type="hidden" name="token" value={token} />

            <Card title="Företag">
              <div className="space-y-3">
                <Field name="companyName" label="Företagsnamn" autoComplete="organization" />
                <Field name="orgNr" label="Organisationsnummer" inputMode="numeric" hint="Har du enskild firma anger du ditt personnummer." />
                <Check name="fSkatt" required>
                  Företaget har <strong>F-skatt</strong>. Vi kontrollerar det hos Skatteverket.
                </Check>
                <Field name="street" label="Gatuadress" autoComplete="street-address" />
                <div className="grid grid-cols-[8rem_1fr] gap-3">
                  <Field name="postalCode" label="Postnummer" inputMode="numeric" autoComplete="postal-code" />
                  <Field name="city" label="Ort" autoComplete="address-level2" />
                </div>
              </div>
            </Card>

            <Card title="Kontaktperson">
              <div className="space-y-3">
                <Field name="contactName" label="Namn" autoComplete="name" defaultValue={invite.name} />
                <Field name="phone" label="Mobilnummer" type="tel" inputMode="tel" autoComplete="tel" defaultValue={invite.phone ? formatPhone(invite.phone) : null} hint="Förfrågningar och påminnelser kommer hit via SMS. Du loggar också in med det." />
                <Field name="email" label="E-post" type="email" inputMode="email" autoComplete="email" defaultValue={invite.email} />
              </div>
            </Card>

            <Card title="Områden">
              <div className="space-y-3">
                {AREA_REGIONS.map((region) => (
                  <fieldset key={region.name} className="space-y-3">
                    <legend className="mb-2 font-medium text-slate-700">{region.name}</legend>
                    <Check name={region.allValue ? 'area' : 'allAreas'} value={region.allValue ?? undefined}>
                      Jag tar jobb i {region.allLabel.replace('Hela', 'hela')}
                    </Check>
                    <p className="text-sm text-slate-600">Eller välj områden (efter postnummer):</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {region.areas.map((a) => (
                        <label key={a.prefix} className="tile flex items-start gap-3 px-3 py-2 text-sm transition has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                          <input type="checkbox" name="area" value={a.prefix} className="mt-0.5 size-5 shrink-0 accent-accent" />
                          <span>
                            <span className="font-mono font-semibold">{a.prefix.length === 2 ? `${a.prefix}x xx` : `${a.prefix} xx`}</span> {a.label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <Field name="extraPrefixes" label="Fler postnummer" required={false} hint="T.ex. 186, 761 – början av postnumret, kommaseparerat." />
              </div>
            </Card>

            <Card title="Vad du kan">
              <div className="space-y-2">
                <Check name="sprojs">Spröjsade fönster</Check>
                <Check name="balcony">Inglasade balkonger</Check>
                <Check name="highWindows">Höga fönster (stege/teleskop)</Check>
              </div>
            </Card>

            <Card title="Försäkring">
              <div className="space-y-3">
                <Field name="insuranceCompany" label="Försäkringsbolag" />
                <Check name="insurance" required>
                  Företaget har en ansvarsförsäkring som täcker skador hos kund.
                </Check>
              </div>
            </Card>

            <Card title="Avtal">
              <div className="space-y-4">
                <div>
                  <p className="mb-1 text-sm font-medium text-slate-800">Underleverantörsavtal</p>
                  <div className="max-h-48 overflow-y-auto whitespace-pre-line rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    {settings.terms.cleanerAgreement}
                  </div>
                </div>
                <Check name="agreement" required>
                  Jag godkänner underleverantörsavtalet.
                </Check>
                <div>
                  <p className="mb-1 text-sm font-medium text-slate-800">Personuppgiftsbiträdesavtal</p>
                  <div className="max-h-48 overflow-y-auto whitespace-pre-line rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                    {settings.terms.dataProcessingAgreement}
                  </div>
                </div>
                <Check name="dpa" required>
                  Jag godkänner personuppgiftsbiträdesavtalet.
                </Check>
              </div>
            </Card>

            <Card title="Så fakturerar du Rutputs">
              <InvoiceInstructions company={settings.company} />
            </Card>

            <SubmitButton className="w-full py-3 text-base">Skicka in</SubmitButton>
          </ActionForm>
        </div>
      </PageShell>
    </>
  );
}
