/**
 * Miljövariabler. Läses lazy så att `next build` fungerar utan hemligheter;
 * det som saknas i produktion ger fel först när det behövs.
 */

const isProd = process.env.NODE_ENV === 'production';

const DEV_SECRET = 'dev-secret-change-me-dev-secret-change-me';

function required(name: string, devFallback?: string): string {
  const value = process.env[name];
  if (value) return value;
  if (!isProd && devFallback !== undefined) return devFallback;
  throw new Error(`Miljövariabeln ${name} saknas`);
}

export const env = {
  get appUrl() {
    return (process.env.APP_URL ?? 'http://localhost:3100').replace(/\/$/, '');
  },
  get appSecret() {
    const secret = required('APP_SECRET', DEV_SECRET);
    if (secret.length < 32) throw new Error('APP_SECRET måste vara minst 32 tecken');
    return secret;
  },
  get piiKey() {
    return process.env.PII_ENCRYPTION_KEY ?? required('APP_SECRET', DEV_SECRET);
  },
  get intakeSecret() {
    return required('INTAKE_SECRET', 'dev-intake-secret');
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? '';
  },
  get smsDriver(): '46elks' | 'log' {
    const explicit = process.env.SMS_DRIVER;
    if (explicit === '46elks' || explicit === 'log') return explicit;
    return process.env.ELKS_API_USER && process.env.ELKS_API_PASSWORD ? '46elks' : 'log';
  },
  get elksUser() {
    return required('ELKS_API_USER');
  },
  get elksPassword() {
    return required('ELKS_API_PASSWORD');
  },
  /** Avsändarnamn i SMS, högst 11 tecken (A–Z, 0–9). */
  get smsFrom() {
    return process.env.SMS_FROM ?? 'Rutputs';
  },
  get emailDriver(): 'ses' | 'log' {
    const explicit = process.env.EMAIL_DRIVER;
    if (explicit === 'ses' || explicit === 'log') return explicit;
    return process.env.AWS_REGION && process.env.SES_FROM_EMAIL ? 'ses' : 'log';
  },
  get sesFrom() {
    return required('SES_FROM_EMAIL');
  },
  get awsRegion() {
    return required('AWS_REGION');
  },
  get googleServerKey() {
    return process.env.GOOGLE_MAPS_SERVER_KEY ?? '';
  },
  get googleEmbedKey() {
    return process.env.GOOGLE_MAPS_EMBED_KEY ?? process.env.GOOGLE_MAPS_SERVER_KEY ?? '';
  },
  /** Kommaseparerade mobilnummer som får logga in som admin. */
  get adminPhones() {
    return (process.env.ADMIN_PHONES ?? '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  },
  get isProd() {
    return isProd;
  },
};
