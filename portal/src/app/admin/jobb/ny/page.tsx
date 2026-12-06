import { asc, eq } from 'drizzle-orm';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageShell } from '@/components/ui';
import { getDb } from '@/db';
import { cleaners } from '@/db/schema';
import { getSettings } from '@/lib/settings';
import { ManualBookingForm } from './ManualBookingForm';

export const metadata: Metadata = { title: 'Lägg in bokat jobb' };

export default async function ManualBookingPage() {
  const db = await getDb();
  const settings = await getSettings(db);
  const active = await db
    .select({ id: cleaners.id, companyName: cleaners.companyName })
    .from(cleaners)
    .where(eq(cleaners.status, 'active'))
    .orderBy(asc(cleaners.companyName));

  return (
    <PageShell>
      <Link href="/admin" className="link mb-4 inline-block text-sm">
        ← Alla jobb
      </Link>
      <h1 className="mb-1 text-3xl font-medium text-slate-700">Lägg in bokat jobb</h1>
      <p className="mb-6 text-sm text-slate-600">
        För jobb som redan är bokade, till exempel innan portalen fanns eller per telefon. Jobbet läggs in som bokat direkt, och putsaren får
        bekräftelsen med kundens uppgifter. Kunden får som standard inget förrän jobbet är utfört.
      </p>
      <ManualBookingForm cleaners={active} pricing={settings.pricing} />
    </PageShell>
  );
}
