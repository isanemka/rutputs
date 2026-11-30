import type { Metadata } from 'next';
import { PublicHeader } from '@/components/ui';
import { LoginForm } from './LoginForm';

export const metadata: Metadata = { title: 'Logga in' };

export default function LoginPage() {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto max-w-sm px-4 py-10">
        <h1 className="mb-1 text-3xl font-medium text-slate-700">Logga in</h1>
        <p className="mb-6 text-sm text-slate-600">För putsare och administratörer. Du får en engångskod via SMS och förblir sedan inloggad på enheten.</p>
        <div className="card">
          <LoginForm />
        </div>
      </main>
    </>
  );
}
