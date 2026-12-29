export type SubmitErrorCode = 'ECONNABORTED' | 'ERR_NETWORK' | 'ERR_BAD_REQUEST' | 'ERR_BAD_RESPONSE';

// The codes are the ones axios used, so form errors in the statistics stay
// comparable with those from before the switch to fetch.
export class SubmitError extends Error {
  code: SubmitErrorCode;

  constructor(code: SubmitErrorCode) {
    super(code);
    this.name = 'SubmitError';
    this.code = code;
  }
}

/** Posts JSON and rejects with a SubmitError on timeout, network failure or a non-2xx answer. */
export async function postJson(url: string, data: unknown, timeoutMs = 10000): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(data),
      signal: controller.signal,
    });
  } catch {
    throw new SubmitError(controller.signal.aborted ? 'ECONNABORTED' : 'ERR_NETWORK');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new SubmitError(response.status >= 500 ? 'ERR_BAD_RESPONSE' : 'ERR_BAD_REQUEST');
  }
}
