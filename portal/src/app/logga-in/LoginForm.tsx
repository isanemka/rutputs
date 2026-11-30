'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/forms';
import { loginAction, type LoginState } from './actions';

export function LoginForm() {
  const [state, action] = useActionState<LoginState, FormData>(loginAction, { step: 'phone' });

  return (
    <form action={action} className="space-y-4">
      {state.step === 'phone' ? (
        <>
          <div>
            <label htmlFor="phone" className="label">
              Mobilnummer
            </label>
            <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required className="field" placeholder="070-123 45 67" />
          </div>
          <input type="hidden" name="intent" value="phone" />
          <SubmitButton className="w-full">Skicka kod</SubmitButton>
        </>
      ) : (
        <>
          {state.message && <p className="text-sm text-slate-600">{state.message}</p>}
          <input type="hidden" name="phone" value={state.phone} />
          <div>
            <label htmlFor="code" className="label">
              Kod från SMS
            </label>
            <input
              id="code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              className="field text-center font-mono text-2xl tracking-[0.4em]"
            />
          </div>
          <SubmitButton name="intent" value="code" className="w-full" pendingText="Loggar in…">
            Logga in
          </SubmitButton>
          <button type="submit" name="intent" value="phone" formNoValidate className="btn-secondary w-full">
            Skicka ny kod
          </button>
        </>
      )}
      {state.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {state.error}
        </p>
      )}
    </form>
  );
}
