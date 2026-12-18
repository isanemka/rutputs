# Rutputs portal

Förmedlar förfrågningar från rutputs.nu till anslutna fönsterputsare, samlar in bud, skickar offert till kunden, bokar jobbet och sköter påminnelser. Next.js-app (App Router) med Postgres (Neon), SMS via 46elks och mejl via Amazon SES.

## Flödet

1. **Förfrågan.** Offertformuläret på rutputs.nu (`api/kontakt-handler.js`) postar till `/api/intake`. Portalen skapar kund, adress och jobb, räknar fram riktpriset, slår upp adressen (Google Geocoding och Street View) och skickar ett SMS med länk till de aktiva putsarna som täcker postnumret.
2. **Bud.** Putsaren öppnar länken (`/j/<token>`), ser jobbet, Street View och satellitbild, och lämnar pris exkl. moms plus 1–3 starttider. Du får SMS om varje bud.
3. **Offert.** I admin (`/admin/jobb/<id>`) ser du alla bud bredvid varandra, med kr/fönster och avvikelse mot riktpriset. Pålägget föreslås med din formel och kan ändras innan du skickar. Kunden får SMS och mejl med en länk (`/o/<token>`).
4. **Bokning.** Kunden väljer en av putsarens tider, anger personnummer för RUT (krypterat i databasen) och bokar. Putsaren som vann får full information, de andra får besked. Passar ingen tid ber putsaren om nya tider, och kunden får en ny offert automatiskt.
5. **Påminnelser.** Cron var 15:e minut (`/api/cron`). Var 15:e minut, inte tätare, så att Neons databas hinner pausa mellan körningarna och gratisplanen räcker. SMS och mejl skickas ändå direkt när något händer; cron tar påminnelser och omförsök:
   - påminnelse till putsare som inte svarat
   - larm om budtiden gått ut utan bud
   - påminnelse till kunden om offerten och larm när den gått ut
   - SMS till putsare och kund dagen innan
   - påminnelse om klarmarkering 5 h efter starttid
   - larm till dig efter 24 h
6. **Klart.** Putsaren klarmarkerar och anger arbetad tid (behövs för RUT) och hur många fönster som putsades. Antalet visas i admin bredvid kundens uppgift, och när någon hör av sig från samma bostad igen syns vad putsaren räknade senast. För villor räknas alla förfrågningar till adressen. För lägenheter räknas bara samma kunds förfrågningar, eftersom adressen inte skiljer grannarna åt. Du får ett fakturaunderlag för Fortnox, och kunden får ett tack-SMS, gärna med recensionslänk.

**Källor:** varje förfrågan från rutputs.nu har med var besöket kom ifrån: landningssida, sidan före formuläret, hänvisande sajt (till exempel Google), UTM-taggar och annonsklick (`gclid`). Det syns som **Källa** på jobbet och samlat under **Källor** i admin, med förfrågningar, bokningar, omsättning och marginal per kanal, landningssida, sida före formuläret och kampanj. Jobb som lagts in manuellt räknas för sig. Kanalen räknas fram i `src/lib/attribution.ts`.

**Bokat utanför portalen:** jobb som redan är bokade, till exempel per telefon, läggs in under **Jobb → + Lägg in bokat jobb**. Där anger du kund, adress, putsare, tid, putsarens pris och vad kunden ska betala. Putsaren får bekräftelsen med kundens uppgifter direkt. Kunden får som standard inget förrän jobbet är utfört (tack-SMS:et).

Inga SMS skickas under tysta timmar (21–07 som standard), utom inloggningskoder.

Inloggningen sker med en engångskod via SMS. Den förnyas när portalen används, så en ny kod behövs bara på en ny enhet, efter utloggning eller efter 90 dagar utan besök (och senast efter ett år). Putsarna behöver sällan logga in: länkarna i deras SMS öppnar jobbet direkt. Koden maskeras i meddelandeloggen när den har skickats. Alla tider, belopp, avtal och texter till putsarna ställs in under **Inställningar** i admin.

### Pris

