import { and, eq } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { CleanerJob } from '@/components/CleanerJob';
import { PageShell } from '@/components/ui';
import { getDb } from '@/db';
import { jobInvitations } from '@/db/schema';
import { getCleanerJobView } from '@/lib/jobs';
import { ensureFreshGeocode, mapViews } from '@/lib/maps';
import { requireCleaner } from '@/lib/session';
import { getSettings } from '@/lib/settings';

export default async function CleanerJobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { cleaner } = await requireCleaner();
  const db = await getDb();
  const [inv] = await db
    .select()
    .from(jobInvitations)
    .where(and(eq(jobInvitations.id, Number(id) || 0), eq(jobInvitations.cleanerId, cleaner.id)));
  if (!inv) notFound();

  const view = await getCleanerJobView(db, inv.id);
  const property = await ensureFreshGeocode(db, view.property);
  const settings = await getSettings(db);

  return (
    <PageShell>
      <Link href="/putsare" className="link mb-4 inline-block text-sm">
        ← Mina jobb
      </Link>
      <CleanerJob view={{ ...view, property }} views={mapViews(property)} refValue={{ invitationId: inv.id }} company={settings.company} />
    </PageShell>
  );
}
