import areas from './areas-content.js';

const companyPriceAnswer =
  'Företag får alltid en offert med fast pris, och priser till företag anges exklusive moms. RUT-avdrag gäller inte för företag. Priset beror på lokalen: antal fönster och skyltfönster, höjd och åtkomst, om insidan ska putsas och hur ofta ni vill ha putsat.';

const siteSeoContent = {
  home: {
    updatedAt: '2026-12-25',
    title: 'Fönsterputs Stockholm – från 499 kr med RUT-avdrag | Rutputs',
    description:
      'Fönsterputs i Stockholm till fast pris: lägenhet från 499 kr och villa från 799 kr efter RUT-avdrag. Se priser och begär en gratis offert online.',
    bodyTitle: 'Fönsterputs i Stockholm',
    // The most important area pages (most impressions in Search Console,
    // December 2026), linked from the home page, /pris and the footer. All
    // other areas are reached through the overview at /omrade.
    featuredAreas: ['sundbyberg', 'lidingo', 'taby', 'danderyd', 'sollentuna', 'kungsholmen', 'norrmalm', 'hasselby', 'nacka', 'solna', 'jarfalla', 'ostermalm', 'bromma', 'orebro'],
    bodyIntro:
      'Vi erbjuder professionell fönsterputsning i Stockholm för privatpersoner och företag. Med RUT-avdrag börjar priset från 499 kr och du fyller enkelt i en förfrågan så återkommer vi med en personlig offert. När du bokar hos Rutputs får du erfarna fönsterputsare som arbetar i ditt område.',
    // Seasonal highlights on the home page. Each is shown between the
    // month-day `from` and `to` (inclusive, may wrap over new year); the
    // first active one wins. Checked against the build date for the
    // prerendered HTML and against today's date in the browser, so a season
    // appears and disappears on time even without a new deploy. Month-days
    // only, no years, so the copy never goes out of date.
    seasonal: [
      {
        to: '/guide/fonsterputs-infor-jul-och-vinter',
        from: '11-15',
        until: '01-06',
        kicker: 'Inför jul och nyår',
        heading: 'Rena fönster till advent, jul och nyår',
        linkLabel: 'Fönsterputs inför jul och nyår',
        text: 'I december står solen lågt och varje rand syns i fönstren. Läs när du ska putsa inför helgerna och vad som går att göra vid minusgrader – och begär offert i god tid före jul.',
      },
      {
        to: '/tjanst/varputs',
        from: '02-01',
        until: '05-31',
        kicker: 'Vårputs',
        heading: 'Boka vårputsen innan högsäsongen i maj',
        linkLabel: 'Vårputs av fönster',
        text: 'När ljuset kommer tillbaka syns vinterns vägsalt, sand och smuts på rutorna, och sedan kommer pollenet. Maj är högsäsong för fönsterputs, så boka vårputsen i god tid för att få en tid som passar.',
      },
      {
        to: '/tjanst/hostputs',
        from: '09-01',
        until: '10-31',
        kicker: 'Höstputs',
        heading: 'Rena fönster inför den mörka delen av året',
        linkLabel: 'Höstputs av fönster',
        text: 'Få bort sommarens damm, pollen och regnränder innan mörkret kommer, så att fönstren släpper in så mycket ljus som möjligt under vintern.',
      },
    ],
    faq: [
      {
        question: 'Vad kostar fönsterputsning med RUT-avdrag?',
        answer:
          'Fönsterputsning med RUT-avdrag börjar från 499 kr. Det exakta priset beror på antal fönster och typ av bostad. Fyll i offertformuläret så återkommer vi med en personlig offert.',
        linkLabel: 'Begär offert',
        linkTo: '/pris',
      },
      {
        question: 'Vilka områden täcker ni?',
        answer: `Vi arbetar i stora delar av Stockholm: ${areas.filter((area) => !area.county).map((area) => area.name).join(', ')}. Vi putsar också i Örebro och orterna runt omkring. Fyll i formuläret för att se om vi kan hjälpa dig där du bor.`,
        linkLabel: 'Se alla områden',
        linkTo: '/omrade',
      },
      {
        question: 'Hur bokar jag fönsterputsning?',
        answer:
          'Fyll i offertformuläret så återkommer vi med en personlig offert. Vi kontaktar dig sedan för att boka en tid som passar.',
        linkLabel: 'Begär offert',
        linkTo: '/pris',
      },
      {
        question: 'Erbjuder ni abonnemang för återkommande fönsterputs?',
        answer:
          'Ja, du kan få hjälp både med enstaka puts och med återkommande abonnemang. Om du vill att vi kommer löpande tar vi fram ett upplägg som passar bostad, säsong och hur ofta du vill ha putsat.',
        linkLabel: 'Läs mer om abonnemang',
        linkTo: '/tjanst/abonnemang-fonsterputs',
      },
      {
        question: 'Putsar ni både villor och lägenheter?',
        answer:
          'Ja, vi arbetar med både villor, radhus och lägenheter och anpassar upplägget efter bostaden. Läs mer på respektive tjänstesida för detaljer om vad som ingår.',
        links: [
          { label: 'Fönsterputs för villa', to: '/tjanst/villa-fonsterputs' },
          { label: 'Fönsterputs för lägenhet', to: '/tjanst/lagenhet-fonsterputs' },
          { label: 'Abonnemang', to: '/tjanst/abonnemang-fonsterputs' },
        ],
      },
      {
        question: 'Putsar ni även företagsfönster?',
        answer:
          'Ja, vi erbjuder professionell fönsterputsning för kontor och företagslokaler i stora delar av Stockholm. Kontakta oss för en offert.',
        linkLabel: 'Läs mer om fönsterputs för företag',
        linkTo: '/foretag',
      },
      {
        question: 'Tar ni med egen stege och annat material?',
        answer:
          'Ja, vi har med oss allt som behövs. Se bara till att det är möjligt att komma åt fönstren, så fixar vi resten.',
      },
      {
        question: 'Får man rabatt om man bokar tillsammans med en granne?',
        answer:
          'Ja, när du och en granne bokar samma dag i samma område får ni båda rabatt på er bokning. Skriv bara i din förfrågan att ni vill boka tillsammans, så lägger vi upp ett gemensamt besök och justerar priset åt er båda.',
        linkLabel: 'Begär offert tillsammans',
        linkTo: '/pris',
      },
    ],
  },
  company: {
    updatedAt: '2026-12-16',
    title: 'Fönsterputs företag Stockholm – kontor och butik | Rutputs',
    description:
      'Fönsterputs för företag i Stockholm: kontor, butiker och skyltfönster. Fast pris i offerten, ingen bindningstid och 30 dagars faktura. Begär offert.',
    sections: [
      {
        heading: 'Vad ingår i fönsterputs för företag?',
        paragraphs: [
          'Vi putsar fönster i kontor, butiker, restauranger, mottagningar och mindre fastigheter: fönster på utsidan och insidan, skyltfönster, glasdörrar och entréer och glaspartier i lokalen. Ni väljer själva om vi ska putsa båda sidor eller bara utsidan.',
          'Vi tar med stege, skrapor och rengöringsmedel, så ni behöver bara se till att vi kommer åt fönstren. Tid för besöket bestämmer vi tillsammans, så att det passar er verksamhet.',
        ],
      },
      {
        heading: 'Pris för fönsterputs för företag',
        paragraphs: [
          companyPriceAnswer,
          'Ni får ett fast pris i offerten innan vi börjar, så att ni vet vad varje besök kostar. Vid ett återkommande avtal anger offerten två priser: ett för första besöket och ett avtalspris för besöken därefter.',
        ],
      },
      {
        heading: 'Avtal och återkommande puts',
        paragraphs: [
          'Många företag vill ha rena fönster med jämna mellanrum. Skyltfönster och entréer putsas ofta varje månad eller varannan månad, medan kontorsfönster ofta räcker vår och höst.',
          'Med ett återkommande upplägg bokar vi in varje tillfälle åt er, så att ingen behöver bevaka när det är dags. Upplägget kan ändras om lokalen förändras eller om ni vill putsa oftare.',
          'Avtalet har ingen bindningstid och ingen uppsägningstid. Första besöket kostar som en enstaka putsning, eftersom det ofta tar längst tid när fönstren inte har putsats på ett tag. Därefter gäller avtalspriset för varje besök.',
          'Vi fakturerar med 30 dagars betalningsvillkor. Om vi fakturerar per besök eller samlat för en period bestämmer vi i avtalet, efter vad som passar er.',
        ],
      },
    ],
    bodyTitle: 'Fönsterputs för företag',
    bodyIntro:
      'Vi hjälper företag, kontor, butiker och mindre fastigheter i Stockholm med professionell fönsterputsning. Tjänsten kan anpassas som abonnemang eller punktinsats för återkommande intervaller, skyltfönster och tydliga serviceupplägg.',
    benefits: [
      'Regelbunden service och flexibla avtal.',
      'Rena fönster som förbättrar intrycket för kunder och personal.',
      'Smidig kontakt och tydliga offerter.',
    ],
    faq: [
      {
        question: 'Erbjuder ni återkommande fönsterputs för företag?',
        answer:
          'Ja, vi kan hjälpa företag med både enstaka uppdrag och återkommande upplägg beroende på lokal, behov och önskat intervall.',
      },
      {
        question: 'Vilka delar av Stockholm arbetar ni i?',
        answer:
          'Våra fönsterputsare finns i hela Stockholmsområdet, från Upplands-Bro och Täby i norr till Södermalm, Hägersten och Nacka i söder. Kontakta oss så återkommer vi med en offert för just er lokal.',
      },
      {
        question: 'Hur får man en offert?',
        answer:
          'Kontakta oss via uppgifterna på sidan så går vi igenom lokal, omfattning och önskat upplägg innan vi lämnar offert.',
      },
      {
        question: 'Går det att få abonnemang för löpande fönsterputs?',
        answer:
          'Ja, vi kan lägga upp abonnemang eller andra återkommande upplägg för företag som vill ha rena fönster på fasta intervaller. Upplägget anpassas efter lokal, tillgänglighet och hur ofta ni vill ha putsat.',
      },
      {
        question: 'Putsar ni även skyltfönster för butiker och verksamheter?',
        answer:
          'Ja, vi hjälper även butiker och verksamheter med putsning av skyltfönster. Det passar bra både som återkommande upplägg och inför perioder när du vill att entré och skyltläge ska ge ett extra välskött intryck.',
      },
      {
        question: 'Tar ni med eget material?',
        answer:
          'Ja, vi har med oss allt som behövs. Du behöver bara se till att fönstren går att komma åt.',
      },
      {
        question: 'Vad kostar fönsterputs för företag?',
        answer: companyPriceAnswer,
        linkLabel: 'Så sätts priset för företag',
        linkTo: '/guide/fonsterputs-foretag-pris',
      },
      {
        question: 'Har ni bindningstid på avtal för företag?',
        answer:
          'Nej, avtalen har ingen bindningstid och ingen uppsägningstid. Första besöket kostar som en enstaka putsning, och därefter gäller avtalspriset. Vi fakturerar med 30 dagars betalningsvillkor.',
      },
      {
        question: 'Får företag RUT-avdrag för fönsterputs?',
        answer:
          'Nej, RUT-avdraget gäller bara privatpersoner. Företag får därför en offert utan avdrag.',
      },
      {
        question: 'Putsar ni åt bostadsrättsföreningar?',
        answer:
          'Ja. Föreningen kan inte använda RUT-avdrag för gemensamma utrymmen som trapphus, men varje medlem kan använda RUT för fönstren i sin egen lägenhet. Bokar flera grannar samma dag får alla rabatt.',
        linkLabel: 'Fönsterputs för lägenhet',
        linkTo: '/tjanst/lagenhet-fonsterputs',
      },
    ],
  },
  price: {
    // Last change of the page's content: dateModified and <lastmod>.
    updatedAt: '2026-12-25',
    // Last change of the prices themselves. Shown as "Priserna senast
    // uppdaterade" and as the year in the price list heading.
    pricesUpdatedAt: '2026-12-16',
    title: 'Fönsterputs pris Stockholm – från 499 kr med RUT | Rutputs',
    description:
      'Vad kostar fönsterputs i Stockholm? Lägenhet 499–1 199 kr, villa 799–2 199 kr efter RUT. Fast pris, inget timpris – se prislistan och begär offert.',
    bodyTitle: 'Vad kostar fönsterputs i Stockholm?',
    bodyIntro:
      'Fönsterputs kostar från 499 kr efter RUT-avdrag. En lägenhet på 1–2 rok kostar oftast 499–799 kr, en trea eller fyra 699–1 199 kr och en normalstor villa 799–2 199 kr.',
    steps: [
      'Välj bostadstyp.',
      'Ange antal fönster, sidor och eventuell spröjs.',
      'Fyll i dina uppgifter och skicka in din förfrågan.',
    ],
    faq: [
      {
        question: 'Hur får jag billig fönsterputs utan att det blir dyrt i slutändan?',
        answer:
          'Jämför priset efter RUT-avdrag inklusive moms och kontrollera att det är ett fast pris och inte ett timpris som kan dra iväg. Kolla att företaget har F-skatt, försäkring och sköter RUT-ansökan. Du sparar mest genom att boka samma dag som en granne, välja abonnemang eller bara putsa de sidor som behövs.',
      },
      {
        question: 'Vad kostar fönsterputs med och utan RUT-avdrag?',
        answer:
          'Med RUT-avdrag betalar du halva priset. Priset utan RUT-avdrag är alltså det dubbla: en lägenhet på 1–2 rok kostar 998–1 598 kr utan avdrag och 499–799 kr med avdrag. Avdraget dras direkt på fakturan.',
        linkLabel: 'Så fungerar RUT-avdraget',
        linkTo: '/guide/rut-avdrag-fonsterputs',
      },
      {
        question: 'Ingår moms i priserna?',
        answer:
          'Ja, alla priser för privatpersoner är inklusive moms. Allt material ingår också, så priset i offerten är det du betalar. Priser till företag anges exklusive moms.',
      },
      {
        question: 'Finns det ett lägsta pris?',
        answer:
          'Ja, det lägsta priset är 499 kr efter RUT-avdrag per tillfälle. Bokar du tillsammans med en granne samma dag får ni båda rabatt.',
      },
      {
        question: 'Hur snabbt får jag en offert?',
        answer:
          'När du har skickat in din förfrågan tittar vi på dina uppgifter och återkommer med en personlig offert så snart som möjligt, oftast inom ett par dagar.',
      },
      {
        question: 'Kan jag få återkommande fönsterputs via abonnemang?',
        answer:
          'Ja, om du vill ha återkommande fönsterputs kan vi hjälpa dig med ett abonnemang eller ett löpande upplägg. Skicka in din förfrågan så återkommer vi med ett förslag som passar dig.',
        linkLabel: 'Läs mer om abonnemang',
        linkTo: '/tjanst/abonnemang-fonsterputs',
      },
      {
        question: 'Är det bindande att skicka in formuläret?',
        answer:
          'Nej, det är kostnadsfritt och inte bindande att skicka in formuläret. Vi hör av oss efteråt med en offert och för att bestämma en tid som passar.',
      },
    ],
  },
  services: [
    {
      slug: 'villa-fonsterputs',
      updatedAt: '2026-12-25',
      name: 'Villa-fönsterputs',
      title: 'Fönsterputs villa Stockholm – pris 799–2 199 kr efter RUT',
      description:
        'Fönsterputs för villa och radhus i Stockholm: oftast 799–2 199 kr efter RUT, fast pris och avdraget direkt på fakturan. Spröjs och uterum ingår i offerten.',
      bodyTitle:
        'Fönsterputs för villa och hus i Stockholm',
      bodyIntro:
        'Villor och hus har fler fönster än lägenheter, ofta med spröjs, altandörrar, uterum och fönster på övervåningen. Vi putsar fönster i villor, radhus och parhus i stora delar av Stockholm, med fast pris efter RUT-avdrag och allt material inräknat.',
      priceHeading: 'Vad kostar fönsterputs för en villa?',
      priceRows: ['house'],
      priceNote: 'En normalstor villa kostar oftast 799–2 199 kr efter RUT-avdrag. Du får alltid ett fast pris innan vi kommer – vi tar inte betalt per timme.',
      priceDetails: [
        'I den lägre delen av spannet hamnar radhus, parhus och mindre villor med släta fönster som går att öppna. I den övre delen hamnar större villor i flera plan, med spröjsade fönster, kopplade bågar som putsas mellan glasen eller uterum. Riktigt stora hus kan kosta mer.',
        'Du kan påverka priset själv: välj bara utsidan de gånger insidan ännu är ren, boka samma dag som en granne så att ni båda får rabatt, eller ha ett abonnemang med lägre pris per tillfälle.',
      ],
      sections: [
        {
          heading: 'Fönster vi putsar i villor och hus',
          paragraphs: [
            'Vi putsar alla vanliga fönstertyper i hus: spröjsade fönster, kopplade fönster med innerbågar där vi putsar alla fyra glassidorna, moderna treglasfönster, takfönster och takkupor, altandörrar och skjutpartier, glasverandor, uterum och källarfönster.',
            'Fönster på övervåningen som inte går att vända inåt putsar vi från stege. Har huset fönster som är svåra att nå, till exempel över en altan eller i en slänt, berätta det i förfrågan så tar vi med rätt utrustning.',
          ],
        },
        {
          heading: 'Så går fönsterputs av ett hus till',
          paragraphs: [
            'Du fyller i bostadstyp, antal fönster och vad som ska putsas i formuläret och får en offert med fast pris. Vi bokar en tid som passar och tar med stege, skrapor och miljövänligt rengöringsmedel.',
            'Utsidan kan vi putsa även om du inte är hemma. Ska vi putsa insidan och mellan glasen behöver vi komma in, och det underlättar om fönsterbänkarna är tomma. RUT-avdraget dras direkt på fakturan.',
          ],
        },
        {
          heading: 'Villaområden där vi putsar fönster',
          paragraphs: [
            'Vi putsar villor och radhus i hela Stockholmsområdet. I de gamla trädgårdsstäderna i Bromma, Saltsjöbaden, Stocksund och Djursholm är det vanligt med spröjsade och kopplade fönster, glasverandor och burspråk, som tar längre tid men där skillnaden syns mest.',
            'I villa- och radhusområden från senare decennier, som i Täby, Sollentuna, Viksjö, Saltsjö-Boo och Älta, har husen ofta stora fönster mot trädgården och altandörrar. Där går putsningen fortare och priset hamnar oftare i den lägre delen av spannet.',
          ],
        },
        {
          heading: 'Hur ofta ska man putsa fönster på en villa?',
          paragraphs: [
            'För de flesta hus räcker två gånger om året: på våren när pollen och vinterns smuts syns som mest, och på hösten innan det mörka halvåret. Ligger huset nära vatten, en större väg eller mycket träd kan fönstren på den sidan behöva putsas oftare.',
            'Vill du slippa boka varje gång kan du ha ett abonnemang med två, tre eller fyra putsningar om året och lägre pris per tillfälle.',
          ],
        },
      ],
      guides: ['fonsterputs-infor-jul-och-vinter', 'hur-ofta-ska-man-putsa-fonster', 'rut-avdrag-fonsterputs'],
      areas: ['bromma', 'danderyd', 'djursholm', 'stocksund', 'taby', 'sollentuna', 'lidingo', 'viksjo', 'enebyberg', 'hasselby', 'nacka', 'saltsjobaden', 'saltsjo-boo', 'alta', 'farsta'],
      benefits: [
        'Fast pris efter antal fönster – en normalstor villa kostar oftast 799–2 199 kr efter RUT-avdrag.',
        'Allt material ingår – vi tar med stege, skrapor och miljövänligt rengöringsmedel.',
        'Spröjsade, kupolfönster och takfönster – inga problem.',
        'Säkert utfört – F-skatt, försäkrad och godkänd för RUT.',
        'Jämn kvalitet vid varje besök om du tecknar abonnemang.',
      ],
      faq: [
        {
          question: 'Vad kostar fönsterputs på en villa?',
          answer: 'En normalstor villa kostar oftast 799–2 199 kr efter RUT-avdrag och 1 598–4 398 kr utan avdrag. Priset beror på antal fönster, spröjs och om du vill ha putsat mellan glasen. Begär offert för exakt pris.',
          linkLabel: 'Begär offert',
          linkTo: '/pris',
        },
        {
          question: 'Putsar ni även spröjsade fönster?',
          answer:
            'Ja, spröjsade fönster ingår. Det tar lite längre tid men vi prissätter det tydligt i offerten så du vet vad du betalar.',
        },
        {
          question: 'Hur ofta bör man putsa fönstren på en villa?',
          answer:
            'För de flesta villor räcker det med två gånger per år – på våren när pollen och saltskador syns mest, och på hösten innan vintern. Abonnemangskunder får en automatisk planering.',
        },
        {
          question: 'Kommer ni till min villa även om jag inte är hemma?',
          answer:
            'Ja, vi kan komma överens om att vi putsar utsidan medan du är på jobbet. Många villakunder väljer det upplägget.',
        },
        {
          question: 'Vad kostar fönsterputs för ett radhus?',
          answer: 'Ett radhus har oftast färre fönster än en villa och hamnar därför i den lägre delen av spannet 799–2 199 kr efter RUT-avdrag. Du får ett fast pris i offerten.',
        },
        {
          question: 'Putsar ni takfönster och uterum?',
          answer: 'Ja, takfönster som går att öppna inifrån och uterum och glasverandor putsar vi på både in- och utsida. Ta med dem i förfrågan så blir priset rätt.',
        },
        {
          question: 'Tar ni betalt per fönster eller per timme för en villa?',
          answer: 'Ingetdera – du får ett fast totalpris i offerten, räknat på antal fönster, vilka sidor som ska putsas och om det finns spröjs. Priset ändras inte om jobbet tar längre tid.',
          linkLabel: 'Se prislistan',
          linkTo: '/pris',
        },
        {
          question: 'Kan jag ha abonnemang på fönsterputs för villan?',
          answer: 'Ja, du väljer två, tre eller fyra putsningar om året och får lägre pris per tillfälle än vid enstaka bokningar. RUT-avdraget dras vid varje besök och det finns ingen bindningstid.',
          linkLabel: 'Abonnemang på fönsterputs',
          linkTo: '/tjanst/abonnemang-fonsterputs',
        },
      ],
    },
    {
      slug: 'lagenhet-fonsterputs',
      updatedAt: '2026-12-25',
      name: 'Lägenhets-fönsterputs',
      title: 'Fönsterputs lägenhet Stockholm – pris från 499 kr | Rutputs',
      description:
        'Fönsterputs för lägenhet i Stockholm: 1–2 rok 499–799 kr, 3–4 rok 699–1 199 kr efter RUT. Insida, utsida och inglasad balkong. Begär en gratis offert.',
      bodyTitle: 'Fönsterputs för lägenhet i Stockholm',
      bodyIntro:
        'För lägenheter går putsningen ofta snabbt och smidigt, men det är ändå viktigt att den görs noggrant – särskilt i innerstaden där sot och avgaser sätter sig på rutorna. Vi putsar lägenhetsfönster i stora delar av Stockholm – från Kungsholmen, Norrmalm och Östermalm till Solna, Bromma och övriga områden vi täcker – med RUT-avdrag och kan ofta erbjuda tid samma vecka.',
      priceHeading: 'Vad kostar fönsterputs för en lägenhet?',
      priceRows: ['apartmentSmall', 'apartmentLarge'],
      priceNote: 'En lägenhet på 1–2 rok kostar oftast 499–799 kr efter RUT-avdrag och en på 3–4 rok 699–1 199 kr. Du får ett fast pris i offerten innan vi kommer.',
      priceDetails: [
        'Antalet fönster betyder mer än antalet kvadratmeter. En tvåa i ett äldre hus med höga, kopplade fönster kan ta längre tid än en trea i ett nyare hus. Inglasad balkong, spröjs och putsning mellan glasen tas med i offerten, så ange det i förfrågan.',
      ],
      sections: [
        {
          heading: 'Fönster vi putsar i lägenheter',
          paragraphs: [
            'Vi putsar vanliga fönster, balkongdörrar, franska balkonger och fönster från golv till tak, och inglasade balkonger på både in- och utsida så långt partierna går att öppna.',
            'Fönster högt upp som inte går att vända inåt putsar vi från balkongen eller med teleskopskaft där det går säkert. Fasta fönster som inte går att nå säkert kan vi inte putsa på utsidan. Beskriv dem i förfrågan, så säger vi direkt vad som går att göra.',
          ],
        },
        {
          heading: 'Insida, utsida och mellan glasen',
          paragraphs: [
            'I formuläret väljer du om vi ska putsa bara utsidan, både utsida och insida eller även mellan glasen. I en lägenhet putsar vi oftast båda sidorna inifrån, genom att öppna eller vända fönstret.',
            'Kopplade fönster har två bågar som går att sära på, och där samlas damm som inte syns förrän solen ligger på. Är du osäker på vilken typ du har: finns det en skruv eller hasp mellan bågarna är de kopplade. Nyare isolerglas är förseglade och putsas bara på in- och utsidan.',
          ],
        },
        {
          heading: 'Inglasad balkong',
          paragraphs: [
            'Vi putsar balkongglasen på båda sidor så långt partierna går att öppna, och fönstren och balkongdörren innanför. Glas som är låsta i sitt läge kommer vi inte åt på utsidan.',
            'Plocka undan möbler och krukor närmast glaset innan vi kommer, så att luckorna går att skjuta eller vika hela vägen.',
          ],
          links: [{ label: 'Så tvättar man inglasade balkonger', to: '/guide/hur-tvattar-man-inglasade-balkonger' }],
        },
        {
          heading: 'Portkod, nyckel och hur vi kommer in',
          paragraphs: [
            'Fönstren i en lägenhet putsas inifrån, så vi behöver komma in. Skriv portkod och våning i förfrågan. Du behöver inte vara hemma: det går bra att lämna nyckel, och hur vi gör bestämmer vi när vi bokar tiden.',
            'Det går fortare om fönsterbrädorna är tomma och om det går att ställa sig intill varje fönster. Känner du till något fönster som kärvar, säg till, så att vi öppnar det försiktigt eller låter bli.',
          ],
        },
        {
          heading: 'Bor du i bostadsrättsförening?',
          paragraphs: [
            'Du kan använda RUT-avdrag för fönstren i din egen lägenhet, både i bostadsrätt och hyresrätt. Föreningen kan däremot inte använda RUT för trapphus och andra gemensamma utrymmen, och får i stället en offert utan avdrag.',
            'Bokar ni flera i samma hus samma dag får alla rabatt. Sätt gärna upp en lapp i trapphuset och skriv sedan i förfrågan vilka lägenheter det gäller, så planerar vi ett gemensamt besök.',
          ],
          links: [{ label: 'Fönsterputs för föreningar och företag', to: '/foretag' }],
        },
      ],
      guides: ['fonsterputs-infor-jul-och-vinter', 'hur-tvattar-man-inglasade-balkonger', 'rut-avdrag-fonsterputs', 'hur-ofta-ska-man-putsa-fonster'],
      areas: ['kungsholmen', 'ostermalm', 'norrmalm', 'solna', 'sundbyberg', 'kista', 'djurgarden'],
      benefits: [
        'Från 499 kr efter RUT-avdrag.',
        'Inomhus, utomhus och mellan glaspartier – välj själv.',
        'Även högre våningar – fönster som inte går att vända putsar vi från balkongen eller med teleskopskaft där det går säkert.',
        'Du behöver inte vara hemma – det går bra att lämna nyckel och portkod.',
        'Rabatt om du och en granne i samma hus bokar samma dag.',
      ],
      faq: [
        {
          question: 'Vad kostar fönsterputs i en lägenhet?',
          answer: 'En lägenhet på 1–2 rok kostar oftast 499–799 kr och en på 3–4 rok 699–1 199 kr efter RUT-avdrag. Inglasad balkong och putsning mellan glasen läggs till i offerten.',
          linkLabel: 'Begär offert',
          linkTo: '/pris',
        },
        {
          question: 'Putsar ni även insidan av lägenhetsfönster?',
          answer:
            'Ja, du väljer själv om vi ska putsa både inne och ute eller bara utsidan. Båda alternativen kan du ange i offertförfrågan.',
        },
        {
          question: 'Kan jag boka även om jag bor på 5:e våningen?',
          answer:
            'Ja. För fönster som inte går att vända inåt använder vi särskild teleskoputrustning eller arbetar från balkongen där det går säkert.',
        },
        {
          question: 'Måste jag vara hemma när ni putsar?',
          answer:
            'Nej. Lämna nyckel och portkod, så putsar vi både insida och utsida medan du är borta. Hur vi får och lämnar tillbaka nyckeln bestämmer vi när vi bokar tiden.',
        },
        {
          question: 'Får jag rabatt om grannen också bokar?',
          answer:
            'Ja, när du och en granne bokar samma dag i samma fastighet får ni båda rabatt. Skriv det i förfrågan.',
        },
      ],
    },
    {
      slug: 'varputs',
      updatedAt: '2026-12-25',
      name: 'Vårputs',
      title: 'Vårputs av fönster – när ska du putsa och boka? | Rutputs',
      description:
        'När ska man putsa fönstren på våren? Så påverkar vägsmuts, salt och pollen rutorna, och så bokar du vårputs i Stockholm före högsäsongen i maj.',
      bodyTitle: 'Vårputs av fönster',
      bodyIntro:
        'När ljuset kommer tillbaka syns vinterns vägsmuts, salt och regnränder på rutorna, och några veckor senare kommer pollenet. Här får du veta när på våren det är bäst att putsa, vad som smutsar ner fönstren och när du behöver boka för att få en bra tid.',
      priceHeading: 'Kostar vårputs mer än vanlig fönsterputs?',
      priceNote: 'Nej, priset är detsamma året om. Du får ett fast pris efter RUT-avdrag utifrån dina fönster och vad som ska putsas. Bokar du med en granne samma dag får ni båda rabatt.',
      sections: [
        {
          heading: 'När på våren ska man putsa fönstren?',
          paragraphs: [
            'Så snart dagarna har stadiga plusgrader går det att putsa utsidan. I Stockholm brukar det vara under mars eller april. Kallare än så fryser vattnet på glaset, men insidan går att putsa oavsett väder.',
            'Putsar du två gånger om året är tidig vår ett bra val: du får bort vintersmutsen när den syns som mest och tar resten på hösten. Putsar du bara en gång kan det vara värt att vänta till slutet av maj eller början av juni, när det mesta av pollenet har lagt sig.',
          ],
        },
        {
          heading: 'Vägsmuts och salt efter vintern',
          paragraphs: [
            'Under vintern virvlar trafiken upp sand, salt och smutsigt vatten som torkar till en grå hinna på glaset. Värst brukar det vara på fönster i gatuplan, mot större vägar och på sidan där det blåser mest.',
            'Torka inte bort hinnan med en torr trasa. Det sitter ofta fina sandkorn i den, och de kan repa rutan. Vi blöter upp smutsen först och drar sedan av den med skrapa.',
          ],
        },
        {
          heading: 'Björk- och tallpollen på rutorna',
          paragraphs: [
            'Björken blommar oftast från slutet av april och en bit in i maj, och tallen tar vid efter det. Pollenet lägger sig som ett gult lager på rutor, fönsterbleck och uterum. Regn sköljer bort en del, men lämnar gula ränder när det torkar.',
            'Bor du nära skog eller har stora björkar på tomten kan du boka efter pollentoppen, eller putsa allt tidigt och bara utsidan en gång till i juni.',
          ],
        },
        {
          heading: 'Så hinner du boka i tid',
          paragraphs: [
            'Mitten av april till slutet av maj är den mest eftertraktade perioden. Skicka förfrågan två till tre veckor i förväg, och tidigare än så om du behöver en viss dag, till exempel inför student eller en bostadsvisning.',
            'Skriv i meddelandet vilka veckor som passar. Innan vi kommer räcker det att fönsterbrädorna är tomma och att krukor och utemöbler inte står i vägen för fönstren.',
          ],
          links: [
            { label: 'Fönsterputs i Stockholm året om', to: '/' },
            { label: 'Hur ofta ska man putsa fönster?', to: '/guide/hur-ofta-ska-man-putsa-fonster' },
          ],
        },
      ],
      guides: ['hur-ofta-ska-man-putsa-fonster', 'rut-avdrag-fonsterputs'],
      areas: ['jarfalla', 'bromma', 'sollentuna', 'taby', 'solna', 'lidingo'],
      benefits: [
        'Vinterns vägsmuts, salt och regnränder försvinner på en gång.',
        'Rena fönster när dagarna blir längre och solen lyser rakt in.',
        'Du väljer själv: bara utsidan, eller även insidan och mellan glasen.',
        'RUT-avdraget dras direkt på fakturan.',
        'Rabatt för er båda om du och en granne bokar samma dag i samma område.',
      ],
      faq: [
        {
          question: 'När är det bäst att boka vårputs?',
          answer:
            'Boka två till tre veckor i förväg, och gärna redan i mars om du vill ha en tid i maj. Mitten av april till slutet av maj är populärast.',
          linkLabel: 'Begär offert',
          linkTo: '/pris',
        },
        {
          question: 'Ska jag putsa före eller efter pollensäsongen?',
          answer:
            'Putsar du både vår och höst kan du putsa tidigt och få bort vintersmutsen. Putsar du bara en gång om året håller resultatet längre om du väntar till slutet av maj eller början av juni.',
        },
        {
          question: 'Vad skiljer en vårputs från vanlig fönsterputs?',
          answer:
            'Det är samma jobb och samma pris. Skillnaden är smutsen: på våren sitter det ofta sand och salt på rutorna som behöver blötas upp innan glaset skrapas.',
        },
        {
          question: 'Kan jag boka både vårputs och höstputs på en gång?',
          answer:
            'Ja, med ett abonnemang bokar vi in båda tillfällena åt dig till lägre pris per gång, utan bindningstid.',
          linkLabel: 'Abonnemang på fönsterputs',
          linkTo: '/tjanst/abonnemang-fonsterputs',
        },
      ],
    },
    {
      slug: 'hostputs',
      updatedAt: '2026-12-25',
      name: 'Höstputs',
      title: 'Höstputs av fönster – löv, regn och när du bokar | Rutputs',
      description:
        'När ska man putsa fönstren på hösten? Så påverkar regn, löv och mörker rutorna, och så bokar du höstputs i Stockholm innan frosten kommer.',
      bodyTitle: 'Höstputs av fönster',
      bodyIntro:
        'På hösten står solen lågt och varje rand syns, samtidigt som regn, damm och löv smutsar ner rutorna. Här får du veta när det är bäst att putsa, vad hösten gör med fönstren och hur du hinner boka innan frosten.',
      priceHeading: 'Kostar höstputs mer än vanlig fönsterputs?',
      priceNote: 'Nej, priset är detsamma året om. Du får ett fast pris efter RUT-avdrag utifrån dina fönster och vad som ska putsas. Bokar du med en granne samma dag får ni båda rabatt.',
      sections: [
        {
          heading: 'När på hösten ska man putsa fönstren?',
          paragraphs: [
            'Mitten av september till slutet av oktober passar de flesta. Då är sommarens damm och insektsspår kvar på rutorna, men det är fortfarande plusgrader.',
            'Har du stora lövträd nära huset kan du vänta tills det mesta har fallit, ofta i slutet av oktober eller början av november. Vänta inte för länge: när det blir minusgrader fryser vattnet på utsidan.',
          ],
        },
        {
          heading: 'Regn, damm och ränder',
          paragraphs: [
            'Regn gör inte fönstren smutsiga i sig. Det är dammet, pollenet och avgaserna som redan sitter på glaset som löses upp och rinner ner i ränder. Har fönstren inte putsats sedan våren syns det tydligt efter några veckors höstväder.',
            'Nyputsat glas klarar regn bättre, eftersom det inte finns något smutslager att lösa upp. Därför gör det sällan något om det regnar dagarna efter en putsning.',
          ],
        },
        {
          heading: 'Löv, takfönster och uterum',
          paragraphs: [
            'Våta löv klistrar sig fast på takfönster, uterumstak och fönsterbleck och kan lämna bruna fläckar om de blir liggande. Sopa gärna bort lösa löv från altanen och uterummet innan vi kommer.',
            'Vill du ha uterum eller takfönster putsade samtidigt som resten av fönstren, skriv det i förfrågan så räknar vi med det från början.',
          ],
        },
        {
          heading: 'Rena fönster när det är mörkt',
          paragraphs: [
            'Från november är dagarna korta i Stockholm, och smutsiga rutor stänger ute en del av det ljus som finns. Därför är höstputsen lika viktig som vårputsen för många, särskilt i lägenheter med få fönster.',
            'Boka gärna två till tre veckor i förväg och skriv vilka veckor som passar. Missar du hösten går insidan och mellan glasen att putsa hela vintern.',
          ],
          links: [
            { label: 'Fönsterputs i Stockholm året om', to: '/' },
            { label: 'Fönsterputs inför jul och nyår', to: '/guide/fonsterputs-infor-jul-och-vinter' },
          ],
        },
      ],
      guides: ['fonsterputs-infor-jul-och-vinter', 'hur-ofta-ska-man-putsa-fonster', 'rut-avdrag-fonsterputs'],
      areas: ['jarfalla', 'bromma', 'sollentuna', 'taby', 'solna', 'lidingo'],
      benefits: [
        'Sommarens damm, pollen och insektsspår försvinner innan vintern.',
        'Mer dagsljus in under den mörka delen av året.',
        'Du väljer själv: bara utsidan, eller även insidan och mellan glasen.',
        'RUT-avdraget dras direkt på fakturan.',
        'Rabatt för er båda om du och en granne bokar samma dag i samma område.',
      ],
      faq: [
        {
          question: 'När är det bäst att boka höstputs?',
          answer:
            'Från mitten av september till slutet av oktober, innan det blir minusgrader. Boka gärna två till tre veckor i förväg.',
          linkLabel: 'Begär offert',
          linkTo: '/pris',
        },
        {
          question: 'Ska jag vänta tills löven har fallit?',
          answer:
            'Bara om huset står nära stora lövträd, eller om du har takfönster eller uterum som samlar löv. Annars kan du putsa så snart det passar.',
        },
        {
          question: 'Räcker det inte med vårputs?',
          answer:
            'För en del gör det det. Men mellan maj och oktober hinner det samlas damm, pollen och regnränder, och det märks mest när solen står lågt.',
        },
        {
          question: 'Kan jag teckna abonnemang som börjar med höstputs?',
          answer:
            'Ja, du kan börja med en höstputs och sedan ha abonnemang, så bokar vi in vårputsen åt dig.',
          linkLabel: 'Läs mer om abonnemang',
          linkTo: '/tjanst/abonnemang-fonsterputs',
        },
      ],
    },
    {
      slug: 'abonnemang-fonsterputs',
      updatedAt: '2026-12-25',
      name: 'Abonnemang för fönsterputs',
      contactOnly: true,
      title: 'Fönsterputs abonnemang i Stockholm – ingen bindningstid',
      description:
        'Fönsterputs på abonnemang i Stockholm: 2–4 puts om året, fast pris per gång och RUT dragen direkt på fakturan. Ingen bindningstid – begär ett förslag.',
      bodyTitle:
        'Abonnemang på fönsterputs i Stockholm för privatpersoner',
      bodyIntro:
        'Med ett abonnemang på fönsterputsning slipper du hålla reda på när det är dags igen. Du väljer hur många gånger om året du vill ha putsat, vi bokar in varje tillfälle och du får lägre pris per gång än vid enstaka bokningar – med RUT-avdrag varje gång och utan bindningstid.',
      priceHeading: 'Engångsputs eller abonnemang: vad kostar det per år?',
      priceNote: 'Tabellen visar kostnaden per år efter RUT-avdrag, räknat på vår ordinarie prislista. Med abonnemang blir det lägre, eftersom du får rabatt på varje besök. Rabatten varierar med intervall och bostad, och du får ett fast pris per tillfälle i offerten.',
      frequencyTable: true,
      priceDetails: [
        'Priserna gäller inklusive moms. RUT-avdraget dras på fakturan vid varje besök, och utan avdrag är priset det dubbla.',
      ],
      sections: [
        {
          heading: 'Vilket abonnemang är mest prisvärt?',
          paragraphs: [
            'För de flesta är två gånger om året mest prisvärt: en putsning på våren och en på hösten håller fönstren rena när det syns som mest, och du betalar bara för två besök.',
            'Tre gånger passar hus nära vatten eller större vägar, där rutorna blir smutsiga snabbare. Fyra gånger ger rena fönster varje säsong, men kostar mest per år. Välj det om du har mycket glas eller en utsikt du vill ha fri året om.',
            'Är du osäker kan du börja med två gånger och lägga till ett besök senare.',
          ],
        },
        {
          heading: 'Fönsterputs fyra gånger om året',
          paragraphs: [
            'Hos oss kan du teckna ett abonnemang där vi kommer fyra gånger om året, en gång per säsong. Ring, mejla eller skriv i offertformuläret att du vill ha fyra besök, så får du ett förslag med fast pris per tillfälle.',
            'Vi bokar in varje besök åt dig. På vintern, när det är minusgrader, passar insidan och mellan glasen bäst, och utsidan tas en mildare dag.',
          ],
          links: [{ label: 'Begär förslag på abonnemang', to: '/pris' }],
        },
        {
          heading: 'Så fungerar abonnemang för en villa',
          paragraphs: [
            'Du berättar hur många fönster villan har, om det finns spröjs och vilka sidor som ska putsas. Vi föreslår intervall och ger dig ett fast pris per tillfälle. Sedan bokar vi in besöken, och utsidan kan vi putsa även när du inte är hemma.',
            'En normalstor villa kostar oftast 799–2 199 kr per tillfälle efter RUT-avdrag vid en enstaka bokning. Två gånger om året blir det 1 598–4 398 kr per år före abonnemangsrabatten.',
          ],
          links: [{ label: 'Fönsterputs för villa', to: '/tjanst/villa-fonsterputs' }],
        },
        {
          heading: 'Bindningstid, uppsägning och RUT-avdrag',
          paragraphs: [
            'Abonnemanget har ingen bindningstid. Vill du pausa, ändra intervall eller avsluta säger du till innan nästa planerade besök.',
            'Som privatperson får du RUT-avdrag vid varje besök. Du betalar halva priset på fakturan och vi sköter ansökan hos Skatteverket. Avdraget räknas mot samma tak som övriga RUT-tjänster, 75 000 kr per person och år.',
          ],
          links: [{ label: 'Så fungerar rutavdraget för fönsterputs', to: '/guide/rut-avdrag-fonsterputs' }],
        },
        {
          heading: 'Abonnemang för lägenhet, radhus och företag',
          paragraphs: [
            'Abonnemanget fungerar i alla boendeformer och i alla områden där vi arbetar. Bor ni flera grannar i samma hus eller radhuslänga kan ni ha putsning samma dag och få rabatt allihop.',
            'Företag kan ha motsvarande upplägg för kontor, butiker och skyltfönster, med pris exklusive moms och utan RUT-avdrag.',
          ],
        },
      ],
      company: true,
      guides: ['fonsterputs-infor-jul-och-vinter', 'hur-ofta-ska-man-putsa-fonster', 'rut-avdrag-fonsterputs'],
      areas: ['jarfalla', 'bromma', 'sollentuna', 'taby', 'danderyd', 'lidingo', 'solna', 'ostermalm'],
      benefits: [
        'Spara tid – vi bokar in nästa tillfälle automatiskt.',
        'Lägre pris per tillfälle jämfört med engångsbokning.',
        'Välj intervall: 2, 3 eller 4 gånger per år.',
        'Jämn kvalitet varje gång – vi lär oss hur du vill ha det.',
        'RUT-avdrag dras på varje besök för privatpersoner.',
      ],
      faq: [
        {
          question: 'Hur stor är rabatten på abonnemang?',
          answer:
            'Rabatten varierar beroende på intervall och bostad. Det enklaste är att fylla i offertformuläret och skriva i meddelandet att du vill ha abonnemangsförslag, så återkommer vi med pris.',
          linkLabel: 'Få abonnemangsförslag',
          linkTo: '/pris',
        },
        {
          question: 'Funkar abonnemang för företag också?',
          answer:
            'Ja, många av våra företagskunder har återkommande upplägg. Kontakta oss så lägger vi en plan som passar lokalen.',
          linkLabel: 'Fönsterputs för företag',
          linkTo: '/foretag',
        },
        {
          question: 'Vilka områden gäller abonnemanget?',
          answer:
            'Abonnemang erbjuds i alla områden vi täcker – från Järfälla och Sollentuna till Östermalm och Nacka.',
        },
        {
          question: 'Vad ska jag fråga om innan jag tecknar ett abonnemang?',
          answer:
            'Fråga om bindningstid, om priset per tillfälle är fast, om RUT-avdraget dras direkt på fakturan och vad som ingår: utsida, insida, mellan glasen, spröjs och inglasad balkong.',
        },
        {
          question: 'Hur många gånger om året kan jag välja?',
          answer: 'Du väljer två, tre eller fyra gånger om året. Vår och höst räcker för de flesta, och fler gånger passar om fönstren blir smutsiga snabbt.',
        },
      ],
    },
  ],
  areaHub: {
    updatedAt: '2026-12-29',
    title: 'Fönsterputs i Stockholm och Örebro – alla områden | Rutputs',
    description:
      'Se var vi putsar fönster: Stockholms innerstad, Västerort, Söderort, Solna, Järfälla, Täby, Danderyd, Lidingö, Nacka och Örebro. Välj ditt område.',
    bodyTitle: 'Områden där vi putsar fönster',
    bodyIntro:
      'Våra fönsterputsare arbetar i hela Stockholmsområdet och i Örebro med omnejd. Välj ditt område för att läsa om fönstren i husen där, hur vi kommer åt dem och vad det brukar kosta.',
  },
  serviceHub: {
    updatedAt: '2026-12-25',
    title: 'Våra tjänster inom fönsterputs i Stockholm | Rutputs',
    description:
      'Fönsterputs för villa, lägenhet och företag, som enstaka jobb eller på abonnemang. Jämför tjänsterna och hitta den som passar dina fönster.',
    bodyTitle: 'Tjänster inom fönsterputs',
    bodyIntro:
      'Vi putsar fönster i hem och lokaler i hela Stockholmsområdet. Välj det som liknar din bostad eller lokal, så får du veta vad som ingår och hur det går till.',
    groups: [
      {
        heading: 'Efter bostad eller lokal',
        items: [
          {
            to: '/tjanst/lagenhet-fonsterputs',
            label: 'Fönsterputs för lägenhet',
            text: 'Insida, utsida och inglasad balkong. Läs om portkod och nyckel, och om vad som gäller i bostadsrättsförening.',
          },
          {
            to: '/tjanst/villa-fonsterputs',
            label: 'Fönsterputs för villa och radhus',
            text: 'Spröjs, övervåning, takfönster och uterum. Vi tar med stege och kan putsa utsidan när du inte är hemma.',
          },
          {
            to: '/foretag',
            label: 'Fönsterputs för företag',
            text: 'Kontor, butiker, skyltfönster och föreningar. Fast pris i offerten, exklusive moms och utan RUT-avdrag.',
          },
        ],
      },
      {
        heading: 'Efter säsong eller återkommande',
        items: [
          {
            to: '/tjanst/abonnemang-fonsterputs',
            label: 'Abonnemang på fönsterputs',
            text: 'Två, tre eller fyra gånger om året till lägre pris per tillfälle, utan bindningstid.',
          },
          {
            to: '/tjanst/varputs',
            label: 'Vårputs',
            text: 'När på våren du ska putsa, vad vägsmuts och pollen gör med rutorna och när du behöver boka.',
          },
          {
            to: '/tjanst/hostputs',
            label: 'Höstputs',
            text: 'Regn, löv och lågt ljus: så får du rena fönster innan frosten kommer.',
          },
        ],
      },
    ],
  },
  guideHub: {
    updatedAt: '2026-12-25',
    title: 'Guider om fönsterputs och fönsterskötsel | Rutputs',
    description:
      'Guider från fönsterputsare i Stockholm: hur ofta fönstren behöver putsas, hur rutavdraget fungerar och hur du tar hand om inglasade balkonger.',
  },
  privacy: {
    updatedAt: '2026-12-18',
    title: 'Integritetspolicy | Rutputs',
    description:
      'Läs om hur Rutputs hanterar dina personuppgifter, cookies och webbanalys i enlighet med GDPR.',
    bodyTitle: 'Integritetspolicy',
    bodyIntro:
      'Här kan du läsa hur vi på Rutputs hanterar personuppgifter, cookies och webbanalys i enlighet med GDPR.',
  },
  areas,
};

export default siteSeoContent;
