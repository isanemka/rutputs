'use client';

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from 'react';
import { useFormStatus } from 'react-dom';
import type { ActionResult } from '@/lib/action-result';
import { cx } from './ui';

type Action = (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;

/** Om formulärets action körs just nu (för knappen, se SubmitButton). */
const PendingContext = createContext(false);

/**
 * Formulär som kör en server action och visar felet eller bekräftelsen direkt
 * under knappen. Actions returnerar { ok, message } (se lib/action-result).
 *
 * Formuläret skickas via onSubmit i stället för <form action>: React tömmer
 * annars alla fält när action är klar, även vid ett fel, och då måste man fylla
 * i allt igen för att rätta ett enda fält. Fälten töms bara med resetOnSuccess.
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
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      // Utan JavaScript (eller innan sidan har laddats klart) skickas formuläret som
      // POST till server action, aldrig som GET med personnummer m.m. i adressen.
      // Med JavaScript tar onSubmit över (preventDefault) så att fälten ligger kvar vid fel.
      action={formAction}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (confirm && !window.confirm(confirm)) return;
        // Knappens name/value (t.ex. "intent") följer med som vid ett vanligt formulär.
        const submitter = (e.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(e.currentTarget, submitter instanceof HTMLButtonElement ? submitter : null);
        startTransition(() => formAction(data));
      }}
    >
      <PendingContext.Provider value={pending}>{children}</PendingContext.Provider>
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
  // useFormStatus gäller vanliga <form action>; ActionForm skickar via onSubmit och anger läget själv.
  const formStatus = useFormStatus();
  const actionPending = useContext(PendingContext);
  const pending = formStatus.pending || actionPending;
  return (
    <button type="submit" name={name} value={value} disabled={pending} className={cx(VARIANT_CLASS[variant], className)}>
      {pending ? pendingText : children}
    </button>
  );
}
