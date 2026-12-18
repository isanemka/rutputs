import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { Attribution } from '../lib/attribution';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

export type Role = 'admin' | 'cleaner';
export type CleanerStatus = 'pending' | 'active' | 'paused' | 'rejected';
export type PropertyType = 'house' | 'apartment';
export type CleaningSides = 'outside' | 'both' | 'all';
export type GeocodeStatus = 'pending' | 'ok' | 'not_found' | 'error' | 'disabled';
/** ok = panorama hittat, none = Google har ingen bild vid adressen, error = Google nekade eller svarade inte. */
export type StreetViewStatus = 'ok' | 'none' | 'error';

/**
 * Jobbets livscykel:
 * new → awaiting_bids → offer_sent → booked → done → invoiced → closed
 * Sidospår: needs_new_times (kunden hittade ingen tid), cancelled.
 */
export type JobStatus =
  | 'new'
  | 'awaiting_bids'
  | 'offer_sent'
  | 'needs_new_times'
  | 'booked'
  | 'done'
  | 'invoiced'
  | 'closed'
  | 'cancelled';

export type InvitationStatus = 'pending' | 'declined' | 'bid' | 'won' | 'lost' | 'withdrawn';
export type BidStatus = 'active' | 'accepted' | 'rejected' | 'withdrawn';
export type MessageChannel = 'sms' | 'email';
export type MessageStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'cancelled';

export interface CleanerServices {
  sprojs: boolean;
  balcony: boolean;
  highWindows: boolean;
}

export interface RutBuyer {
  /** Personnumret krypterat med PII_ENCRYPTION_KEY (AES-256-GCM). */
  pnrEnc: string;
  /** "19850101-XXXX", för visning utan att dekryptera. */
  pnrMasked: string;
  sharePercent: number;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  role: text('role').$type<Role>().notNull(),
  phone: text('phone').notNull().unique(),
  name: text('name'),
  email: text('email'),
  createdAt: createdAt(),
  lastLoginAt: ts('last_login_at'),
});

export const cleaners = pgTable('cleaners', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id).unique(),
  status: text('status').$type<CleanerStatus>().notNull().default('pending'),
  companyName: text('company_name').notNull(),
  orgNr: text('org_nr').notNull(),
  fSkatt: boolean('f_skatt').notNull().default(false),
  fSkattVerifiedAt: ts('f_skatt_verified_at'),
  contactName: text('contact_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  street: text('street'),
  postalCode: text('postal_code'),
  city: text('city'),
  coversAllAreas: boolean('covers_all_areas').notNull().default(false),
  /** Postnummerprefix som putsaren tar jobb i, t.ex. ["16", "175"]. */
  postalPrefixes: jsonb('postal_prefixes').$type<string[]>().notNull().default([]),
  services: jsonb('services')
    .$type<CleanerServices>()
    .notNull()
    .default({ sprojs: false, balcony: false, highWindows: false }),
  insuranceCompany: text('insurance_company'),
  insuranceConfirmed: boolean('insurance_confirmed').notNull().default(false),
  termsVersion: text('terms_version'),
  termsAcceptedAt: ts('terms_accepted_at'),
  dpaAcceptedAt: ts('dpa_accepted_at'),
  notes: text('notes'),
  createdAt: createdAt(),
  approvedAt: ts('approved_at'),
});

export const cleanerInvites = pgTable('cleaner_invites', {
  id: serial('id').primaryKey(),
  tokenSalt: text('token_salt').notNull(),
  name: text('name'),
  phone: text('phone'),
  email: text('email'),
  createdAt: createdAt(),
  expiresAt: ts('expires_at').notNull(),
  usedAt: ts('used_at'),
  revokedAt: ts('revoked_at'),
  cleanerId: integer('cleaner_id').references(() => cleaners.id),
});

export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone').notNull(),
    /** Putsaren som senast utförde ett jobb, för återkommande jobb framöver. */
    preferredCleanerId: integer('preferred_cleaner_id').references(() => cleaners.id),
    createdAt: createdAt(),
  },
  (t) => [index('customers_phone_idx').on(t.phone)]
);

