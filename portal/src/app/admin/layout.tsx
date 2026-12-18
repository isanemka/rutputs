import { AppHeader } from '@/components/AppHeader';
import { requireAdmin } from '@/lib/session';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <AppHeader
        home="/admin"
        headline="Admin"
        nav={[
          { href: '/admin', label: 'Jobb', match: ['/admin/jobb'] },
          { href: '/admin/putsare', label: 'Putsare' },
          { href: '/admin/kallor', label: 'Källor' },
          { href: '/admin/meddelanden', label: 'Meddelanden' },
          { href: '/admin/installningar', label: 'Inställningar' },
        ]}
      />
      {children}
    </>
  );
}
