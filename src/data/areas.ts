import { getAreaBySlug, areaSeoPages, homeSeo } from './seo';
import { areaLocative } from './site-pages';

export interface AreaLink {
  slug: string;
  name: string;
}

// Derived from the area pages, so the links always match the pages that exist.
export const areas: AreaLink[] = areaSeoPages.map(({ slug, name }) => ({ slug, name }));

/** The most important areas (home.featuredAreas), with "i Täby" / "på Lidingö". */
export const featuredAreas = (homeSeo.featuredAreas ?? [])
  .map((slug) => getAreaBySlug(slug))
  .filter((area): area is NonNullable<typeof area> => !!area)
  .map((area) => ({ slug: area.slug, name: area.name, locative: areaLocative(area) }));
