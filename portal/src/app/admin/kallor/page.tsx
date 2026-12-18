import { gte, isNotNull, min } from 'drizzle-orm';
import { requireAdmin } from '@/lib/session';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, cx, EmptyState, PageShell } from '@/components/ui';
import { getDb } from '@/db';
import { jobs } from '@/db/schema';
import { channelOf, groupSources, type Attribution, type SourceGroup } from '@/lib/attribution';
import { formatKr } from '@/lib/money';
import { hours } from '@/lib/time';

export const metadata: Metadata = { title: 'Källor' };

const PERIODS: { key: string; label: string; days?: number }[] = [
  { key: '30', label: '30 dagar', days: 30 },
  { key: '90', label: '90 dagar', days: 90 },
  { key: '365', label: 'Ett år', days: 365 },
  { key: 'alla', label: 'Allt' },
];

const VIEWS: { title: string; note: string; keyOf: (a: Attribution) => string | null | undefined }[] = [
  {
    title: 'Kanal',
    note: 'Var besökaren kom ifrån: sökmotor, annons, annan sajt eller direkt.',
    keyOf: (a) => channelOf(a),
  },
  {
    title: 'Landningssida',
    note: 'Sidan på rutputs.nu där besöket började.',
    keyOf: (a) => a.landingPage,
  },
  {
    title: 'Sida före formuläret',
    note: 'Sidan besökaren var på innan offertformuläret. Tom om besöket började på /pris.',
    keyOf: (a) => a.previousPage || (a.landingPage === '/pris' ? '(började på /pris)' : null),
  },
  {
    title: 'Kampanj',
    note: 'UTM-kampanj i länken, till exempel från annonser eller nyhetsbrev.',
    keyOf: (a) => a.utmCampaign || '(ingen kampanj)',
  },
];

function SourceTable({ groups }: { groups: SourceGroup[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-500">
            <th className="py-2 pr-4 font-medium">Källa</th>
            <th className="py-2 pr-4 text-right font-medium">Förfrågningar</th>
            <th className="py-2 pr-4 text-right font-medium">Bokade</th>
            <th className="py-2 pr-4 text-right font-medium">Andel bokade</th>
            <th className="py-2 pr-4 text-right font-medium">Omsättning exkl. moms</th>
            <th className="py-2 text-right font-medium">Din marginal</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {groups.map((g) => (
            <tr key={g.key}>
              <td className="py-2 pr-4 break-all">{g.key}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{g.requests}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{g.booked}</td>
              <td className="py-2 pr-4 text-right tabular-nums">{Math.round((g.booked / g.requests) * 100)} %</td>
              <td className="py-2 pr-4 text-right tabular-nums">{formatKr(g.revenueOre)}</td>
              <td className="py-2 text-right tabular-nums">{formatKr(g.markupOre)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function SourcesPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  // The layout's check is not re-run on client-side navigation, so the page
  // checks the session itself before it reads revenue and margin.
  await requireAdmin();
  const { period = '90' } = await searchParams;
  const selected = PERIODS.find((p) => p.key === period) ?? PERIODS[1];
  const db = await getDb();
  const since = selected.days ? new Date(Date.now() - hours(24 * selected.days)) : null;
  const rows = await db
    .select({
      source: jobs.source,
      createdAt: jobs.createdAt,
      status: jobs.status,
      attribution: jobs.attribution,
      totalExVatOre: jobs.totalExVatOre,
      markupOre: jobs.markupOre,
    })
    .from(jobs)
    .where(since ? gte(jobs.createdAt, since) : undefined);
  // The first request that came with a source: older ones without one are from
  // before the tracking, later ones simply had none saved.
  const [first] = await db
    .select({ at: min(jobs.createdAt) })
    .from(jobs)
    .where(isNotNull(jobs.attribution));
  const trackingStart = first?.at ?? null;

  return (
    <PageShell wide>
      <h1 className="mb-2 text-3xl font-medium text-slate-700">Källor</h1>
      <p className="mb-4 max-w-3xl text-slate-600">
        Var förfrågningarna kom ifrån och vilka som blev bokade. Räknat på när förfrågan kom in. Bokade är jobb som
        bokats, utförts eller fakturerats. Omsättning och marginal gäller bara bokade jobb.
      </p>
      <div className="mb-4 flex gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/admin/kallor?period=${p.key}`}
            className={cx('rounded-full px-3 py-1.5 text-sm font-medium', p.key === selected.key ? 'bg-brand text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200')}
          >
            {p.label}
          </Link>
        ))}
      </div>
      {rows.length ? (
        <div className="space-y-5">
          {VIEWS.map((view) => (
            <Card key={view.title} title={view.title}>
              <p className="mb-3 text-sm text-slate-500">{view.note}</p>
              <SourceTable groups={groupSources(rows, view.keyOf, trackingStart)} />
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState>Inga förfrågningar under perioden.</EmptyState>
        </Card>
      )}
    </PageShell>
  );
}
