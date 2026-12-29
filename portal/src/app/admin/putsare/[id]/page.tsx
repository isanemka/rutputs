import { desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, Facts, INVITATION_STATUS_LABEL, Notice, PageShell, Pill, StatusBadge } from '@/components/ui';
import { getDb } from '@/db';
import { bids, cleaners, jobInvitations, jobs, properties } from '@/db/schema';
import { AREA_REGIONS, areaText, coversAllOrebro, extraPrefixes } from '@/lib/cleaners';
import { formatKr } from '@/lib/money';
import { formatDate, formatDateTime } from '@/lib/time';
import { jobRef } from '@/lib/urls';
import { formatPhone } from '@/lib/validation';
import { cleanerStatusAction, updateCleanerAction } from '../../actions';

export const metadata: Metadata = { title: 'Putsare' };

export default async function CleanerAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const [c] = await db.select().from(cleaners).where(eq(cleaners.id, Number(id) || 0));
  if (!c) notFound();

  const history = await db
    .select({ inv: jobInvitations, job: jobs, property: properties, bid: bids })
    .from(jobInvitations)
    .innerJoin(jobs, eq(jobs.id, jobInvitations.jobId))
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .leftJoin(bids, eq(bids.invitationId, jobInvitations.id))
    .where(eq(jobInvitations.cleanerId, c.id))
    .orderBy(desc(jobs.createdAt))
    .limit(50);

  const allOrebro = coversAllOrebro(c);

  return (
    <PageShell wide>
      <Link href="/admin/putsare" className="link mb-4 inline-block text-sm">
        ← Alla putsare
      </Link>
      <h1 className="mb-5 text-3xl font-medium text-slate-700">{c.companyName}</h1>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card title="Uppgifter">
            <Facts
              items={[
                ['Org.nr', c.orgNr],
                ['F-skatt', c.fSkattVerifiedAt ? `Kontrollerad ${formatDate(c.fSkattVerifiedAt)}` : 'Uppgiven, inte kontrollerad'],
                ['Kontakt', c.contactName],
                [
                  'Mobil',
                  <a key="t" href={`tel:${c.phone}`} className="link">
                    {formatPhone(c.phone)}
                  </a>,
                ],
                ['E-post', c.email],
                ['Adress', [c.street, [c.postalCode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')],
                ['Försäkring', c.insuranceCompany ?? '–'],
                ['Avtal godkända', c.termsAcceptedAt ? `${formatDateTime(c.termsAcceptedAt)} (version ${c.termsVersion})` : '–'],
                ['Områden', areaText(c)],
                [
                  'Kan',
                  [c.services.sprojs && 'spröjs', c.services.balcony && 'inglasade balkonger', c.services.highWindows && 'höga fönster'].filter(Boolean).join(', ') ||
                    '–',
                ],
              ]}
            />
          </Card>

          <Card title="Status">
            {c.status === 'pending' && (
              <div className="mb-3">
                <Notice tone="warning">
                  Kontrollera F-skatten på{' '}
                  <a href="https://www.skatteverket.se/foretag/skatterochavdrag/kontrolleraf-skattochmomsregistrering" target="_blank" rel="noopener noreferrer" className="link">
                    skatteverket.se
                  </a>{' '}
                  innan du godkänner.
                </Notice>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-3">
              {c.status !== 'active' && c.status !== 'rejected' && (
                <ActionForm action={cleanerStatusAction} className="space-y-2">
                  <input type="hidden" name="cleanerId" value={c.id} />
                  <input type="hidden" name="status" value="active" />
                  {!c.fSkattVerifiedAt && (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="fSkattVerified" required className="size-5 accent-accent" /> Jag har kontrollerat F-skatten
                    </label>
                  )}
                  <SubmitButton>{c.status === 'pending' ? 'Godkänn' : 'Aktivera'}</SubmitButton>
                </ActionForm>
              )}
              {c.status === 'active' && (
                <ActionForm action={cleanerStatusAction}>
                  <input type="hidden" name="cleanerId" value={c.id} />
                  <input type="hidden" name="status" value="paused" />
                  <SubmitButton variant="secondary">Pausa</SubmitButton>
                </ActionForm>
              )}
              {c.status === 'pending' && (
                <ActionForm action={cleanerStatusAction} confirm="Avvisa putsaren?">
                  <input type="hidden" name="cleanerId" value={c.id} />
                  <input type="hidden" name="status" value="rejected" />
                  <SubmitButton variant="danger">Avvisa</SubmitButton>
                </ActionForm>
              )}
              {c.status === 'active' && <Pill tone="green">Aktiv – får förfrågningar</Pill>}
            </div>
          </Card>

          <Card title="Områden och tjänster">
            <ActionForm action={updateCleanerAction} className="space-y-3">
              <input type="hidden" name="cleanerId" value={c.id} />
              {AREA_REGIONS.map((region) => {
                const all = region.allValue ? allOrebro : c.coversAllAreas;
                return (
                  <fieldset key={region.name} className="space-y-2">
                    <legend className="mb-1 text-sm font-medium text-slate-700">{region.name}</legend>
                    <label className="flex items-center gap-3 text-sm">
                      <input type="checkbox" name={region.allValue ? 'area' : 'allAreas'} value={region.allValue ?? 'on'} defaultChecked={all} className="size-5 accent-accent" /> {region.allLabel}
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {region.areas.map((a) => (
                        <label key={a.prefix} className="flex items-start gap-2 text-sm">
                          <input type="checkbox" name="area" value={a.prefix} defaultChecked={!all && c.postalPrefixes.includes(a.prefix)} className="mt-0.5 size-5 shrink-0 accent-accent" />
                          <span>
                            <span className="font-mono">{a.prefix}</span> {a.label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
              <div>
                <label htmlFor="extraPrefixes" className="label">
                  Fler postnummerprefix
                </label>
                <input id="extraPrefixes" name="extraPrefixes" defaultValue={extraPrefixes(c).join(', ')} className="field" />
              </div>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="sprojs" defaultChecked={c.services.sprojs} className="size-5 accent-accent" /> Spröjs
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="balcony" defaultChecked={c.services.balcony} className="size-5 accent-accent" /> Inglasade balkonger
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" name="highWindows" defaultChecked={c.services.highWindows} className="size-5 accent-accent" /> Höga fönster
                </label>
              </div>
              <div>
                <label htmlFor="notes" className="label">
                  Egna anteckningar
                </label>
                <textarea id="notes" name="notes" rows={3} defaultValue={c.notes ?? ''} className="field" />
              </div>
              <SubmitButton variant="dark">Spara</SubmitButton>
            </ActionForm>
          </Card>
        </div>

        <Card title="Förfrågningar och jobb">
          {history.length ? (
            <ul className="divide-y divide-slate-100 text-sm">
              {history.map(({ inv, job, property, bid }) => (
                <li key={inv.id} className="flex flex-wrap items-center gap-2 py-2">
                  <Link href={`/admin/jobb/${job.id}`} className="font-mono text-slate-500 hover:underline">
                    {jobRef(job.id)}
                  </Link>
                  <span className="flex-1">
                    {property.city}, {job.windowCount} fönster
                  </span>
                  {bid && <span>{formatKr(bid.priceExVatOre)}</span>}
                  <Pill tone={inv.status === 'won' ? 'green' : inv.status === 'declined' ? 'red' : 'slate'}>{INVITATION_STATUS_LABEL[inv.status]}</Pill>
                  <StatusBadge status={job.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">Inga förfrågningar ännu.</p>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
