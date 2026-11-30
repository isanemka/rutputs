import { afterEach, describe, expect, it } from 'vitest';
import { env } from '@/lib/env';

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe('miljövariabler', () => {
  it('ett tomt PII_ENCRYPTION_KEY räknas som ej satt', () => {
    process.env.APP_SECRET = 'a'.repeat(40);
    process.env.PII_ENCRYPTION_KEY = '';
    expect(env.piiKey).toBe('a'.repeat(40));
  });
  it('embed-nyckeln faller aldrig tillbaka på serverns nyckel', () => {
    process.env.GOOGLE_MAPS_SERVER_KEY = 'server-key';
    delete process.env.GOOGLE_MAPS_EMBED_KEY;
    expect(env.googleEmbedKey).toBe('');
  });
  it('loggar bara SMS och mejl utanför produktion när inget är inställt', () => {
    delete process.env.ELKS_API_USER;
    delete process.env.AWS_REGION;
    expect(env.smsDriver).toBe('log');
    expect(env.emailDriver).toBe('log');
    process.env.SMS_DRIVER = '46elks';
    expect(env.smsDriver).toBe('46elks');
  });
});
