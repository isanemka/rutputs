import type { CleaningSides, PropertyType } from '@/db/schema';
import { formatKr } from './money';
import { sidesLabel } from './pricing';
import { formatSlot } from './time';
import { formatPhone } from './validation';
import { jobRef } from './urls';

/**
 * Alla SMS- och mejltexter. SMS hålls korta (160 tecken = 1 SMS; å, ä, ö
 * ryms i GSM-teckenuppsättningen) och innehåller alltid en länk.
 */

export const propertyLabel = (t: PropertyType) => (t === 'house' ? 'Villa/radhus' : 'Lägenhet');

interface JobSummary {
  id: number;
  windowCount: number;
  cleaningSides: CleaningSides;
  hasSprojs: boolean;
  propertyType: PropertyType;
  city: string;
}

const short = (j: JobSummary) =>
  `${propertyLabel(j.propertyType)}, ${j.windowCount} fönster${j.hasSprojs ? ' m. spröjs' : ''}, ${j.city}`;

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export const tpl = {
  loginCode: (code: string) => `Din kod till Rutputs: ${code}\nGäller i 10 minuter.`,

  cleanerInvitationSms: (j: JobSummary, link: string) =>
    `Ny förfrågan ${jobRef(j.id)}: ${short(j)}. Lämna pris och tider: ${link}`,

  cleanerInvitationEmail: (j: JobSummary, street: string, link: string) => ({
    subject: `Ny förfrågan ${jobRef(j.id)} – ${j.city}`,
    body: [
      `Hej!`,
      ``,
      `Rutputs har en ny förfrågan som passar ditt område.`,
      ``,
      `${propertyLabel(j.propertyType)}, ${street}, ${j.city}`,
      `${j.windowCount} fönster – ${sidesLabel(j.cleaningSides)}${j.hasSprojs ? ', spröjs' : ''}`,
      ``,
      `Lämna ditt pris (exkl. moms) och 1–3 tider som passar här:`,
      link,
      ``,
      `/Rutputs`,
    ].join('\n'),
  }),

  cleanerBidReminder: (j: JobSummary, link: string) =>
    `Påminnelse: förfrågan ${jobRef(j.id)} (${j.city}) väntar på ditt pris. ${link}`,

  cleanerWonSms: (
    j: JobSummary,
    d: { start: Date; street: string; customerName: string; customerPhone: string },
    link: string
  ) =>
    `Du har fått jobb ${jobRef(j.id)}! ${formatSlot(d.start)}, ${d.street}, ${j.city}. Kund: ${firstName(d.customerName)}, ${formatPhone(d.customerPhone)}. Allt om jobbet: ${link}`,

  cleanerWonEmail: (
    j: JobSummary,
    d: {
      start: Date;
      street: string;
      postalCode: string;
      customerName: string;
      customerPhone: string;
      customerEmail: string;
      accessInfo: string | null;
      customerMessage: string | null;
      priceExVat: number;
    },
    link: string
  ) => ({
    subject: `Bokat: jobb ${jobRef(j.id)} ${formatSlot(d.start)}`,
    body: [
      `Du har fått jobbet!`,
      ``,
      `Tid: ${formatSlot(d.start)}`,
      `Adress: ${d.street}, ${d.postalCode} ${j.city}`,
      `Kund: ${d.customerName}, ${formatPhone(d.customerPhone)}, ${d.customerEmail}`,
      `Jobb: ${propertyLabel(j.propertyType)}, ${j.windowCount} fönster – ${sidesLabel(j.cleaningSides)}${j.hasSprojs ? ', spröjs' : ''}`,
      `Ditt pris: ${formatKr(d.priceExVat)} exkl. moms`,
      d.accessInfo ? `Portkod/info: ${d.accessInfo}` : null,
      d.customerMessage ? `Kundens meddelande: ${d.customerMessage}` : null,
      ``,
      `Klarmarkera jobbet här när du är klar:`,
      link,
      ``,
      `/Rutputs`,
    ]
      .filter((l) => l !== null)
      .join('\n'),
  }),

  cleanerLost: (j: JobSummary) =>
    `Jobb ${jobRef(j.id)} (${j.city}) gick till någon annan den här gången. Tack för ditt pris! /Rutputs`,

  cleanerNeedsNewTimes: (j: JobSummary, link: string) =>
    `Kunden för jobb ${jobRef(j.id)} (${j.city}) hittade ingen tid som passar. Föreslå nya tider: ${link}`,

  cleanerDayBefore: (j: JobSummary, d: { start: Date; street: string }, link: string) =>
    `Påminnelse: fönsterputs ${formatSlot(d.start)} – ${d.street}, ${j.city} (${jobRef(j.id)}). ${link}`,

  cleanerCompletionReminder: (j: JobSummary, street: string, link: string) =>
    `Glöm inte att klarmarkera jobb ${jobRef(j.id)} (${street}) när det är gjort: ${link}`,

  cleanerCancelled: (j: JobSummary, start: Date | null) =>
    `Jobb ${jobRef(j.id)} (${j.city}${start ? `, ${formatSlot(start)}` : ''}) är avbokat. Hör av dig om du har frågor. /Rutputs`,

  customerOfferSms: (name: string, priceText: string, link: string) =>
    `Hej ${firstName(name)}! Ditt pris för fönsterputs: ${priceText}. Välj tid och boka här: ${link} /Rutputs`,

  customerOfferEmail: (
    name: string,
    j: JobSummary,
    d: { priceText: string; fullPrice: number; slots: Date[]; validUntil: Date },
    link: string
  ) => ({
    subject: `Din offert från Rutputs – ${d.priceText}`,
    body: [
      `Hej ${firstName(name)}!`,
      ``,
      `Tack för din förfrågan. Här är ditt pris:`,
      ``,
      `${propertyLabel(j.propertyType)}, ${j.windowCount} fönster – ${sidesLabel(j.cleaningSides)}${j.hasSprojs ? ', spröjs' : ''}`,
      `Pris: ${d.priceText} (${formatKr(d.fullPrice)} inkl. moms före RUT-avdrag)`,
      ``,
      `Lediga tider:`,
      ...d.slots.map((s) => `• ${formatSlot(s)}`),
      ``,
      `Välj tid och bekräfta här:`,
      link,
      ``,
      `Erbjudandet gäller till ${formatSlot(d.validUntil)}.`,
      ``,
      `Vänliga hälsningar`,
      `Rutputs`,
    ].join('\n'),
  }),

  customerOfferReminder: (name: string, link: string) =>
    `Hej ${firstName(name)}! Påminnelse om din offert på fönsterputs – välj tid här: ${link} /Rutputs`,

  customerBookedSms: (start: Date) =>
    `Tack för din bokning! Fönsterputsen är bokad ${formatSlot(start)}. Vi skickar en påminnelse dagen innan. /Rutputs`,

  customerBookedEmail: (
    name: string,
    j: JobSummary,
    d: { start: Date; street: string; customerPays: number; fullPrice: number; useRut: boolean },
    link: string
  ) => ({
    subject: `Bokningsbekräftelse – ${formatSlot(d.start)}`,
    body: [
      `Hej ${firstName(name)}!`,
      ``,
      `Din fönsterputs är bokad.`,
      ``,
      `Tid: ${formatSlot(d.start)}`,
      `Adress: ${d.street}, ${j.city}`,
      `Jobb: ${propertyLabel(j.propertyType)}, ${j.windowCount} fönster – ${sidesLabel(j.cleaningSides)}${j.hasSprojs ? ', spröjs' : ''}`,
      d.useRut
        ? `Pris: ${formatKr(d.customerPays)} efter RUT-avdrag (${formatKr(d.fullPrice)} inkl. moms före avdrag)`
        : `Pris: ${formatKr(d.customerPays)} inkl. moms`,
      ``,
      `Faktura skickas efter utfört arbete.`,
      `Din bokning: ${link}`,
      ``,
      `Vänliga hälsningar`,
      `Rutputs`,
    ].join('\n'),
  }),

  customerDayBefore: (start: Date) =>
    `Påminnelse: vi kommer och putsar dina fönster ${formatSlot(start)}. Frågor? Svara på mejlet eller ring oss. /Rutputs`,

  customerThanks: (name: string, reviewUrl: string) =>
    reviewUrl
      ? `Tack ${firstName(name)}, nu är fönstren putsade! Vi blir glada för ett omdöme: ${reviewUrl} /Rutputs`
      : `Tack ${firstName(name)}, nu är fönstren putsade! Faktura kommer inom kort. /Rutputs`,

  customerNewTimesPending: () =>
    `Tack! Vi ber putsaren om nya tider och hör av oss snart. /Rutputs`,

  customerCancelled: (start: Date | null) =>
    `Din fönsterputs${start ? ` ${formatSlot(start)}` : ''} är avbokad. Hör av dig om du vill boka en ny tid. /Rutputs`,

  adminNewJob: (j: JobSummary, invited: number, link: string) =>
    invited > 0
      ? `Ny förfrågan ${jobRef(j.id)}: ${short(j)}. Skickad till ${invited} putsare. ${link}`
      : `Ny förfrågan ${jobRef(j.id)}: ${short(j)}. Ingen putsare täcker området – välj manuellt: ${link}`,

  adminNewBid: (j: JobSummary, company: string, priceExVat: number, customerPays: number, range: string, link: string) =>
    `Bud på ${jobRef(j.id)}: ${formatKr(priceExVat)} exkl. moms från ${company}. Kunden betalar ${formatKr(customerPays)} efter RUT – ${range}. ${link}`,

  adminNoBids: (j: JobSummary, link: string) =>
    `Inga bud på ${jobRef(j.id)} (${j.city}) inom budtiden. ${link}`,

  adminBooked: (j: JobSummary, start: Date, company: string, link: string) =>
    `Bokat ${jobRef(j.id)}: ${formatSlot(start)} med ${company}. ${link}`,

  adminNoTimeFits: (j: JobSummary, comment: string | null, link: string) =>
    `Kunden på ${jobRef(j.id)} hittade ingen tid${comment ? `: "${comment.slice(0, 60)}"` : ''}. Putsaren är ombedd att föreslå nya. ${link}`,

  adminOfferExpired: (j: JobSummary, link: string) =>
    `Offerten på ${jobRef(j.id)} har gått ut utan svar från kunden. ${link}`,

  adminDone: (j: JobSummary, workedMinutes: number, countedWindows: number | null, link: string) => {
    const windows = countedWindows
      ? `, ${countedWindows} fönster${countedWindows !== j.windowCount ? ` – kunden angav ${j.windowCount}` : ''}`
      : '';
    return `Jobb ${jobRef(j.id)} är klart (${(workedMinutes / 60).toLocaleString('sv-SE', { maximumFractionDigits: 2 })} h${windows}). Dags att fakturera: ${link}`;
  },

  adminCompletionOverdue: (j: JobSummary, company: string, link: string) =>
    `Jobb ${jobRef(j.id)} (${company}) är inte klarmarkerat ett dygn efter starttid. ${link}`,

  adminCleanerSignup: (company: string, link: string) =>
    `${company} har fyllt i sin putsarprofil och väntar på godkännande: ${link}`,

  cleanerInviteSms: (name: string | null, link: string) =>
    `Hej${name ? ` ${firstName(name)}` : ''}! Du är inbjuden att bli putsare hos Rutputs. Fyll i dina uppgifter här: ${link}`,

  cleanerApproved: (link: string) =>
    `Välkommen till Rutputs! Nu får du förfrågningar via SMS. Här loggar du in och ser dina jobb: ${link}`,

  cleanerOnboardingEmail: (
    contactName: string,
    company: {
      legalName: string;
      orgNr: string;
      invoiceEmail: string;
      invoiceAddress: string;
      paymentTermsDays: number;
      invoiceInstructions: string;
    }
  ) => ({
    subject: 'Välkommen till Rutputs – så fakturerar du oss',
    body: [
      `Hej ${firstName(contactName)}!`,
      ``,
      `Tack för att du registrerade dig. Vi går igenom dina uppgifter och hör av oss när du är godkänd.`,
      ``,
      `Så fakturerar du Rutputs:`,
      `${company.legalName}${company.orgNr ? `, org.nr ${company.orgNr}` : ''}`,
      company.invoiceAddress ? `Adress: ${company.invoiceAddress}` : null,
      `Faktura skickas till: ${company.invoiceEmail}`,
      `Betalningsvillkor: ${company.paymentTermsDays} dagar`,
      ``,
      company.invoiceInstructions,
      ``,
      `/Rutputs`,
    ]
      .filter((l) => l !== null)
      .join('\n'),
  }),
};

export type { JobSummary };
