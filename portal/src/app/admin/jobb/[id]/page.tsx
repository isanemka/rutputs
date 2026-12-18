import type { Metadata } from 'next';
import Link from 'next/link';
import { describeAttribution } from '@/lib/attribution';
import { notFound } from 'next/navigation';
import { ActionForm, SubmitButton } from '@/components/forms';
import { MapCard } from '@/components/MapCard';
import { Card, EmptyState, Facts, INVITATION_STATUS_LABEL, Notice, PageShell, Pill, StatusBadge } from '@/components/ui';
import { getDb } from '@/db';
import { getJobDetail } from '@/lib/admin-queries';
import { decryptPii } from '@/lib/crypto';
import { postalCodeMatches } from '@/lib/validation';
import { ensureFreshGeocode, mapViews } from '@/lib/maps';
import { formatKr } from '@/lib/money';
import { FlowError } from '@/lib/notify';
import { bidLevel, customerPrice, perWindowOre, rangeCheck, rangeText, sidesLabel, siteMinOre, suggestedMarkupOre } from '@/lib/pricing';
import { getSettings } from '@/lib/settings';
import { propertyLabel } from '@/lib/templates';
import { formatDate, formatDateTime, formatSlot } from '@/lib/time';
import { invitationLink, jobRef, offerLink } from '@/lib/urls';
import { formatPhone } from '@/lib/validation';
import {
  adminMarkDoneAction,
  adminStepAction,
  cancelJobAction,
  inviteMoreAction,
  remindAction,
  retryMessageAction,
  withdrawOfferAction,
} from '../../actions';
import { OfferForm } from './OfferForm';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `Jobb #${(await params).id}` };
}

const RANGE_TONE = { within: 'green', above: 'red', below: 'sky' } as const;
/** Kr/fönster mot riktpriset: färg först när budet ligger klart högt. */
const LEVEL_TEXT = { good: '', low: '', high: 'font-medium text-amber-700', very_high: 'font-semibold text-red-700' } as const;

function safeDecrypt(value: string) {
  try {
    const pnr = decryptPii(value);
    return pnr.length === 12 ? `${pnr.slice(0, 8)}-${pnr.slice(8)}` : pnr;
  } catch {
    return 'Kunde inte dekrypteras';
  }
}

