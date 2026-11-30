'use client';

import { useActionState, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import type { ActionResult } from '@/lib/action-result';
import { cx } from './ui';

type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/**
 * Formulär som kör en server action och visar felet eller bekräftelsen direkt
 * under knappen. Actions returnerar { ok, message } (se lib/action-result).
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Fråga innan formuläret skickas, t.ex. vid avbokning. */
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {children}
      {state && state.message && (
        <p
          role={state.ok ? 'status' : 'alert'}
          className={cx('mt-3 rounded-lg px-3 py-2 text-sm', state.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800')}
        >
          {state.message}
        </p>
      )}
    </form>
  );
}

// Hela klassnamnen måste stå i källkoden för att Tailwind ska generera dem.
const VARIANT_CLASS = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  dark: 'btn-dark',
  danger: 'btn-danger',
} as const;

export function SubmitButton({
  children,
  variant = 'primary',
  className,
  pendingText = 'Skickar…',
  name,
  value,
}: {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'dark' | 'danger';
  className?: string;
  pendingText?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cx(VARIANT_CLASS[variant], className)}>
      {pending ? pendingText : children}
    </button>
  );
}
