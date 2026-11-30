import { eq } from 'drizzle-orm';
import type { Executor } from '@/db';
import { settings } from '@/db/schema';
import { defaultPricing, type PricingSettings } from './pricing';

export interface TimingSettings {
  /** Hur länge putsarna har på sig att lämna bud. */
  bidWindowHours: number;
  /** Påminnelse till putsare som inte svarat. */
  bidReminderAfterHours: number;
  /** Påminnelse till kund som inte svarat på offerten. */
  offerReminderAfterHours: number;
  /** Hur länge offerten gäller. */
  offerValidHours: number;
  /** Klockslag dagen innan då påminnelsen skickas. */
  dayBeforeReminderHour: number;
  /** SMS till putsaren om jobbet inte är klarmarkerat så här länge efter starttid. */
  completionReminderAfterHours: number;
  /** Larm till dig om jobbet fortfarande inte är klarmarkerat. */
  completionAlertAfterHours: number;
  /** Inga SMS mellan quietStart och quietEnd (svensk tid). */
  quietStart: number;
  quietEnd: number;
}

export interface CompanySettings {
  legalName: string;
  orgNr: string;
  invoiceEmail: string;
  invoiceAddress: string;
  paymentTermsDays: number;
  /** Extra instruktioner som visas för putsarna, t.ex. vad fakturan ska innehålla. */
  invoiceInstructions: string;
  contactPhone: string;
}

export interface TermsSettings {
  version: string;
  cleanerAgreement: string;
  dataProcessingAgreement: string;
  customerTerms: string;
}

export interface AppSettings {
  pricing: PricingSettings;
  timing: TimingSettings;
  company: CompanySettings;
  terms: TermsSettings;
  /** Mobilnummer som får SMS om nya bud, larm m.m. */
  adminPhones: string[];
  adminEmail: string;
  /** Länk till Google-recension som skickas till kunden efter utfört jobb. Tom = skicka inte. */
  reviewUrl: string;
  /** Skicka nya förfrågningar automatiskt till putsarna i området. */
  autoSendInvitations: boolean;
}

export const defaultSettings: AppSettings = {
  pricing: defaultPricing,
  timing: {
    bidWindowHours: 3,
    bidReminderAfterHours: 1.5,
    offerReminderAfterHours: 24,
    offerValidHours: 72,
    dayBeforeReminderHour: 18,
    completionReminderAfterHours: 5,
    completionAlertAfterHours: 24,
    quietStart: 21,
    quietEnd: 7,
  },
  company: {
    legalName: 'Rutputs',
    orgNr: '',
    invoiceEmail: 'faktura@rutputs.nu',
    invoiceAddress: '',
    paymentTermsDays: 30,
    invoiceInstructions:
      'Fakturera efter utfört jobb. Ange jobbnumret (t.ex. #1042) som referens och belopp exklusive moms enligt ditt bud. Fakturan ska vara utan RUT-avdrag – det sköter Rutputs.',
    contactPhone: '0734-64 46 04',
  },
  terms: {
    version: '2026-12-utkast',
    cleanerAgreement: [
      'UTKAST – ersätt med ert eget underleverantörsavtal innan skarp drift.',
      '',
      '1. Du utför uppdrag som underleverantör till Rutputs och har giltig F-skatt och ansvarsförsäkring.',
      '2. Du lämnar pris exklusive moms. Rutputs sätter kundpriset och sköter fakturering och RUT-avdrag mot kunden.',
      '3. Kundskydd: du kontaktar inte kunder du fått via Rutputs för egna uppdrag, under avtalstiden och 12 månader efter.',
      '4. Du utför arbetet fackmässigt, på avtalad tid, och klarmarkerar jobbet i portalen efteråt.',
      '5. Skador du orsakar hos kund ersätts genom din ansvarsförsäkring.',
      '6. Du fakturerar Rutputs efter utfört jobb enligt faktureringsinstruktionerna.',
    ].join('\n'),
    dataProcessingAgreement: [
      'UTKAST – personuppgiftsbiträdesavtal.',
      '',
      'Rutputs är personuppgiftsansvarig för kunduppgifterna. Du är personuppgiftsbiträde och får bara använda uppgifterna för att lämna pris på och utföra uppdraget. Du sparar inte uppgifterna längre än nödvändigt, delar dem inte vidare och meddelar Rutputs utan dröjsmål om uppgifter kommit i orätta händer.',
    ].join('\n'),
    customerTerms: [
      'Genom att bekräfta beställer du fönsterputs enligt ovan till angivet pris.',
      'Rutputs fakturerar dig efter utfört arbete och ansöker om RUT-avdrag hos Skatteverket för din räkning. Om Skatteverket inte godkänner avdraget, helt eller delvis, betalar du mellanskillnaden.',
      'Behöver du boka om? Kontakta oss så snart som möjligt.',
    ].join('\n\n'),
  },
  adminPhones: [],
  adminEmail: 'kontakt@rutputs.nu',
  reviewUrl: '',
  autoSendInvitations: true,
};

const KEY = 'app';

function merge(saved: Partial<AppSettings> | undefined): AppSettings {
  const s = saved ?? {};
  return {
    ...defaultSettings,
    ...s,
    pricing: { ...defaultSettings.pricing, ...s.pricing },
    timing: { ...defaultSettings.timing, ...s.timing },
    company: { ...defaultSettings.company, ...s.company },
    terms: { ...defaultSettings.terms, ...s.terms },
  };
}

export async function getSettings(db: Executor): Promise<AppSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, KEY));
  return merge(row?.value as Partial<AppSettings> | undefined);
}

export async function saveSettings(db: Executor, next: AppSettings) {
  await db
    .insert(settings)
    .values({ key: KEY, value: next })
    .onConflictDoUpdate({ target: settings.key, set: { value: next, updatedAt: new Date() } });
}
