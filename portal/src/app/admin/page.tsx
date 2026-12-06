import { TZDate } from '@date-fns/tz';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, cx, EmptyState, PageShell, Pill, StatusBadge } from '@/components/ui';
import { getDb } from '@/db';
import type { JobStatus } from '@/db/schema';
import { dashboardCounts, listJobs, monthStats, type JobListRow } from '@/lib/admin-queries';
import { formatKr } from '@/lib/money';
import { getSettings } from '@/lib/settings';
import { propertyLabel } from '@/lib/templates';
import { formatDateTime, formatSlot, hours, inStockholm, TZ } from '@/lib/time';
import { jobRef } from '@/lib/urls';

export const metadata: Metadata = { title: 'Jobb' };

const FILTERS: { key: string; label: string; statuses?: JobStatus[] }[] = [
  { key: 'aktiva', label: 'Pågående', statuses: ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times'] },
  { key: 'bokade', label: 'Bokade', statuses: ['booked'] },
  { key: 'efterarbete', label: 'Fakturering', statuses: ['done', 'invoiced'] },
  { key: 'avslutade', label: 'Avslutade', statuses: ['closed', 'cancelled'] },
  { key: 'alla', label: 'Alla' },
];

type Todo = { row: JobListRow; label: string; tone: 'accent' | 'red' | 'amber' | 'sky' };

function todos(rows: JobListRow[], now: Date, completionAlertHours: number): Todo[] {
  const list: Todo[] = [];
  for (const row of rows) {
    const { job } = row;
    if (job.status === 'new') list.push({ row, label: 'Skicka förfrågan till putsare', tone: 'red' });
    else if (job.status === 'awaiting_bids' && row.bidCount > 0) list.push({ row, label: `Välj bud (${row.bidCount} st)`, tone: 'accent' });
    else if (job.status === 'awaiting_bids' && job.bidDeadline && job.bidDeadline < now) list.push({ row, label: 'Inga bud inom budtiden', tone: 'red' });
    else if (job.status === 'offer_sent' && job.offerExpiresAt && job.offerExpiresAt < now) list.push({ row, label: 'Offerten har gått ut', tone: 'amber' });
    else if (job.status === 'needs_new_times') list.push({ row, label: 'Väntar på nya tider från putsaren', tone: 'sky' });
    else if (job.status === 'booked' && job.scheduledStart && job.scheduledStart.getTime() + hours(completionAlertHours) < now.getTime())
      list.push({ row, label: 'Inte klarmarkerat', tone: 'red' });
    else if (job.status === 'done') list.push({ row, label: 'Fakturera kunden', tone: 'accent' });
  }
  return list;
}

function JobLine({ row, right }: { row: JobListRow; right?: React.ReactNode }) {
  const { job, property, customer } = row;
  return (
    <li>
      <Link href={`/admin/jobb/${job.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 tile px-4 py-3 transition hover:border-accent hover:bg-accent-soft/60">
        <span className="w-14 font-mono text-sm text-slate-500">{jobRef(job.id)}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-slate-900">
            {customer.name} · {property.city}
          </span>
          <span className="block truncate text-sm text-slate-500">
            {propertyLabel(property.propertyType)}, {job.windowCount} fönster · inkom {formatDateTime(job.createdAt)}
          </span>
        </span>
        <span className="flex items-center gap-2 text-sm">{right}</span>
      </Link>
    </li>
  );
}

export default async function AdminHome({ searchParams }: { searchParams: Promise<{ visa?: string }> }) {
  const { visa = 'aktiva' } = await searchParams;
  const filter = FILTERS.find((f) => f.key === visa) ?? FILTERS[0];
  const db = await getDb();
  const now = new Date();
  const settings = await getSettings(db);

  const active = await listJobs(db, ['new', 'awaiting_bids', 'offer_sent', 'needs_new_times', 'booked', 'done']);
  const rows = filter.key === 'aktiva' ? active.filter((r) => filter.statuses!.includes(r.job.status)) : await listJobs(db, filter.statuses);
  const todoList = todos(active, now, settings.timing.completionAlertAfterHours);
  const counts = await dashboardCounts(db);

  const s = inStockholm(now);
  const monthStart = new TZDate(s.getFullYear(), s.getMonth(), 1, 0, 0, 0, TZ);
  const monthEnd = new TZDate(s.getFullYear(), s.getMonth() + 1, 1, 0, 0, 0, TZ);
  const stats = await monthStats(db, new Date(monthStart.getTime()), new Date(monthEnd.getTime()));
  const monthName = monthStart.toLocaleString('sv-SE', { month: 'long', timeZone: TZ });

  return (
    <PageShell wide>
      <div className="space-y-6">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card">
            <p className="text-sm text-slate-500">Bokade jobb i {monthName}</p>
            <p className="font-display text-3xl font-semibold text-slate-800">{stats.count}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-500">Din marginal i {monthName} (exkl. moms)</p>
            <p className="font-display text-3xl font-semibold text-slate-800">{formatKr(stats.markup)}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-500">Omsättning i {monthName} (exkl. moms)</p>
            <p className="font-display text-3xl font-semibold text-slate-800">{formatKr(stats.revenue)}</p>
          </div>
        </div>

        <Card title="Att göra">
          {todoList.length || counts.pendingCleaners || counts.failedMessages ? (
            <ul className="space-y-2">
              {counts.pendingCleaners > 0 && (
                <li>
                  <Link href="/admin/putsare" className="flex items-center justify-between tile px-4 py-3 transition hover:border-accent hover:bg-accent-soft/60">
                    <span className="font-medium">{counts.pendingCleaners} putsare väntar på godkännande</span>
                    <Pill tone="amber">Granska</Pill>
                  </Link>
                </li>
              )}
              {counts.failedMessages > 0 && (
                <li>
                  <Link href="/admin/meddelanden?status=failed" className="flex items-center justify-between tile px-4 py-3 transition hover:border-accent hover:bg-accent-soft/60">
                    <span className="font-medium">{counts.failedMessages} meddelanden kunde inte skickas</span>
                    <Pill tone="red">Kontrollera</Pill>
                  </Link>
                </li>
              )}
              {todoList.map((t) => (
                <JobLine
                  key={t.row.job.id}
                  row={t.row}
                  right={
                    <span
                      className={cx(
                        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                        t.tone === 'accent' && 'bg-accent text-black',
                        t.tone === 'red' && 'bg-red-100 text-red-800',
                        t.tone === 'amber' && 'bg-amber-100 text-amber-800',
                        t.tone === 'sky' && 'bg-sky-100 text-sky-800'
                      )}
                    >
                      {t.label}
                    </span>
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState>Inget som väntar på dig just nu.</EmptyState>
          )}
        </Card>

        <section>
          <div className="mb-3 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/admin?visa=${f.key}`}
                className={cx(
                  'rounded-full px-3 py-1.5 text-sm font-medium',
                  f.key === filter.key ? 'bg-brand text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:ring-brand'
                )}
              >
                {f.label}
              </Link>
            ))}
            <Link href="/admin/jobb/ny" className="ml-auto rounded-full bg-white px-3 py-1.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:ring-brand">
              + Lägg in bokat jobb
            </Link>
          </div>
          {rows.length ? (
            <ul className="space-y-2">
              {rows.map((row) => (
                <JobLine
                  key={row.job.id}
                  row={row}
                  right={
                    <>
                      {row.job.status === 'awaiting_bids' && (
                        <span className="text-slate-500">
                          {row.bidCount}/{row.inviteCount} bud
                        </span>
                      )}
                      {row.job.scheduledStart && ['booked', 'done'].includes(row.job.status) && (
                        <span className="text-slate-600">{formatSlot(row.job.scheduledStart)}</span>
                      )}
                      {row.job.customerPaysOre !== null && <span className="text-slate-600">{formatKr(row.job.customerPaysOre)}</span>}
                      <StatusBadge status={row.job.status} />
                    </>
                  }
                />
              ))}
            </ul>
          ) : (
            <EmptyState>Inga jobb här.</EmptyState>
          )}
        </section>
      </div>
    </PageShell>
  );
}
