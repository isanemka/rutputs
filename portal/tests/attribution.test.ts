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

  it('räknar bara Googles sökadresser som sök', () => {
    expect(channelOf({ referrer: 'www.google.se' })).toBe('Google (sök)');
    expect(channelOf({ referrer: 'google.co.uk' })).toBe('Google (sök)');
    expect(channelOf({ referrer: 'mail.google.com' })).toBe('mail.google.com');
    expect(channelOf({ referrer: 'calendar.google.com' })).toBe('calendar.google.com');
  });

  it('matchar Meta exakt i annonser och känner igen fbclid där', () => {
    expect(channelOf({ utmSource: 'digital', utmMedium: 'cpc' })).toBe('Annons: digital');
    expect(channelOf({ utmSource: 'ig', utmMedium: 'paid_social' })).toBe('Meta-annonser');
    expect(channelOf({ utmSource: 'vinterkampanj', utmMedium: 'paid', clickIdType: 'fbclid', clickId: 'x' })).toBe(
      'Meta-annonser'
    );
  });

  it('lägger taggade organiska och sociala besök i samma kanal som otaggade', () => {
    expect(channelOf({ utmSource: 'google', utmMedium: 'organic' })).toBe('Google (sök)');
    expect(channelOf({ utmSource: 'facebook', utmMedium: 'social' })).toBe('Facebook');
    expect(channelOf({ utmSource: 'instagram.com', utmMedium: 'social' })).toBe('Instagram');
    expect(channelOf({ utmSource: 'google', utmMedium: 'email' })).toBe('google / email');
    expect(channelOf({ utmSource: '__proto__', utmMedium: 'social' })).toBe('__proto__ / social');
    expect(channelOf({ utmSource: 'constructor', utmMedium: 'organic' })).toBe('constructor / organic');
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

  it('nekar tecken som PostgreSQL inte kan spara i jsonb', () => {
    expect(attributionSchema.safeParse({ utmCampaign: 'vinter\u0000' }).success).toBe(false);
    expect(attributionSchema.safeParse({ utmCampaign: 'vinter\uD83D' }).success).toBe(false);
    expect(attributionSchema.safeParse({ utmCampaign: 'vinter 🪟' }).success).toBe(true);
  });
});

describe('groupSources', () => {
  const row = (over: Partial<SourceRow>): SourceRow => ({
    source: 'rutputs.nu',
    createdAt: new Date('2026-12-20T10:00:00Z'),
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
        row({ attribution: null, createdAt: new Date('2026-11-01T10:00:00Z') }),
        row({ attribution: null }),
        row({ source: 'manuell', attribution: null, status: 'booked', totalExVatOre: 90000, markupOre: 20000 }),
      ],
      (a) => channelOf(a),
      new Date('2026-12-18T12:00:00Z')
    );
    expect(groups).toEqual([
      { key: 'Google (sök)', requests: 2, booked: 1, revenueOre: 150000, markupOre: 30000 },
      { key: 'Inlagt manuellt', requests: 1, booked: 1, revenueOre: 90000, markupOre: 20000 },
      { key: 'Direkt', requests: 1, booked: 0, revenueOre: 0, markupOre: 0 },
      { key: 'Okänd (före spårningen)', requests: 1, booked: 0, revenueOre: 0, markupOre: 0 },
      { key: 'Okänd (ingen källa sparad)', requests: 1, booked: 0, revenueOre: 0, markupOre: 0 },
    ]);
  });

  it('räknar allt utan källa som före spårningen när ingen förfrågan har haft någon', () => {
    const groups = groupSources([row({ attribution: null })], (a) => channelOf(a), null);
    expect(groups.map((g) => g.key)).toEqual(['Okänd (före spårningen)']);
  });
});
