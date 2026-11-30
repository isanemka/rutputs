import { AppHeader } from '@/components/AppHeader';
import { requireCleaner } from '@/lib/session';

export default async function CleanerLayout({ children }: { children: React.ReactNode }) {
  const { cleaner } = await requireCleaner();
  return (
    <>
      <AppHeader home="/putsare" headline={cleaner.companyName} nav={[{ href: '/putsare', label: 'Mina jobb' }]} />
      {children}
    </>
  );
}
