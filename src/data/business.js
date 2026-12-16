// Single source of truth for Rutputs business facts.
// Plain JS so it can be imported both by the Vue app (TS) and by the
// Node build scripts (via src/data/schema.js).

const business = {
  id: 'https://www.rutputs.nu/#business',
  name: 'Rutputs',
  url: 'https://www.rutputs.nu',
  logo: 'https://www.rutputs.nu/icons/main_logo.png',
  image: 'https://www.rutputs.nu/og-image.jpg',
  telephone: '+46734644604',
  // Formaterat telefonnummer för visning/llms.txt – härleds från telephone.
  phoneDisplay: '0734-64 46 04',
  email: 'kontakt@rutputs.nu',
  priceRange: 'från 499 SEK',
  // Keep in sync with the Google Business Profile (Mon–Fri 07–18). The same
  // hours twice: the short schema.org text form and the structured form.
  openingHours: 'Mo-Fr 07:00-18:00',
  openingHoursSpecification: {
    dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    opens: '07:00',
    closes: '18:00',
  },
  slogan: 'Rena fönster. Tydligt pris. Snabb bokning.',
  description:
    'Professionell fönsterputsning i Stockholm för privatpersoner och företag. Från 499 kr efter RUT-avdrag. Fönsterputsare i hela Stockholmsområdet.',
  // Service-area business: the Google Business Profile hides the address
  // and lists service areas instead, so the site names no base location and
  // no coordinates either – only the region the cleaners work in.
  address: {
    addressLocality: 'Stockholm',
    addressRegion: 'Stockholms län',
    addressCountry: 'SE',
  },
  // Aggregerat betyg härleds från omdömeslistan i reviews-content.js och bor
  // därför inte här – se ratingValue och reviewCount i den filen.

  // Profiler som binder ihop Rutputs som en igenkänd entitet (sameAs).
  googleBusinessUrl:
    'https://www.google.com/search?q=Rutputs&stick=H4sIAAAAAAAAAONgU1I1qDAxM7U0SDNONDQ1SDUxSkqzMqgwNzExMzdITDa1NLRMNTQyWsTKHlRaUlBaUgwAQ7U7RjMAAAA&mat=CajQ30ohy9Xe',
  sameAs: [
    'https://www.google.com/search?q=Rutputs&stick=H4sIAAAAAAAAAONgU1I1qDAxM7U0SDNONDQ1SDUxSkqzMqgwNzExMzdITDa1NLRMNTQyWsTKHlRaUlBaUgwAQ7U7RjMAAAA&mat=CajQ30ohy9Xe',
    'https://www.facebook.com/rutputspunktnu',
    'https://www.instagram.com/rutputs.nu/',
  ],
  knowsAbout: [
    'Fönsterputsning',
    'RUT-avdrag',
    'Fönsterputs för villa',
    'Fönsterputs för lägenhet',
    'Fönsterputs för företag',
    'Återkommande fönsterputs',
  ],
};

export default business;
