// Kundomdömen hämtade från Google Business-profilen för Rutputs.
// Plain JS så att listan kan läsas både av Vue-appen (reviews.ts) och av
// sidregistret som byggskripten läser (src/data/site-pages.js, src/data/schema.js).
//
// Texterna är ordagranna citat och ska inte redigeras – hämta nya omdömen
// från Google i stället. Listan ligger nyast först; nya omdömen läggs överst.
// Datumen är ungefärliga när Google bara visar ålder i veckor.

const reviews = [
  {
    author: 'Anna Mörlin',
    rating: 5,
    text: 'Vi är verkligen så nöjda med Rutputs! Stefan som är jättetrevlig var hemma hos oss och gjorde så fint! Rekommenderar ❤️',
    date: '2026-12-11',
  },
  {
    author: 'Birgitta Kaasik',
    rating: 5,
    text: 'Superduktig fönsterputsare . Nu blänkande fönster . Tack !',
    date: '2026-06-14',
  },
  {
    author: 'Gylle Tandvård',
    authorType: 'Organization',
    rating: 5,
    text: 'Smidigt samarbete och väl utfört jobb.',
    date: '2026-05-31',
  },
  {
    author: 'Linda',
    rating: 5,
    text: 'Toppen! Är supernöjd med fönsterputsningen🌟 Dessutom väldigt bra pris!',
    date: '2026-05-24',
  },
  {
    author: 'Ulla S.',
    rating: 5,
    text: 'Aldrig haft så fina fönster tidigare.',
    date: '2026-04-25',
  },
  {
    author: 'Delina Le Nguyen',
    rating: 5,
    text: 'Jättenoga putsade. Det blev mycket rent och snyggt. Tack för det!',
    date: '2026-04-25',
  },
];

// Det aggregerade betyget härleds från listan ovan i stället för att skrivas
// in för hand. Annars kan reviewCount hamna ur synk med antalet Review-noder
// i den strukturerade datan, och då motsäger markupen sig själv.
//
// Vill du någon gång låta aggregatet spegla alla omdömen på Google i stället
// för de som listas här, sätt värdena manuellt – men lägg då till omdömena i
// listan också, annars är det just den motsägelsen som uppstår.
export const reviewCount = reviews.length;

export const ratingValue =
  reviews.length > 0
    ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
    : 0;

export default reviews;
