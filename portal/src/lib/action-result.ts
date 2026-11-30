import { FlowError } from './notify';

export interface ActionResult {
  ok: boolean;
  message?: string;
}

export const ok = (message?: string): ActionResult => ({ ok: true, message });
export const fail = (message: string): ActionResult => ({ ok: false, message });

/** Gör om fel till ett meddelande för användaren. Oväntade fel loggas och visas generellt. */
export function toResult(error: unknown): ActionResult {
  if (error instanceof FlowError) return fail(error.message);
  // redirect() och notFound() kastar speciella fel som Next.js måste få se.
  if (error && typeof error === 'object' && 'digest' in error && typeof (error as { digest: unknown }).digest === 'string') {
    const digest = (error as { digest: string }).digest;
    if (digest.startsWith('NEXT_REDIRECT') || digest.startsWith('NEXT_HTTP_ERROR_FALLBACK') || digest === 'NEXT_NOT_FOUND') throw error;
  }
  console.error('[action] oväntat fel', error);
  return fail('Något gick fel. Försök igen om en stund.');
}
