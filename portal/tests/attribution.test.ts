import { describe, expect, it } from 'vitest';
import { attributionSchema, channelOf, describeAttribution, groupSources, type SourceRow } from '@/lib/attribution';

describe('channelOf', () => {
  it('känner igen organisk sök, annonser, sociala medier, AI och direkt', () => {
    expect(channelOf({ referrer: 'www.google.com' })).toBe('Google (sök)');
    expect(channelOf({ referrer: 'www.google.se', clickIdType: 'gclid', clickId: 'abc' })).toBe('Google Ads');
    expect(channelOf({ utmSource: 'google', utmMedium: 'cpc' })).toBe('Google Ads');
    expect(channelOf({ utmSource: 'facebook', utmMedium: 'paid_social' })).toBe('Meta-annonser');
    expect(channelOf({ referrer: 'l.facebook.com' })).toBe('Facebook');
    expect(channelOf({ clickIdType: 'fbclid' })).toBe('Facebook/Instagram');
    expect(channelOf({ referrer: 'chatgpt.com' })).toBe('AI: ChatGPT');
    expect(channelOf({ referrer: 'gemini.google.com' })).toBe('AI: Gemini');
    expect(channelOf({ utmSource: 'nyhetsbrev', utmMedium: 'email' })).toBe('nyhetsbrev / email');
    expect(channelOf({ referrer: 'www.hitta.se' })).toBe('hitta.se');
    expect(channelOf({ landingPage: '/' })).toBe('Direkt');
    expect(channelOf(null)).toBe('Okänd');
  });
});

describe('describeAttribution', () => {
  it('sammanfattar kanal, landningssida och sidan före formuläret', () => {
    expect(describeAttribution({ referrer: 'www.google.com', landingPage: '/', previousPage: '/omrade/nacka' })).toBe(
      'Google (sök) · landade på / · formuläret via /omrade/nacka'
    );
    expect(describeAttribution({ landingPage: '/pris', previousPage: '/pris' })).toBe('Direkt · landade på /pris');
  });
});

describe('attributionSchema', () => {
  it('tar bara kända klick-id och korta värden', () => {
    expect(attributionSchema.safeParse({ clickIdType: 'gclid', clickId: 'x' }).success).toBe(true);
    expect(attributionSchema.safeParse({ clickIdType: 'okänd' }).success).toBe(false);
    expect(attributionSchema.safeParse({ landingPage: 'x'.repeat(301) }).success).toBe(false);
  });
});

describe('groupSources', () => {
  const row = (over: Partial<SourceRow>): SourceRow => ({
    source: 'rutputs.nu',
    status: 'awaiting_bids',
    attribution: { referrer: 'www.google.com', landingPage: '/omrade/bromma' },
    totalExVatOre: null,
    markupOre: null,
    ...over,
  });

  it('räknar förfrågningar, bokningar, omsättning och marginal per källa', () => {
    const groups = groupSources(
      [
        row({}),
        row({ status: 'done', totalExVatOre: 150000, markupOre: 30000 }),
        row({ status: 'cancelled', attribution: { landingPage: '/' } }),
        row({ attribution: null }),
        row({ source: 'manuell', attribution: null, status: 'booked', totalExVatOre: 90000, markupOre: 20000 }),
      ],
      (a) => channelOf(a)
    );
    expect(groups).toEqual([
      { key: 'Google (sök)', requests: 2, booked: 1, revenueOre: 150000, markupOre: 30000 },
      { key: 'Inlagt manuellt', requests: 1, booked: 1, revenueOre: 90000, markupOre: 20000 },
      { key: 'Direkt', requests: 1, booked: 0, revenueOre: 0, markupOre: 0 },
      { key: 'Okänd (före spårningen)', requests: 1, booked: 0, revenueOre: 0, markupOre: 0 },
    ]);
  });
});
