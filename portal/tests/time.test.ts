import { describe, expect, it } from 'vitest';
import { dayBeforeAt, formatSlot, nextAllowedSendTime, stockholmDateTime } from '@/lib/time';

const quiet = { start: 21, end: 7 };

describe('tysta timmar', () => {
  it('skjuter upp kvällsutskick till nästa morgon kl 07', () => {
    // 22:30 svensk vintertid = 21:30 UTC
    expect(nextAllowedSendTime(new Date('2026-12-01T21:30:00Z'), quiet).toISOString()).toBe('2026-12-02T06:00:00.000Z');
  });
  it('skjuter upp nattutskick till samma morgon', () => {
    expect(nextAllowedSendTime(new Date('2026-12-02T01:00:00Z'), quiet).toISOString()).toBe('2026-12-02T06:00:00.000Z');
  });
  it('låter dagtid passera', () => {
    const at = new Date('2026-12-02T11:00:00Z');
    expect(nextAllowedSendTime(at, quiet)).toBe(at);
  });
  it('hanterar övergången till sommartid', () => {
    // 28 mars 22:00 vintertid → 29 mars 07:00 sommartid (05:00 UTC)
    expect(nextAllowedSendTime(new Date('2026-03-28T21:00:00Z'), quiet).toISOString()).toBe('2026-03-29T05:00:00.000Z');
  });
});

describe('svensk tid', () => {
  it('tolkar lokal tid rätt både vinter och sommar', () => {
    expect(stockholmDateTime('2026-12-03', '09:00')?.toISOString()).toBe('2026-12-03T08:00:00.000Z');
    expect(stockholmDateTime('2026-07-01', '09:00')?.toISOString()).toBe('2026-07-01T07:00:00.000Z');
    expect(stockholmDateTime('2026-02-30', '09:00')).toBeNull();
  });
  it('räknar ut påminnelsetiden dagen innan', () => {
    const start = stockholmDateTime('2026-12-03', '09:00')!;
    expect(dayBeforeAt(start, 18).toISOString()).toBe('2026-12-02T17:00:00.000Z');
  });
  it('formaterar tider på svenska', () => {
    expect(formatSlot(stockholmDateTime('2026-12-03', '09:00')!)).toBe('tor 3 dec kl 09:00');
  });
});
