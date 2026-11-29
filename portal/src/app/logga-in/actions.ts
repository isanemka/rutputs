'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { deleteSession, requestLoginCode, SESSION_COOKIE, verifyLoginCode } from '@/lib/auth';
import { FlowError } from '@/lib/notify';
import { setSessionCookie } from '@/lib/session';

export interface LoginState {
  step: 'phone' | 'code';
  phone?: string;
  message?: string;
  error?: string;
}

export async function loginAction(prev: LoginState, formData: FormData): Promise<LoginState> {
  const db = await getDb();
  const intent = formData.get('intent');

  try {
    if (intent === 'code') {
      const phone = String(formData.get('phone') ?? '');
      const { token, user } = await verifyLoginCode(db, phone, String(formData.get('code') ?? ''));
      await setSessionCookie(token);
      redirect(user.role === 'admin' ? '/admin' : '/putsare');
    }

    const phoneInput = String(formData.get('phone') ?? '');
    const { phone } = await requestLoginCode(db, phoneInput);
    return {
      step: 'code',
      phone,
      message: 'Om numret är registrerat hos oss har du fått en kod via SMS.',
    };
  } catch (error) {
    if (error instanceof FlowError) return { ...prev, error: error.message, message: undefined };
    throw error;
  }
}

export async function logoutAction() {
  const store = await cookies();
  await deleteSession(await getDb(), store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  redirect('/logga-in');
}
