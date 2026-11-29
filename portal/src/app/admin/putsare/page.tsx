import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Card, EmptyState, PageShell, Pill } from '@/components/ui';
import { getDb } from '@/db';
import { cleanerInvites, cleaners, jobInvitations, type CleanerStatus } from '@/db/schema';
import { areaText } from '@/lib/cleaners';
import { formatDateTime } from '@/lib/time';
import { onboardingLink } from '@/lib/urls';
import { formatPhone } from '@/lib/validation';
import { InviteForm } from './InviteForm';

export const metadata: Metadata = { title: 'Putsare' };

const STATUS: Record<CleanerStatus, { label: string; tone: 'green' | 'amber' | 'slate' | 'red' }> = {
  active: { label: 'Aktiv', tone: 'green' },
  pending: { label: 'Väntar på godkännande', tone: 'amber' },
  paused: { label: 'Pausad', tone: 'slate' },
  rejected: { label: 'Avvisad', tone: 'red' },
};


export default async function CleanersPage() {
  const db = await getDb();
  const list = await db.select().from(cleaners).orderBy(asc(cleaners.status), asc(cleaners.companyName));
  const stats = list.length
    ? await db
        .select({
          cleanerId: jobInvitations.cleanerId,
          invited: sql<number>`count(*)::int`,
          bids: sql<number>`count(*) filter (where ${jobInvitations.status} in ('bid','won','lost'))::int`,
          won: sql<number>`count(*) filter (where ${jobInvitations.status} = 'won')::int`,
        })
        .from(jobInvitations)
        .where(inArray(jobInvitations.cleanerId, list.map((c) => c.id)))
        .groupBy(jobInvitations.cleanerId)
    : [];
  const openInvites = await db
    .select()
    .from(cleanerInvites)
    .where(and(isNull(cleanerInvites.usedAt), isNull(cleanerInvites.revokedAt), sql`${cleanerInvites.expiresAt} > now()`))
    .orderBy(desc(cleanerInvites.createdAt));

  return (
    <PageShell wide>
      <div className="space-y-5">
        <h1 className="text-2xl font-bold text-slate-900">Putsare</h1>

        <Card title="Bjud in en putsare">
          <p className="mb-3 text-sm text-slate-600">
            Putsaren får en länk där de fyller i företagsuppgifter, områden och godkänner avtalen. Du godkänner dem sedan här.
          </p>
          <InviteForm />
        </Card>

        <Card title={`Anslutna (${list.length})`}>
          {list.length ? (
            <ul className="space-y-2">
              {list.map((c) => {
                const s = stats.find((x) => x.cleanerId === c.id);
                return (
                  <li key={c.id}>
                    <Link href={`/admin/putsare/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-slate-200 bg-white px-4 py-3 hover:border-brand">
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-slate-900">{c.companyName}</span>
                        <span className="block truncate text-sm text-slate-500">
                          {c.contactName} · {formatPhone(c.phone)} · {areaText(c)}
                        </span>
                      </span>
                      <span className="text-sm text-slate-500">
                        {s ? `${s.bids}/${s.invited} bud · ${s.won} jobb` : 'Inga förfrågningar än'}
                      </span>
                      <Pill tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Pill>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState>Inga putsare ännu. Skicka en inbjudan ovan.</EmptyState>
          )}
        </Card>

        {openInvites.length > 0 && (
          <Card title="Öppna inbjudningar">
            <ul className="divide-y divide-slate-100 text-sm">
              {openInvites.map((i) => (
                <li key={i.id} className="py-2">
                  <span className="font-medium">{i.name || 'Utan namn'}</span>
                  <span className="text-slate-500">
                    {i.phone ? ` · ${formatPhone(i.phone)}` : ''} · skapad {formatDateTime(i.createdAt)} · gäller till {formatDateTime(i.expiresAt)}
                  </span>
                  <code className="mt-1 block select-all break-all text-xs text-slate-600">{onboardingLink(i)}</code>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </PageShell>
  );
}
