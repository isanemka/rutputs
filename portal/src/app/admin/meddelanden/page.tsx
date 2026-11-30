import { desc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Card, cx, EmptyState, PageShell, Pill } from '@/components/ui';
import { getDb } from '@/db';
import { messages, type MessageStatus } from '@/db/schema';
import { redactBody, SECRET_KINDS } from '@/lib/messaging/outbox';
import { formatDateTime } from '@/lib/time';
import { jobRef } from '@/lib/urls';
import { formatPhone } from '@/lib/validation';
import { retryMessageAction } from '../actions';

export const metadata: Metadata = { title: 'Meddelanden' };

const preview = (text: string) => (text.length > 300 ? `${text.slice(0, 300)}…` : text);

const FILTERS: { key: string; label: string; status?: MessageStatus }[] = [
  { key: 'alla', label: 'Alla' },
  { key: 'queued', label: 'I kö', status: 'queued' },
  { key: 'failed', label: 'Misslyckade', status: 'failed' },
];

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = 'alla' } = await searchParams;
  const filter = FILTERS.find((f) => f.key === status) ?? FILTERS[0];
  const db = await getDb();
  const rows = await db
    .select()
    .from(messages)
    .where(filter.status ? eq(messages.status, filter.status) : undefined)
    .orderBy(desc(messages.createdAt))
    .limit(200);

  return (
    <PageShell wide>
      <h1 className="mb-4 text-3xl font-medium text-slate-700">Meddelanden</h1>
      <div className="mb-3 flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/meddelanden?status=${f.key}`}
            className={cx('rounded-full px-3 py-1.5 text-sm font-medium', f.key === filter.key ? 'bg-brand text-white' : 'bg-white text-slate-700 ring-1 ring-slate-200')}
          >
            {f.label}
          </Link>
        ))}
      </div>
      <Card>
        {rows.length ? (
          <ul className="divide-y divide-slate-100 text-sm">
            {rows.map((m) => (
              <li key={m.id} className="py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-500">{formatDateTime(m.createdAt)}</span>
                  <span className="font-medium">{m.channel === 'sms' ? 'SMS' : 'Mejl'}</span>
                  <span>{m.channel === 'sms' ? formatPhone(m.recipient) : m.recipient}</span>
                  {m.jobId && (
                    <Link href={`/admin/jobb/${m.jobId}`} className="link">
                      {jobRef(m.jobId)}
                    </Link>
                  )}
                  <Pill tone={m.status === 'sent' ? 'green' : m.status === 'failed' ? 'red' : 'slate'}>
                    {m.status === 'sent' ? 'Skickat' : m.status === 'failed' ? 'Misslyckades' : m.status === 'queued' ? `I kö till ${formatDateTime(m.sendAfter)}` : m.status}
                  </Pill>
                  {m.status === 'failed' && !SECRET_KINDS.includes(m.kind) && (
                    <ActionForm action={retryMessageAction}>
                      <input type="hidden" name="messageId" value={m.id} />
                      <SubmitButton variant="secondary" className="px-2 py-1 text-xs">
                        Försök igen
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
                <p className="mt-1 whitespace-pre-line text-slate-700">{m.subject ? `${m.subject}\n` : ''}{preview(redactBody(m.kind, m.body))}</p>
                {m.error && <p className="mt-1 text-red-700">{m.error}</p>}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState>Inga meddelanden.</EmptyState>
        )}
      </Card>
    </PageShell>
  );
}
