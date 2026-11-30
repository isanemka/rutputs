'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cx } from './ui';

/** Menyval som sajtens q-tabs: versaler, ljusblå text, aktivt val orange med understrykning. */
export type NavItem = { href: string; label: string; /** Fler sökvägar där valet ska vara markerat. */ match?: string[] };

export function NavLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Huvudmeny" className="-mx-1 flex w-full gap-1 overflow-x-auto sm:w-auto">
      {items.map((item) => {
        const prefixes = item.match ?? [item.href];
        const active = pathname === item.href || prefixes.some((m) => pathname === m || pathname.startsWith(`${m}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cx(
              'whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium uppercase tracking-wide transition sm:py-5',
              active ? 'border-accent text-accent' : 'border-transparent text-sky hover:text-white'
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
