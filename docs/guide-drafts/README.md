# Guide-utkast (incheckade)

Utkast som ska granskas innan de publiceras. De ligger här i stället för i
`src/data/_drafts/`, eftersom den mappen ignoreras av git och utkasten då inte
följer med mellan datorer och sessioner.

Utkasten skrevs efter GSC-genomgången i december 2026 och svarar på sökningar
som saknade en egen sida:

| Fil | Målsökningar | Länkar till |
| --- | --- | --- |
| `vad-kostar-fonsterputs.ts` | fönsterputs pris per timme, per fönster, per ruta | `/pris` |
| `fonsterputs-abonnemang.ts` | fönsterputs abonnemang, abonnemang för villa, abonnemang med rutavdrag | `/tjanst/abonnemang-fonsterputs` |
| `fonsterputs-foretag-pris.ts` | fönsterputs företag pris | `/foretag` |

## Publicera

1. Fyll i alla `TODO(Anton)` och granska fakta, priser och ton.
   `publish-guide-draft.mjs` vägrar publicera ett utkast som innehåller TODO.
2. Sätt `publishedAt` till publiceringsdagen.
3. Kopiera utkastet och publicera:

   ```bash
   mkdir -p src/data/_drafts && cp docs/guide-drafts/<slug>.ts src/data/_drafts/
   npm run guide:publish -- <slug>
   ```

4. Ta bort filen här, kör `npm run build` och committa.
