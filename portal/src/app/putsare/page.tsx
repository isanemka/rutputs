import { desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { InvoiceInstructions } from '@/components/InvoiceInstructions';
import { Card, EmptyState, Notice, PageShell, Pill } from '@/components/ui';
import { getDb } from '@/db';
import { bids, jobInvitations, jobs, properties } from '@/db/schema';
import { AREA_PRESETS } from '@/lib/cleaners';
import { formatKr } from '@/lib/money';
import { requireCleaner } from '@/lib/session';
import { getSettings } from '@/lib/settings';
import { propertyLabel } from '@/lib/templates';
import { formatDateTime, formatSlot } from '@/lib/time';
import { jobRef } from '@/lib/urls';

export const metadata: Metadata = { title: 'Mina jobb' };

type Row = Awaited<ReturnType<typeof load>>[number];

async function load(cleanerId: number) {
  const db = await getDb();
  return db
    .select({ inv: jobInvitations, job: jobs, property: properties, bid: bids })
    .from(jobInvitations)
    .innerJoin(jobs, eq(jobs.id, jobInvitations.jobId))
    .innerJoin(properties, eq(properties.id, jobs.propertyId))
    .leftJoin(bids, eq(bids.invitationId, jobInvitations.id))
    .where(eq(jobInvitations.cleanerId, cleanerId))
    .orderBy(desc(jobs.createdAt))
    .limit(200);
}

function JobRow({ row, meta }: { row: Row; meta: React.ReactNode }) {
  return (
    <li>
      <Link href={`/putsare/jobb/${row.inv.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 hover:border-brand">
        <span className="min-w-0">
          <span className="block font-medium text-slate-900">
            {propertyLabel(row.property.propertyType)}, {row.job.windowCount} fönster – {row.property.city}
          </span>
          <span className="block text-sm text-slate-500">
            {jobRef(row.job.id)} · {row.property.street}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm">{meta}</span>
      </Link>
    </li>
  );
}

function Section({ title, rows, empty, meta }: { title: string; rows: Row[]; empty?: string; meta: (r: Row) => React.ReactNode }) {
  if (!rows.length && !empty) return null;
  return (
    <Card title={title}>
      {rows.length ? (
        <ul className="space-y-2">
          {rows.map((r) => (
            <JobRow key={r.inv.id} row={r} meta={meta(r)} />
          ))}
        </ul>
      ) : (
        <EmptyState>{empty}</EmptyState>
      )}
    </Card>
  );
}

export default async function CleanerHome() {
  const { cleaner } = await requireCleaner();
  const rows = await load(cleaner.id);
  const settings = await getSettings(await getDb());
  const now = new Date();
  const openStatuses = ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times'];

  const toBid = rows.filter((r) => r.inv.status === 'pending' && openStatuses.includes(r.job.status));
  const waiting = rows.filter((r) => r.inv.status === 'bid' && openStatuses.includes(r.job.status));
  const booked = rows
    .filter((r) => r.inv.status === 'won' && r.job.status === 'booked')
    .sort((a, b) => (a.job.scheduledStart?.getTime() ?? 0) - (b.job.scheduledStart?.getTime() ?? 0));
  const done = rows.filter((r) => r.inv.status === 'won' && ['done', 'invoiced', 'closed'].includes(r.job.status)).slice(0, 20);
  const areaLabel = cleaner.coversAllAreas
    ? 'Hela Stockholmsområdet'
    : cleaner.postalPrefixes.map((p) => AREA_PRESETS.find((a) => a.prefix === p)?.label ?? `Postnummer ${p}…`).join(', ');

  return (
    <PageShell>
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Mina jobb</h1>
        {cleaner.status === 'pending' && (
          <Notice tone="info" title="Väntar på godkännande">
            Vi går igenom dina uppgifter. Du får ett SMS när du kan börja få förfrågningar.
          </Notice>
        )}
        {cleaner.status === 'paused' && (
          <Notice tone="warning" title="Pausad">
            Du får inga nya förfrågningar just nu. Kontakta Rutputs om du vill börja igen.
          </Notice>
        )}

        <Section
          title="Lämna pris"
          rows={toBid}
          empty="Inga nya förfrågningar just nu."
          meta={(r) => (r.job.bidDeadline ? <span className="text-slate-500">Svara före {formatDateTime(r.job.bidDeadline)}</span> : <Pill tone="sky">Ny</Pill>)}
        />
        <Section
          title="Bokade jobb"
          rows={booked}
          empty="Inga bokade jobb."
          meta={(r) =>
            r.job.scheduledStart && r.job.scheduledStart < now ? (
              <Pill tone="amber">Klarmarkera</Pill>
            ) : (
              <span className="font-medium text-slate-800">{r.job.scheduledStart ? formatSlot(r.job.scheduledStart) : ''}</span>
            )
          }
        />
        <Section
          title="Väntar på kunden"
          rows={waiting}
          meta={(r) => (r.bid ? <span className="text-slate-600">{formatKr(r.bid.priceExVatOre)}</span> : null)}
        />
        <Section
          title="Utförda"
          rows={done}
          meta={(r) => (
            <span className="text-slate-600">
              {r.bid ? formatKr(r.bid.priceExVatOre) : ''}
              {r.job.completedAt ? ` · ${formatDateTime(r.job.completedAt)}` : ''}
            </span>
          )}
        />

        <Card title="Mina uppgifter">
          <p className="text-sm text-slate-700">
            {cleaner.companyName} · {cleaner.orgNr}
            <br />
            Områden: {areaLabel || '–'}
          </p>
          <p className="mt-2 text-sm text-slate-500">Behöver något ändras? Kontakta Rutputs.</p>
        </Card>

        <Card title="Så fakturerar du Rutputs">
          <InvoiceInstructions company={settings.company} />
        </Card>
      </div>
    </PageShell>
  );
}
