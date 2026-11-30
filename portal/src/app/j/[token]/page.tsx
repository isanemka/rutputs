import type { Metadata } from 'next';
import { CleanerJob } from '@/components/CleanerJob';
import { Notice, PageShell, PublicHeader } from '@/components/ui';
import { getDb } from '@/db';
import { getCleanerJobView, getInvitationByToken } from '@/lib/jobs';
import { ensureFreshGeocode, mapViews } from '@/lib/maps';
import { getSettings } from '@/lib/settings';

export const metadata: Metadata = { title: 'Förfrågan', referrer: 'no-referrer' };

export default async function CleanerTokenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const invitation = await getInvitationByToken(db, token);

  if (!invitation) {
    return (
      <>
        <PublicHeader />
        <PageShell>
          <Notice tone="error" title="Länken fungerar inte">
            Kontrollera att hela länken från SMS:et kom med, eller logga in för att se dina jobb.
          </Notice>
        </PageShell>
      </>
    );
  }

  const view = await getCleanerJobView(db, invitation.id);
  const property = await ensureFreshGeocode(db, view.property);
  const settings = await getSettings(db);

  return (
    <>
      <PublicHeader subtitle={view.cleaner.companyName} />
      <PageShell>
        <CleanerJob view={{ ...view, property }} views={mapViews(property)} refValue={{ token }} company={settings.company} />
      </PageShell>
    </>
  );
}
