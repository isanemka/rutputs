import { describe, expect, it } from 'vitest';
import {
  formatPhone,
  isAdultForRut,
  normalizeOrgNr,
  normalizePhone,
  normalizePostalCode,
  parsePersonnummer,
  parsePostalPrefixes,
  postalCodeMatches,
} from '@/lib/validation';

describe('mobilnummer', () => {
  it('normaliserar svenska format', () => {
    expect(normalizePhone('070-123 45 67')).toBe('+46701234567');
    expect(normalizePhone('+46 70 123 45 67')).toBe('+46701234567');
    expect(normalizePhone('0046701234567')).toBe('+46701234567');
    expect(normalizePhone('+46 (0)70 123 45 67')).toBe('+46701234567');
    expect(normalizePhone('12345')).toBeNull();
    expect(formatPhone('+46701234567')).toBe('070-123 45 67');
  });
});

describe('personnummer', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  it('godtar giltiga nummer i olika format', () => {
    expect(parsePersonnummer('19811218-9876', now)?.normalized).toBe('198112189876');
    expect(parsePersonnummer('811218-9876', now)?.normalized).toBe('198112189876');
    expect(parsePersonnummer('8112189876', now)?.masked).toBe('19811218-XXXX');
  });
  it('avvisar fel kontrollsiffra och omöjliga datum', () => {
    expect(parsePersonnummer('19811218-9877', now)).toBeNull();
    expect(parsePersonnummer('19811318-9876', now)).toBeNull();
    expect(parsePersonnummer('abc', now)).toBeNull();
  });
  it('väljer sekel efter hela födelsedatumet, inte bara året', () => {
    // 99-åring som fyller 100 i december: kort form ska tolkas som 1926, inte 2026.
    expect(parsePersonnummer('261218-0006', now)?.normalized).toBe('192612180006');
    expect(parsePersonnummer('192612180006', now)?.normalized).toBe('192612180006');
  });
  it('kontrollerar 18-årsgränsen för RUT', () => {
    const p = parsePersonnummer('19811218-9876', now)!;
    expect(isAdultForRut(p, now)).toBe(true);
  });
});

describe('organisationsnummer', () => {
  it('kontrollerar kontrollsiffran', () => {
    expect(normalizeOrgNr('5560360793')).toBe('556036-0793');
    expect(normalizeOrgNr('556036-0794')).toBeNull();
  });
});

describe('postnummer och områden', () => {
  it('normaliserar och matchar prefix', () => {
    expect(normalizePostalCode('16830')).toBe('168 30');
    expect(parsePostalPrefixes('16, 175 ;19 16')).toEqual(['16', '175', '19']);
    expect(postalCodeMatches('168 30', ['16'])).toBe(true);
    expect(postalCodeMatches('177 31', ['175', '19'])).toBe(false);
  });
});
