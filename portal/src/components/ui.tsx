import Link from 'next/link';
import type { InvitationStatus, JobStatus } from '@/db/schema';

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

/** Loggan som i sajtens sidhuvud: ikon, "RUTPUTS" och en rad under. */
export function BrandMark({ headline = 'Fönsterputs i Stockholm', href }: { headline?: string; href?: string }) {
  const content = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/favicon.png" alt="" width={40} height={40} className="size-9 sm:size-10" />
      <span className="grid leading-tight">
        <span className="text-[0.68rem] uppercase tracking-[0.16em] text-white/90">Rutputs</span>
        <span className="text-base font-bold text-sky">{headline}</span>
      </span>
    </>
  );
  return href ? (
    <Link href={href} className="inline-flex min-w-0 items-center gap-3" aria-label="Rutputs startsida">
      {content}
    </Link>
  ) : (
    <span className="inline-flex min-w-0 items-center gap-3">{content}</span>
  );
}

/** Sidhuvud för länksidor (kund, putsare via SMS-länk, onboarding). */
export function PublicHeader({ subtitle }: { subtitle?: string }) {
  return (
    <header className="sticky top-0 z-10 border-b border-white/10 bg-brand/90 backdrop-blur-lg">
      <div className="mx-auto flex max-w-2xl items-center px-4 py-3">
        <BrandMark headline={subtitle} />
      </div>
    </header>
  );
}

export function PageShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return <main className={cx('mx-auto px-4 py-6 sm:py-8', wide ? 'max-w-6xl' : 'max-w-2xl')}>{children}</main>;
}

export function Card({ children, className, title, actions }: { children: React.ReactNode; className?: string; title?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className={cx('card', className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-xl font-semibold text-slate-800">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Notice({ tone = 'info', children, title }: { tone?: 'info' | 'success' | 'warning' | 'error'; children: React.ReactNode; title?: string }) {
  const tones = {
    info: 'border-sky-200 bg-sky-50 text-sky-900',
    success: 'border-green-200 bg-green-50 text-green-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    error: 'border-red-200 bg-red-50 text-red-900',
  };
  return (
    <div className={cx('rounded-2xl border px-4 py-3 text-sm', tones[tone])} role={tone === 'error' ? 'alert' : undefined}>
      {title && <p className="mb-0.5 font-semibold">{title}</p>}
      <div>{children}</div>
    </div>
  );
}

export function Facts({ items }: { items: [React.ReactNode, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd className="min-w-0 break-words font-medium text-slate-900">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  new: 'Ny',
  awaiting_bids: 'Väntar på bud',
  offer_sent: 'Offert skickad',
  needs_new_times: 'Behöver nya tider',
  booked: 'Bokad',
  done: 'Utförd',
  invoiced: 'Fakturerad',
  closed: 'Avslutad',
  cancelled: 'Avbokad',
};

const JOB_STATUS_TONE: Record<JobStatus, string> = {
  new: 'bg-slate-100 text-slate-700',
  awaiting_bids: 'bg-sky-100 text-sky-800',
  offer_sent: 'bg-violet-100 text-violet-800',
  needs_new_times: 'bg-amber-100 text-amber-800',
  booked: 'bg-green-100 text-green-800',
  done: 'bg-accent-soft text-accent-dark',
  invoiced: 'bg-slate-100 text-slate-700',
  closed: 'bg-slate-100 text-slate-500',
  cancelled: 'bg-red-50 text-red-700',
};

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <span className={cx('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold', JOB_STATUS_TONE[status])}>
      {JOB_STATUS_LABEL[status]}
    </span>
  );
}

export const INVITATION_STATUS_LABEL: Record<InvitationStatus, string> = {
  pending: 'Inget svar',
  declined: 'Tackade nej',
  bid: 'Har lämnat bud',
  won: 'Fick jobbet',
  lost: 'Fick inte jobbet',
  withdrawn: 'Stängd',
};

export function Pill({ children, tone = 'slate' }: { children: React.ReactNode; tone?: 'slate' | 'green' | 'amber' | 'red' | 'sky' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    green: 'bg-green-100 text-green-800',
    amber: 'bg-amber-100 text-amber-800',
    red: 'bg-red-100 text-red-800',
    sky: 'bg-sky-100 text-sky-800',
  };
  return <span className={cx('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold', tones[tone])}>{children}</span>;
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-slate-300 bg-white/50 px-4 py-6 text-center text-sm text-slate-500">{children}</p>;
}
