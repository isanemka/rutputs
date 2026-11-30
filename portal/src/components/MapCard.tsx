import type { MapViews } from '@/lib/maps';

/**
 * Street View-bild, interaktiv Street View, satellitbild och länk till Google Maps.
 * Iframes skickar bara ursprunget (https://app.rutputs.nu) som referrer: sidans
 * adress innehåller länk-token som ger åtkomst till jobbet och får inte nå Google.
 * Ursprunget räcker för nyckelns begränsning till app.rutputs.nu.
 */
export function MapCard({ views, address }: { views: MapViews; address: string }) {
  return (
    <section className="overflow-hidden rounded-panel border border-slate-200 bg-white/95 shadow-panel">
      {views.streetViewImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={views.streetViewImage} alt={`Street View: ${address}`} className="aspect-[16/10] w-full bg-slate-100 object-cover" />
      ) : (
        <div className="flex aspect-[16/7] w-full items-center justify-center bg-brand-soft px-6 text-center text-sm text-slate-600">
          Ingen Street View-bild för adressen just nu. Öppna kartan nedan.
        </div>
      )}
      <div className="space-y-2 p-3">
        {views.streetViewEmbed && (
          <details className="group rounded-tile border border-slate-200">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-slate-800">Vrid runt i Street View</summary>
            <iframe
              title="Street View"
              src={views.streetViewEmbed}
              loading="lazy"
              referrerPolicy="strict-origin"
              className="aspect-[4/3] w-full border-0"
              allowFullScreen
            />
          </details>
        )}
        {views.satelliteEmbed && (
          <details className="rounded-tile border border-slate-200">
            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-slate-800">Satellitbild</summary>
            <iframe
              title="Satellitbild"
              src={views.satelliteEmbed}
              loading="lazy"
              referrerPolicy="strict-origin"
              className="aspect-[4/3] w-full border-0"
              allowFullScreen
            />
          </details>
        )}
        <a href={views.mapsUrl} target="_blank" rel="noopener noreferrer" className="link inline-block px-1 py-1 text-sm">
          Öppna i Google Maps ↗
        </a>
      </div>
    </section>
  );
}