- **Hemsidans intervall (huvudkontroll):** kundpriset efter RUT jämförs med intervallet på rutputs.nu/pris: lägenhet 499–1 199 kr, villa/radhus 799–2 199 kr. Varje bud markeras som inom, över eller under intervallet.
- **Riktpris (jämförelse):** 100 kr exkl. moms per fönster för 4 sidor, alltså 25 kr per sida. Spröjs ger +50 %. Visas som kr/fönster bredvid buden.
- **Pålägg:** 150 kr + 10 % av budet, minst 200 kr och högst 500 kr, exkl. moms.
- **Kundpris:** (bud + pålägg) × 1,25 i moms. Efter RUT betalar kunden hälften, avrundat uppåt till hela tiotal. Avrundningen läggs på pålägget.
- **Golv:** kunden betalar aldrig mindre än hemsidans lägsta pris för bostadstypen (799 kr för villa, 499 kr för lägenhet). Blir priset lägre höjs pålägget, även över taket på 500 kr.

Exempel: bud 1 450 kr → pålägg 295 kr → 2 181,25 kr inkl. moms → kunden betalar 1 100 kr efter RUT, och din marginal blir 310 kr.

## Utveckling

```bash
cd portal
npm install
cp .env.example .env.local   # fyll i ADMIN_PHONES med ditt nummer
npm run dev                  # http://localhost:3100
npm test                     # enhetstester + hela flödet mot en inbyggd databas
```

Utan `DATABASE_URL` används en inbyggd Postgres (PGlite) i `.data/pglite`. Utan 46elks- och SES-nycklar skrivs SMS och mejl i terminalen, inloggningskoden också. Logga in på `/logga-in` med numret i `ADMIN_PHONES`.

Ändrar du `src/db/schema.ts` skapar du en ny migrering med `npm run db:generate`.

## Driftsättning (Vercel)

1. **Databas:** skapa en Postgres-databas i Neon och kopiera anslutningssträngen (pooled) till `DATABASE_URL`.
2. **Vercel-projekt:** skapa ett nytt projekt från samma repo med **Root Directory = `portal`**. `vercel.json` här sätter cron var 15:e minut, vilket kräver Pro. Bygget kör migreringarna automatiskt.
3. **Miljövariabler:** lägg in dem enligt `.env.example`. `APP_SECRET`, `INTAKE_SECRET` och `CRON_SECRET` är långa slumpsträngar.
4. **Domän:** koppla `app.rutputs.nu` till projektet.
5. **rutputs.nu:** sätt `PORTAL_INTAKE_URL=https://app.rutputs.nu/api/intake` och `PORTAL_INTAKE_SECRET` (samma som `INTAKE_SECRET`) i sajtens Vercel-projekt.
6. **46elks:** skapa ett konto och lägg in API-användare och lösenord. Avsändarnamnet `Rutputs` fungerar direkt.
7. **Google Cloud:** aktivera Geocoding API, Street View Static API och Maps Embed API.
   - Serverns nyckel (`GOOGLE_MAPS_SERVER_KEY`) begränsas till de två första API:erna.
   - Embed-nyckeln (`GOOGLE_MAPS_EMBED_KEY`) begränsas till hänvisningen `https://app.rutputs.nu/*`.
8. **Igång:** logga in, gå till **Inställningar** och fyll i företagsuppgifter och avtal. Bjud sedan in putsarna under **Putsare**.

## Struktur

| Sökväg | Innehåll |
| --- | --- |
| `src/lib/jobs.ts` | Jobbflödet: intag, förfrågningar, bud, offert, bokning, klarmarkering |
| `src/lib/reminders.ts` | Påminnelser och larm (cron) |
| `src/lib/pricing.ts` | Riktpris, pålägg och kundpris |
| `src/lib/messaging/` | Utkorg med tysta timmar, 46elks och SES |
| `src/lib/templates.ts` | Alla SMS- och mejltexter |
| `src/lib/cleaners.ts` | Inbjudan, onboarding och godkännande av putsare |
| `src/lib/auth.ts` | Inloggning med engångskod via SMS |
| `src/app/j`, `src/app/o`, `src/app/bli-putsare` | Länksidor för putsare, kund och onboarding |
| `src/app/admin`, `src/app/putsare` | Inloggade vyer |
