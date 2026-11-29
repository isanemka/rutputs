import type { Executor } from '@/db';
import { jobEvents } from '@/db/schema';
import { env } from './env';
import { queueMessage } from './messaging/outbox';
import type { AppSettings } from './settings';
import { normalizePhone } from './validation';

export class FlowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FlowError';
  }
}

export const quietHours = (s: AppSettings) => ({ start: s.timing.quietStart, end: s.timing.quietEnd });

export function adminPhones(s: AppSettings) {
  const list = s.adminPhones.length ? s.adminPhones : env.adminPhones;
  return Array.from(new Set(list.map((p) => normalizePhone(p)).filter((p): p is string => !!p)));
}

export async function notifyAdmins(
  db: Executor,
  s: AppSettings,
  kind: string,
  body: string,
  jobId: number | null,
  now: Date
) {
  for (const phone of adminPhones(s)) {
    await queueMessage(db, { channel: 'sms', recipient: phone, body, kind, jobId }, now, quietHours(s));
  }
}

export async function addEvent(
  db: Executor,
  jobId: number,
  type: string,
  message: string,
  actor = 'system',
  data?: Record<string, unknown>
) {
  await db.insert(jobEvents).values({ jobId, type, message, actor, data: data ?? null });
}
