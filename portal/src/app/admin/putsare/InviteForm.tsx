'use client';

import { useActionState } from 'react';
import { SubmitButton } from '@/components/forms';
import { createInviteAction, type InviteResult } from '../actions';

export function InviteForm() {
  const [state, action] = useActionState<InviteResult | null, FormData>(createInviteAction, null);
  return (
    <form action={action} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="name" className="label">
            Namn
          </label>
          <input id="name" name="name" className="field" />
        </div>
        <div>
          <label htmlFor="phone" className="label">
            Mobil
          </label>
          <input id="phone" name="phone" type="tel" inputMode="tel" className="field" />
        </div>
        <div>
          <label htmlFor="email" className="label">
            E-post
          </label>
          <input id="email" name="email" type="email" className="field" />
        </div>
      </div>
      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" name="sendSms" defaultChecked className="size-5 accent-accent" />
        Skicka länken via SMS
      </label>
      <SubmitButton variant="dark">Skapa inbjudan</SubmitButton>
      {state?.message && (
        <div className={`rounded-lg px-3 py-2 text-sm ${state.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`} role={state.ok ? 'status' : 'alert'}>
          <p>{state.message}</p>
          {state.link && (
            <p className="mt-1 break-all">
              Länk: <code className="select-all">{state.link}</code>
            </p>
          )}
        </div>
      )}
    </form>
  );
}
