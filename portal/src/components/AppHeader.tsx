import Link from 'next/link';
import { logoutAction } from '@/app/logga-in/actions';
import { Logo } from './ui';

export function AppHeader({ nav, home, name }: { nav: { href: string; label: string }[]; home: string; name?: string | null }) {
  return (
    <header className="sticky top-0 z-10 bg-brand-dark">
      <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
        <Logo href={home} />
        <nav className="flex flex-1 gap-1 overflow-x-auto text-sm">
          {nav.map((item) => (
            <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-slate-200 hover:bg-white/10 hover:text-white">
              {item.label}
            </Link>
          ))}
        </nav>
        <form action={logoutAction} className="flex items-center gap-3">
          {name && <span className="hidden text-sm text-slate-400 sm:inline">{name}</span>}
          <button type="submit" className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm text-slate-300 hover:bg-white/10 hover:text-white">
            Logga ut
          </button>
        </form>
      </div>
    </header>
  );
}