export const properties = pgTable('properties', {
  id: serial('id').primaryKey(),
  customerId: integer('customer_id')
    .references(() => customers.id)
    .notNull(),
  street: text('street').notNull(),
  postalCode: text('postal_code').notNull(),
  city: text('city').notNull(),
  propertyType: text('property_type').$type<PropertyType>().notNull(),
  geocodeStatus: text('geocode_status').$type<GeocodeStatus>().notNull().default('pending'),
  lat: doublePrecision('lat'),
  lng: doublePrecision('lng'),
  formattedAddress: text('formatted_address'),
  panoId: text('pano_id'),
  heading: doublePrecision('heading'),
  streetViewStatus: text('street_view_status').$type<StreetViewStatus>(),
  /** Senaste Street View-försöket; styr omförsök oberoende av adressuppslaget (geocodedAt). */
  streetViewCheckedAt: ts('street_view_checked_at'),
  geocodedAt: ts('geocoded_at'),
  createdAt: createdAt(),
});

export const jobs = pgTable(
  'jobs',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => customers.id)
      .notNull(),
    propertyId: integer('property_id')
      .references(() => properties.id)
      .notNull(),
    status: text('status').$type<JobStatus>().notNull().default('new'),
    windowCount: integer('window_count').notNull(),
    cleaningSides: text('cleaning_sides').$type<CleaningSides>().notNull(),
    hasSprojs: boolean('has_sprojs').notNull().default(false),
    customerMessage: text('customer_message'),
    source: text('source').notNull().default('rutputs.nu'),
    sourcePage: text('source_page'),
    /** Var besökaren kom ifrån enligt rutputs.nu: landningssida, hänvisande sajt, UTM och annonsklick. */
    attribution: jsonb('attribution').$type<Attribution>(),
    /** Riktpris (ex moms) enligt inställningarna när jobbet skapades. */
    riktprisOre: integer('riktpris_ore').notNull(),
    bidDeadline: ts('bid_deadline'),
    noBidsAlertAt: ts('no_bids_alert_at'),

    chosenBidId: integer('chosen_bid_id'),
    markupOre: integer('markup_ore'),
    totalExVatOre: integer('total_ex_vat_ore'),
    totalInclVatOre: integer('total_incl_vat_ore'),
    rutDeductionOre: integer('rut_deduction_ore'),
    customerPaysOre: integer('customer_pays_ore'),
    useRut: boolean('use_rut').notNull().default(true),

    offerTokenSalt: text('offer_token_salt'),
    offerSentAt: ts('offer_sent_at'),
    offerExpiresAt: ts('offer_expires_at'),
    offerReminderAt: ts('offer_reminder_at'),
    offerExpiredAlertAt: ts('offer_expired_alert_at'),
    noTimeFitsAt: ts('no_time_fits_at'),
    noTimeFitsComment: text('no_time_fits_comment'),

    selectedSlotId: integer('selected_slot_id'),
    scheduledStart: ts('scheduled_start'),
    confirmedAt: ts('confirmed_at'),
    rutBuyers: jsonb('rut_buyers').$type<RutBuyer[]>(),
    accessInfo: text('access_info'),
    /** Kunden får inga utskick förrän jobbet är utfört (t.ex. ett jobb som bokades innan portalen fanns). */
    quietCustomer: boolean('quiet_customer').notNull().default(false),
    dayBeforeReminderAt: ts('day_before_reminder_at'),
    completionReminderAt: ts('completion_reminder_at'),
    completionAlertAt: ts('completion_alert_at'),

    completedAt: ts('completed_at'),
    workedMinutes: integer('worked_minutes'),
    /** Antal fönster som putsaren räknade vid klarmarkeringen (kundens uppgift står i windowCount). */
    countedWindowCount: integer('counted_window_count'),
    completionNote: text('completion_note'),
    invoicedAt: ts('invoiced_at'),
    cleanerInvoiceReceivedAt: ts('cleaner_invoice_received_at'),
    closedAt: ts('closed_at'),
    cancelledAt: ts('cancelled_at'),
    cancelReason: text('cancel_reason'),

    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [index('jobs_status_idx').on(t.status)]
);

