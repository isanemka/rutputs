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
    // Tomt värde (t.ex. "PII_ENCRYPTION_KEY=" från .env.example) räknas som ej satt.
    return process.env.PII_ENCRYPTION_KEY || required('APP_SECRET', DEV_SECRET);
  },
  get intakeSecret() {
    return required('INTAKE_SECRET', 'dev-intake-secret');
  },
  get cronSecret() {
    return process.env.CRON_SECRET ?? '';
  },
  /**
   * Utan uppgifter loggas SMS bara – men i produktion bara om SMS_DRIVER=log
   * är satt uttryckligen. Annars misslyckas utskicket och syns som misslyckat
   * i admin, i stället för att markeras som skickat utan att ha gått iväg.
   */
  get smsDriver(): '46elks' | 'log' {
    const explicit = process.env.SMS_DRIVER;
    if (explicit === '46elks' || explicit === 'log') return explicit;
    return this.smsConfigured || isProd ? '46elks' : 'log';
  },
  get smsConfigured() {
    return !!(process.env.ELKS_API_USER && process.env.ELKS_API_PASSWORD);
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
  /** Som smsDriver: i produktion krävs SES om inte EMAIL_DRIVER=log är satt. */
  get emailDriver(): 'ses' | 'log' {
    const explicit = process.env.EMAIL_DRIVER;
    if (explicit === 'ses' || explicit === 'log') return explicit;
    return this.emailConfigured || isProd ? 'ses' : 'log';
  },
  get emailConfigured() {
    return !!(process.env.AWS_REGION && process.env.SES_FROM_EMAIL);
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
  /**
   * Nyckeln hamnar i iframe-adresser i webbläsaren, så den faller aldrig
   * tillbaka på serverns nyckel. Utan den visas bara länken till Google Maps.
   */
  get googleEmbedKey() {
    return process.env.GOOGLE_MAPS_EMBED_KEY || '';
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