export default async function AdminJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  let detail;
  try {
    detail = await getJobDetail(db, Number(id) || 0);
  } catch (error) {
    if (error instanceof FlowError) notFound();
    throw error;
  }
  const settings = await getSettings(db);
  const { job, customer, invitations, bids, events, messages, activeCleaners, previousJobs, lastCountedAtAddress: lastCounted } = detail;
  const property = await ensureFreshGeocode(db, detail.property);
  const now = new Date();
  const address = `${property.street}, ${property.postalCode} ${property.city}`;
  const canChooseBid = ['awaiting_bids', 'offer_sent', 'needs_new_times'].includes(job.status);
  const chosen = bids.find((b) => b.bid.id === job.chosenBidId) ?? null;
  const notInvited = activeCleaners.filter((c) => !invitations.some((i) => i.cleaner.id === c.id));
  const link = offerLink(job);
  const winnerInvitation = invitations.find((i) => i.inv.status === 'won') ?? null;
  // Kundens uppgift, och vad en putsare räknade (det här jobbet eller senast i bostaden).
  const windowsText = job.countedWindowCount
    ? `${job.windowCount} st enligt kunden, ${job.countedWindowCount} enligt putsaren`
    : lastCounted
      ? `${job.windowCount} st enligt kunden. Förra gången räknade putsaren ${lastCounted.countedWindowCount} (${jobRef(lastCounted.id)}).`
      : `${job.windowCount} st`;

  const timeline = [
    ...events.map((e) => ({ at: e.createdAt, key: `e${e.id}`, node: <span>{e.message}</span> })),
    ...messages.map((m) => ({
      at: m.createdAt,
      key: `m${m.id}`,
      node: (
        <details>
          <summary className="cursor-pointer">
            {m.channel === 'sms' ? 'SMS' : 'Mejl'} till {m.channel === 'sms' ? formatPhone(m.recipient) : m.recipient}{' '}
            <Pill tone={m.status === 'sent' ? 'green' : m.status === 'failed' ? 'red' : 'slate'}>
              {m.status === 'sent' ? 'skickat' : m.status === 'failed' ? 'misslyckades' : m.status === 'queued' ? `köat till ${formatDateTime(m.sendAfter)}` : m.status}
            </Pill>
          </summary>
          <p className="mt-1 whitespace-pre-line rounded bg-slate-50 p-2 text-slate-700">{m.body}</p>
          {m.error && <p className="mt-1 text-red-700">{m.error}</p>}
          {m.status === 'failed' && (
            <ActionForm action={retryMessageAction} className="mt-1">
              <input type="hidden" name="messageId" value={m.id} />
              <SubmitButton variant="secondary" className="px-2 py-1 text-xs">
                Försök igen
              </SubmitButton>
            </ActionForm>
          )}
        </details>
      ),
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  return (
    <PageShell wide>
      <Link href="/admin" className="link mb-4 inline-block text-sm">
        ← Alla jobb
      </Link>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-medium text-slate-700">
          {jobRef(job.id)} · {customer.name}
        </h1>
        <StatusBadge status={job.status} />
        <span className="text-sm text-slate-500">Inkom {formatDateTime(job.createdAt)}</span>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-5">
          {job.status === 'needs_new_times' && (
            <Notice tone="warning" title="Kunden hittade ingen tid">
              {job.noTimeFitsComment ? `"${job.noTimeFitsComment}" – ` : ''}Putsaren har fått SMS och ombetts föreslå nya tider. När de gör det skickas en ny offert
              automatiskt.
            </Notice>
          )}

          {/* Bud */}
          <Card
            title={`Bud (${bids.filter((b) => b.bid.status !== 'withdrawn').length})`}
            actions={
              <span className="text-sm text-slate-500">
                Hemsidans pris {formatKr(settings.pricing.siteRanges[property.propertyType].minOre)}–
                {formatKr(settings.pricing.siteRanges[property.propertyType].maxOre)} efter RUT · riktpris {formatKr(job.riktprisOre)} exkl. moms
              </span>
            }
          >
            {bids.length === 0 ? (
              <EmptyState>
                Inga bud ännu.{job.bidDeadline ? ` Budtiden går ut ${formatDateTime(job.bidDeadline)}.` : ''}
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {bids.map(({ bid, slots, cleaner }) => {
                  const level = bidLevel(bid.priceExVatOre, job.riktprisOre);
                  const suggested = suggestedMarkupOre(bid.priceExVatOre, settings.pricing);
                  const isChosen = bid.id === job.chosenBidId;
                  const minOre = siteMinOre(property.propertyType, settings.pricing);
                  const preview = customerPrice(bid.priceExVatOre, suggested, settings.pricing, true, minOre);
                  const customerPays = isChosen && job.customerPaysOre !== null && job.useRut ? job.customerPaysOre : preview.customerPaysOre;
                  const raised = !(isChosen && job.customerPaysOre !== null) && preview.raisedToMinimum;
                  const range = rangeCheck(customerPays, property.propertyType, settings.pricing);
                  const futureSlots = slots.filter((s) => s.startsAt > now);
                  return (
                    <li key={bid.id} className={`rounded-tile border p-4 ${isChosen ? 'border-accent bg-accent-soft/40' : 'border-slate-200 bg-white/70'}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{cleaner?.companyName ?? 'Putsare'}</span>
                        {isChosen && <Pill tone="sky">Vald</Pill>}
                        {bid.status !== 'active' && <Pill>{bid.status === 'accepted' ? 'Bokad' : bid.status === 'rejected' ? 'Ej vald' : 'Tillbakadragen'}</Pill>}
                        <span className="ml-auto text-lg font-semibold">{formatKr(bid.priceExVatOre)}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                        <span>
                          Kunden betalar <strong className="text-slate-900">{formatKr(customerPays)}</strong> efter RUT
                        </span>
                        <Pill tone={raised ? 'sky' : RANGE_TONE[range.status]}>{raised ? 'höjt till hemsidans lägsta pris' : rangeText(range, true)}</Pill>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        <span className={LEVEL_TEXT[level.level]}>
                          {formatKr(perWindowOre(bid.priceExVatOre, job.windowCount))}/fönster ({level.deviationPercent >= 0 ? '+' : ''}
                          {level.deviationPercent} % mot riktpris)
                        </span>{' '}
                        · lämnat {formatDateTime(bid.createdAt)}
                      </p>
                      <p className="mt-2 text-sm text-slate-700">
                        Tider: {slots.map((s) => (s.startsAt > now ? formatSlot(s.startsAt) : `${formatSlot(s.startsAt)} (passerad)`)).join(', ')}
                      </p>
                      {bid.comment && <p className="mt-1 text-sm italic text-slate-600">"{bid.comment}"</p>}
                      {canChooseBid && bid.status === 'active' && futureSlots.length > 0 && job.status !== 'needs_new_times' && (
                        <OfferForm
                          jobId={job.id}
                          bidId={bid.id}
                          bidOre={bid.priceExVatOre}
                          suggestedMarkupOre={isChosen && job.markupOre !== null ? job.markupOre : suggested}
                          pricing={settings.pricing}
                          propertyType={property.propertyType}
                          label={isChosen ? 'Skicka om offert' : job.status === 'offer_sent' ? 'Byt till detta bud' : 'Skicka offert'}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Offert */}
          {['offer_sent', 'needs_new_times'].includes(job.status) && chosen && (
            <Card title="Offert till kunden">
              <Facts
                items={[
                  ['Kunden betalar', `${formatKr(job.customerPaysOre)} efter RUT (${formatKr(job.totalInclVatOre)} inkl. moms)`],
                  ['Putsare', `${chosen.cleaner?.companyName} – ${formatKr(chosen.bid.priceExVatOre)} exkl. moms`],
                  ['Din marginal', `${formatKr(job.markupOre)} exkl. moms`],
                  ['Skickad', job.offerSentAt ? formatDateTime(job.offerSentAt) : '–'],
                  ['Gäller till', job.offerExpiresAt ? formatDateTime(job.offerExpiresAt) : '–'],
                  [
                    'Kundens länk',
                    link ? (
                      <a key="l" href={link} target="_blank" rel="noopener noreferrer" className="link break-all">
                        Öppna offertsidan
                      </a>
                    ) : (
                      '–'
                    ),
                  ],
                ]}
              />
              <ActionForm action={withdrawOfferAction} className="mt-4" confirm="Dra tillbaka offerten? Kunden kan då inte längre boka via länken.">
                <input type="hidden" name="jobId" value={job.id} />
                <SubmitButton variant="secondary">Dra tillbaka offert</SubmitButton>
              </ActionForm>
            </Card>
          )}

          {/* Bokning */}
          {['booked', 'done', 'invoiced', 'closed'].includes(job.status) && chosen && (
            <Card title="Bokning">
              <Facts
                items={[
                  ['Tid', job.scheduledStart ? formatSlot(job.scheduledStart) : '–'],
                  ['Putsare', `${chosen.cleaner?.companyName}, ${chosen.cleaner ? formatPhone(chosen.cleaner.phone) : ''}`],
                  ['Bekräftad', job.confirmedAt ? formatDateTime(job.confirmedAt) : '–'],
                  ...(job.accessInfo ? ([['Portkod / info', job.accessInfo]] as [string, string][]) : []),
                  ...(job.quietCustomer && job.status === 'booked'
                    ? ([['Kundutskick', 'Inga förrän jobbet är utfört (inlagt manuellt)']] as [string, string][])
                    : []),
                  ...(job.completedAt
                    ? ([
                        [
                          'Utförd',
                          `${formatDateTime(job.completedAt)}, ${((job.workedMinutes ?? 0) / 60).toLocaleString('sv-SE')} h${job.countedWindowCount ? `, ${job.countedWindowCount} fönster` : ''}`,
                        ],
                      ] as [string, string][])
                    : []),
                  ...(job.completionNote ? ([['Putsarens notering', job.completionNote]] as [string, string][]) : []),
                  ...(winnerInvitation
                    ? ([
                        [
                          'Putsarens länk',
                          <a key="w" href={invitationLink(winnerInvitation.inv)} target="_blank" rel="noopener noreferrer" className="link">
                            Öppna putsarens sida
                          </a>,
                        ],
                      ] as [string, React.ReactNode][])
                    : []),
                ]}
              />
              {job.status === 'booked' && (
                <details className="mt-4 border-t border-slate-100 pt-3">
                  <summary className="cursor-pointer text-sm font-medium text-slate-700">Markera som utförd åt putsaren</summary>
                  <ActionForm action={adminMarkDoneAction} className="mt-3 flex flex-wrap items-end gap-3">
                    <input type="hidden" name="jobId" value={job.id} />
                    <div className="w-28">
                      <label className="label" htmlFor="hours">
                        Timmar
                      </label>
                      <input id="hours" name="hours" inputMode="decimal" required className="field" placeholder="2,5" />
                    </div>
                    <div className="w-28">
                      <label className="label" htmlFor="windows">
                        Fönster
                      </label>
                      <input id="windows" name="windows" type="number" inputMode="numeric" min={1} className="field" placeholder={String(job.windowCount)} />
                    </div>
                    <SubmitButton variant="dark">Markera utförd</SubmitButton>
                  </ActionForm>
                </details>
              )}
            </Card>
          )}

          {/* Fakturaunderlag */}
          {['done', 'invoiced', 'closed'].includes(job.status) && chosen && (
            <Card title="Fakturaunderlag (Fortnox)">
              {(() => {
                const cleanerInvoice = customerPrice(chosen.bid.priceExVatOre, 0, { roundCustomerPriceToOre: 0 }, false);
                return (
                  <div className="space-y-4">
                    <Facts
                      items={[
                        ['Kund', `${customer.name}, ${customer.email}, ${formatPhone(customer.phone)}`],
                        ['Adress', address],
                        ['Utfört', `${job.completedAt ? formatDate(job.completedAt) : '–'}, ${((job.workedMinutes ?? 0) / 60).toLocaleString('sv-SE')} timmar`],
                        [
                          'Tjänst',
                          `Fönsterputs ${job.windowCount} fönster – ${sidesLabel(job.cleaningSides)}${job.hasSprojs ? ', spröjs' : ''}${
                            job.countedWindowCount && job.countedWindowCount !== job.windowCount ? ` (putsaren räknade ${job.countedWindowCount})` : ''
                          }`,
                        ],
                        ['Arbetskostnad exkl. moms', formatKr(job.totalExVatOre)],
                        ['Moms 25 %', formatKr((job.totalInclVatOre ?? 0) - (job.totalExVatOre ?? 0))],
                        ['Totalt inkl. moms', formatKr(job.totalInclVatOre)],
                        ['RUT-avdrag', job.useRut ? formatKr(job.rutDeductionOre) : 'Inget (kunden avstod)'],
                        ['Kunden betalar', formatKr(job.customerPaysOre)],
                      ]}
                    />
                    {job.useRut && job.rutBuyers && (
                      <details className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
                        <summary className="cursor-pointer font-medium">Visa personnummer för RUT ({job.rutBuyers.length})</summary>
                        <ul className="mt-2 space-y-1 font-mono">
                          {job.rutBuyers.map((b, i) => (
                            <li key={i}>
                              {safeDecrypt(b.pnrEnc)} – {b.sharePercent} %
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    <Facts
                      items={[
                        ['Putsarens faktura', `${formatKr(chosen.bid.priceExVatOre)} + moms = ${formatKr(cleanerInvoice.totalInclVatOre)}`],
                        ['Din marginal', `${formatKr(job.markupOre)} exkl. moms`],
                        ['Putsarens faktura mottagen', job.cleanerInvoiceReceivedAt ? formatDate(job.cleanerInvoiceReceivedAt) : 'Nej'],
                      ]}
                    />
                    <div className="flex flex-wrap gap-2">
                      {job.status === 'done' && (
                        <ActionForm action={adminStepAction}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <input type="hidden" name="step" value="invoiced" />
                          <SubmitButton>Kunden är fakturerad</SubmitButton>
                        </ActionForm>
                      )}
                      {!job.cleanerInvoiceReceivedAt && (
                        <ActionForm action={adminStepAction}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <input type="hidden" name="step" value="cleaner_invoice" />
                          <SubmitButton variant="secondary">Putsarens faktura mottagen</SubmitButton>
                        </ActionForm>
                      )}
                      {job.status === 'invoiced' && (
                        <ActionForm action={adminStepAction}>
                          <input type="hidden" name="jobId" value={job.id} />
                          <input type="hidden" name="step" value="closed" />
                          <SubmitButton variant="dark">Betalt och RUT klart – avsluta</SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </div>
                );
              })()}
            </Card>
          )}

          {/* Förfrågningar */}
          <Card title="Putsare som fått förfrågan">
            {invitations.length ? (
              <ul className="divide-y divide-slate-100">
                {invitations.map(({ inv, cleaner }) => (
                  <li key={inv.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <Link href={`/admin/putsare/${cleaner.id}`} className="font-medium text-slate-900 hover:underline">
                      {cleaner.companyName}
                    </Link>
                    <Pill tone={inv.status === 'won' ? 'green' : inv.status === 'bid' ? 'sky' : inv.status === 'declined' ? 'red' : 'slate'}>
                      {INVITATION_STATUS_LABEL[inv.status]}
                    </Pill>
                    <span className="text-slate-500">
                      {inv.sentAt ? `skickad ${formatDateTime(inv.sentAt)}` : ''}
                      {inv.viewedAt ? ` · öppnad ${formatDateTime(inv.viewedAt)}` : ' · ej öppnad'}
                      {inv.declineReason ? ` · "${inv.declineReason}"` : ''}
                    </span>
                    {inv.status === 'pending' && canChooseBid && (
                      <ActionForm action={remindAction} className="ml-auto">
                        <input type="hidden" name="invitationId" value={inv.id} />
                        <SubmitButton variant="secondary" className="px-3 py-1.5 text-xs">
                          Påminn
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState>Förfrågan har inte skickats till någon putsare.</EmptyState>
            )}
            {canChooseBid || job.status === 'new' ? (
              notInvited.length > 0 && (
                <ActionForm action={inviteMoreAction} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                  <input type="hidden" name="jobId" value={job.id} />
                  <p className="text-sm font-medium text-slate-700">Skicka till fler putsare</p>
                  {notInvited.map((c) => {
                    const covers = c.coversAllAreas || postalCodeMatches(property.postalCode, c.postalPrefixes);
                    return (
                      <label key={c.id} className="flex items-center gap-3 text-sm">
                        <input type="checkbox" name="cleanerId" value={c.id} className="size-5 accent-accent" />
                        {c.companyName}
                        {!covers && <span className="text-slate-400">(utanför sitt område)</span>}
                      </label>
                    );
                  })}
                  <SubmitButton variant="dark">Skicka förfrågan</SubmitButton>
                </ActionForm>
              )
            ) : null}
          </Card>

          {/* Historik */}
          <Card title="Historik">
            <ol className="space-y-2 text-sm">
              {timeline.map((t) => (
                <li key={t.key} className="grid grid-cols-[6.5rem_1fr] gap-3">
                  <span className="text-slate-500">{formatDateTime(t.at)}</span>
                  <div className="min-w-0 break-words text-slate-800">{t.node}</div>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <aside className="space-y-5">
          <Card title="Kund">
            <Facts
              items={[
                ['Namn', customer.name],
                [
                  'Telefon',
                  <a key="t" href={`tel:${customer.phone}`} className="link">
                    {formatPhone(customer.phone)}
                  </a>,
                ],
                [
                  'E-post',
                  <a key="e" href={`mailto:${customer.email}`} className="link break-all">
                    {customer.email}
                  </a>,
                ],
                ['Adress', address],
                ['Bostad', propertyLabel(property.propertyType)],
                ['Fönster', windowsText],
                ['Sidor', sidesLabel(job.cleaningSides)],
                ['Spröjs', job.hasSprojs ? 'Ja' : 'Nej'],
                ...(job.customerMessage ? ([['Meddelande', job.customerMessage]] as [string, string][]) : []),
                ...(job.attribution ? ([['Källa', describeAttribution(job.attribution)!]] as [string, string][]) : []),
                ...(previousJobs.length
                  ? ([
                      [
                        'Tidigare jobb',
                        <span key="p" className="flex flex-wrap gap-2">
                          {previousJobs.map((p) => (
                            <Link key={p.id} href={`/admin/jobb/${p.id}`} className="link">
                              {jobRef(p.id)}
                              {p.countedWindowCount ? ` (${p.countedWindowCount} fönster${p.sameAddress ? '' : ', annan adress'})` : ''}
                            </Link>
                          ))}
                        </span>,
                      ],
                    ] as [string, React.ReactNode][])
                  : []),
              ]}
            />
          </Card>
          <MapCard views={mapViews(property)} address={address} />

          {!['closed', 'cancelled', 'invoiced'].includes(job.status) && (
            <Card>
              <details>
                <summary className="cursor-pointer text-sm font-medium text-red-700">Avboka jobbet</summary>
                <ActionForm action={cancelJobAction} className="mt-3 space-y-3" confirm="Avboka jobbet?">
                  <input type="hidden" name="jobId" value={job.id} />
                  <input name="reason" className="field" placeholder="Anledning (syns bara för dig)" />
                  <label className="flex items-center gap-3 text-sm">
                    <input type="checkbox" name="notifyCustomer" className="size-5 accent-accent" /> Skicka SMS till kunden
                  </label>
                  {job.status === 'booked' && (
                    <label className="flex items-center gap-3 text-sm">
                      <input type="checkbox" name="notifyCleaner" defaultChecked className="size-5 accent-accent" /> Skicka SMS till putsaren
                    </label>
                  )}
                  <SubmitButton variant="danger">Avboka</SubmitButton>
                </ActionForm>
              </details>
            </Card>
          )}
        </aside>
      </div>
    </PageShell>
  );
}