export const jobInvitations = pgTable(
  'job_invitations',
  {
    id: serial('id').primaryKey(),
    jobId: integer('job_id')
      .references(() => jobs.id)
      .notNull(),
    cleanerId: integer('cleaner_id')
      .references(() => cleaners.id)
      .notNull(),
    tokenSalt: text('token_salt').notNull(),
    status: text('status').$type<InvitationStatus>().notNull().default('pending'),
    sentAt: ts('sent_at'),
    viewedAt: ts('viewed_at'),
    reminderSentAt: ts('reminder_sent_at'),
    declinedAt: ts('declined_at'),
    declineReason: text('decline_reason'),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('job_invitations_job_cleaner_idx').on(t.jobId, t.cleanerId)]
);

export const bids = pgTable(
  'bids',
  {
    id: serial('id').primaryKey(),
    jobId: integer('job_id')
      .references(() => jobs.id)
      .notNull(),
    cleanerId: integer('cleaner_id')
      .references(() => cleaners.id)
      .notNull(),
    invitationId: integer('invitation_id')
      .references(() => jobInvitations.id)
      .notNull(),
    priceExVatOre: integer('price_ex_vat_ore').notNull(),
    comment: text('comment'),
    status: text('status').$type<BidStatus>().notNull().default('active'),
    createdAt: createdAt(),
    updatedAt: ts('updated_at').notNull().defaultNow(),
  },
  (t) => [uniqueIndex('bids_invitation_idx').on(t.invitationId), index('bids_job_idx').on(t.jobId)]
);

export const bidSlots = pgTable(
  'bid_slots',
  {
    id: serial('id').primaryKey(),
    bidId: integer('bid_id')
      .references(() => bids.id, { onDelete: 'cascade' })
      .notNull(),
    startsAt: ts('starts_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('bid_slots_bid_idx').on(t.bidId)]
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    channel: text('channel').$type<MessageChannel>().notNull(),
    recipient: text('recipient').notNull(),
    subject: text('subject'),
    body: text('body').notNull(),
    kind: text('kind').notNull(),
    jobId: integer('job_id').references(() => jobs.id),
    cleanerId: integer('cleaner_id').references(() => cleaners.id),
    status: text('status').$type<MessageStatus>().notNull().default('queued'),
    sendAfter: ts('send_after').notNull().defaultNow(),
    sentAt: ts('sent_at'),
    attempts: integer('attempts').notNull().default(0),
    providerId: text('provider_id'),
    error: text('error'),
    createdAt: createdAt(),
  },
  (t) => [index('messages_outbox_idx').on(t.status, t.sendAfter), index('messages_job_idx').on(t.jobId)]
);

export const loginCodes = pgTable(
  'login_codes',
  {
    id: serial('id').primaryKey(),
    phone: text('phone').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: ts('expires_at').notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: ts('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('login_codes_phone_idx').on(t.phone)]
);

export const sessions = pgTable('sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: ts('expires_at').notNull(),
  createdAt: createdAt(),
});

export const jobEvents = pgTable(
  'job_events',
  {
    id: serial('id').primaryKey(),
    jobId: integer('job_id')
      .references(() => jobs.id)
      .notNull(),
    type: text('type').notNull(),
    message: text('message').notNull(),
    actor: text('actor').notNull().default('system'),
    data: jsonb('data'),
    createdAt: createdAt(),
  },
  (t) => [index('job_events_job_idx').on(t.jobId)]
);

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Cleaner = typeof cleaners.$inferSelect;
export type CleanerInvite = typeof cleanerInvites.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type Property = typeof properties.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type JobInvitation = typeof jobInvitations.$inferSelect;
export type Bid = typeof bids.$inferSelect;
export type BidSlot = typeof bidSlots.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type JobEvent = typeof jobEvents.$inferSelect;
