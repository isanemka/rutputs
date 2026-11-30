import { logoutAction } from '@/app/logga-in/actions';
import { NavLinks, type NavItem } from './NavLinks';
import { BrandMark } from './ui';

/** Sidhuvud för inloggade vyer, i samma stil som sajtens: blågrått, versala menyval med orange markering. */
export function AppHeader({
  nav,
  home,
  headline,
}: {
  nav: NavItem[];
  home: string;
  headline: string;
}) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-brand/90 backdrop-blur-lg">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 pt-3 sm:flex-nowrap sm:pb-0 sm:pt-0">
        <div className="flex flex-1 items-center justify-between gap-3 sm:flex-none sm:py-3">
          <BrandMark href={home} headline={headline} />
          <form action={logoutAction} className="sm:hidden">
            <button type="submit" className="text-xs font-semibold uppercase tracking-wide text-sky hover:text-white">
              Logga ut
            </button>
          </form>
        </div>
        <NavLinks items={nav} />
        <form action={logoutAction} className="ml-auto hidden sm:block">
          <button type="submit" className="text-sm font-semibold uppercase tracking-wide text-sky hover:text-white">
            Logga ut
          </button>
        </form>
      </div>
    </header>
  );
}
