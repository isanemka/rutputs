// Geographic groups for the area overview (/omrade). Every area page belongs
// to exactly one group; site-pages.js fails the build otherwise, so a new
// area cannot be left without a link from the overview.
// Plain JS so the Node build scripts can import it without a bundler.

const areaGroups = [
  {
    name: 'Innerstaden',
    text: 'Lägenheter i stenhus med höga, kopplade fönster, nya kvarter med stora glaspartier och butiker och kontor i gatuplan.',
    slugs: ['kungsholmen', 'norrmalm', 'ostermalm', 'sodermalm', 'djurgarden'],
  },
  {
    name: 'Solna och Sundbyberg',
    text: 'Mest flerbostadshus, från äldre stenhus till nybyggda Ursvik, och villor i bland annat Duvbo.',
    slugs: ['solna', 'bergshamra', 'sundbyberg', 'ursvik'],
  },
  {
    name: 'Västerort',
    text: 'Villastäder i Bromma, Bromsten och Hässelby och lägenheter i Vällingby, Spånga och Kista.',
    slugs: ['bromma', 'vallingby', 'hasselby', 'spanga', 'bromsten', 'kista'],
  },
  {
    name: 'Järfälla och Upplands-Bro',
    text: 'Radhus och villor i Viksjö och Kallhäll, nya hus i Barkarbystaden och företagslokaler i Veddesta.',
    slugs: ['jarfalla', 'barkarby', 'viksjo', 'kallhall', 'veddesta', 'upplands-bro'],
  },
  {
    name: 'Norrort och Lidingö',
    text: 'Villor och radhus, ofta med spröjs, uterum eller fönster mot vattnet, och lägenheter nära centrum.',
    slugs: ['taby', 'danderyd', 'djursholm', 'stocksund', 'enebyberg', 'sollentuna', 'upplands-vasby', 'lidingo'],
  },
  {
    name: 'Söderort',
    text: 'Lägenheter i Årsta, Liljeholmen och Hägersten och en blandning av villor, radhus och lägenheter i Farsta och Skarpnäck.',
    slugs: ['hagersten', 'liljeholmen', 'arsta', 'farsta', 'skarpnack'],
  },
  {
    name: 'Nacka',
    text: 'Villor och radhus i Saltsjöbaden, Saltsjö-Boo och Älta och nya lägenheter i Nacka strand och Sickla.',
    slugs: ['nacka', 'saltsjobaden', 'saltsjo-boo', 'alta'],
  },
  {
    name: 'Örebro med omnejd',
    text: 'Lägenheter och villor i Örebro och orterna runt omkring, från Frövi i norr till Hallsberg i söder.',
    slugs: ['orebro'],
  },
];

export default areaGroups;
