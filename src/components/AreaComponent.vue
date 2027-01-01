<template>
  <q-page class="page-shell">
    <div v-if="area" class="page-stack">
      <nav class="breadcrumbs" aria-label="Brödsmulor">
        <router-link to="/">Start</router-link>
        <span aria-hidden="true">›</span>
        <router-link to="/omrade">Områden</router-link>
        <span aria-hidden="true">›</span>
        <template v-if="parentArea">
          <router-link :to="'/omrade/' + parentArea.slug">{{ parentArea.name }}</router-link>
          <span aria-hidden="true">›</span>
        </template>
        <span aria-current="page">{{ area.name }}</span>
      </nav>
      <section class="hero-shell area-hero">
        <picture class="hero-shell__media area-hero__media">
          <source media="(min-width: 600px)" :srcset="hero.landscapeSrcset" :sizes="hero.sizes" type="image/webp">
          <img class="hero-shell__image" :src="hero.portrait" :alt="'Fönsterputs ' + inArea" fetchpriority="high">
        </picture>
        <div class="hero-shell__content">
          <span class="hero-kicker">{{ area.name }}</span>
          <h1 class="hero-title area-hero__title">Fönsterputs {{ inArea }}</h1>
          <p class="hero-lead">
            {{ area.content }}
          </p>
          <div class="hero-actions">
            <q-btn unelevated color="accent" text-color="black" label="Begär offert" to="/pris" />
            <q-btn outline color="white" label="Se priser" :to="{ hash: '#pris' }" />
          </div>
        </div>
      </section>

      <section v-if="area.local" class="editorial-panel editorial-panel--solid">
        <span class="section-kicker">Lokalt</span>
        <h2 class="section-title">{{ area.local.heading }}</h2>
        <p v-for="paragraph in area.local.paragraphs" :key="paragraph" class="section-text">{{ paragraph }}</p>
      </section>

      <section class="section-grid section-grid--two">
        <div class="editorial-panel editorial-panel--solid">
          <span class="section-kicker">Bostäder</span>
          <h2 class="section-title">Fönster och bostäder {{ inArea }}</h2>
          <p v-for="paragraph in area.housing" :key="paragraph" class="section-text">{{ paragraph }}</p>
          <p v-if="parentArea" class="section-text">
            {{ area.name }} ligger i {{ parentArea.name }}.
            <router-link :to="'/omrade/' + parentArea.slug" class="text-accent text-weight-bold">
              Fönsterputs {{ inParentArea }}
            </router-link>
            – priser och fler områden i kommunen.
          </p>
        </div>

        <div class="editorial-panel">
          <span class="section-kicker">Så går det till</span>
          <h2 class="section-title">Från förfrågan till rena fönster</h2>
          <ul class="feature-list">
            <li>Fyll i bostadstyp, antal fönster och vad som ska putsas i offertformuläret.</li>
            <li>Du får en offert med fast pris efter RUT-avdrag – inget timpris.</li>
            <li>Vi bokar en tid som passar och tar med stege och allt material.</li>
            <li>RUT-avdraget dras direkt på fakturan, vi sköter kontakten med Skatteverket.</li>
          </ul>
          <WorkPhoto />
        </div>
      </section>

      <section id="pris" class="editorial-panel area-price">
        <span class="section-kicker">Pris</span>
        <h2 class="section-title">Vad kostar fönsterputs {{ inArea }}?</h2>
        <p class="section-text">{{ area.priceNote }}</p>
        <PriceTable :rows="area.priceRows" :caption="'Pris för fönsterputs ' + inArea + ' med och utan RUT-avdrag'" />
        <template v-if="priceExamples.length">
          <h3 class="area-price__subtitle">Prisexempel {{ inArea }}</h3>
          <ul class="feature-list">
            <li v-for="example in priceExamples" :key="example.home">
              <strong>{{ example.home }}:</strong> oftast {{ example.price }} efter RUT-avdrag. {{ example.note }}
            </li>
          </ul>
        </template>
        <p class="section-text q-mt-md">
          <router-link to="/pris" class="text-accent text-weight-bold">Se hela prislistan och vad som påverkar priset</router-link>
        </p>
      </section>

      <section v-if="area.districts.length > 1" class="editorial-panel">
        <span class="section-kicker">Delområden</span>
        <h2 class="section-title">Här putsar vi fönster {{ inArea }}</h2>
        <div
          class="mini-card-grid q-mt-lg area-districts"
          :class="{ 'area-districts--three': area.districts.length % 3 === 0 }"
        >
          <article v-for="district in area.districts" :key="district.name" class="mini-card">
            <h3 class="mini-card__title">
              <router-link v-if="district.slug" :to="'/omrade/' + district.slug" class="text-accent">
                Fönsterputs {{ areaLocative(district) }}
              </router-link>
              <template v-else>{{ district.name }}</template>
            </h3>
            <p class="mini-card__text">{{ district.text }}</p>
          </article>
        </div>
      </section>

      <section class="editorial-panel editorial-panel--solid">
        <span class="section-kicker">Bra att veta</span>
        <h2 class="section-title">Att tänka på inför fönsterputs {{ inArea }}</h2>
        <p v-for="paragraph in area.tips" :key="paragraph" class="section-text">{{ paragraph }}</p>
      </section>

      <section v-if="area.access" class="editorial-panel">
        <span class="section-kicker">Tillträde</span>
        <h2 class="section-title">{{ area.access.heading }}</h2>
        <p v-for="paragraph in area.access.paragraphs" :key="paragraph" class="section-text">{{ paragraph }}</p>
      </section>

      <section v-if="area.photos?.length || area.reviews?.length" class="editorial-panel">
        <span class="section-kicker">Från våra jobb</span>
        <h2 class="section-title">Våra jobb {{ inArea }}</h2>
        <div v-if="area.photos?.length" class="area-photos">
          <figure v-for="photo in area.photos" :key="photo.src" class="area-photos__item">
            <img :src="photo.src" :alt="photo.alt" :width="photo.width" :height="photo.height" loading="lazy" decoding="async">
            <figcaption v-if="photo.caption">{{ photo.caption }}</figcaption>
          </figure>
        </div>
        <blockquote v-for="review in area.reviews ?? []" :key="review.author" class="area-review">
          <p>&rdquo;{{ review.text }}&rdquo;</p>
          <footer>{{ review.author }}, omdöme på {{ review.source }}</footer>
        </blockquote>
      </section>

      <section class="section-grid section-grid--two">
        <div class="editorial-panel">
          <span class="section-kicker">Tjänster</span>
          <h2 class="section-title">Tjänster {{ inArea }}</h2>
          <ul class="area-link-list">
            <li v-for="service in relatedServices" :key="service.to">
              <router-link :to="service.to" class="text-accent text-weight-bold">{{ service.label }}</router-link>
            </li>
          </ul>
        </div>
        <div v-if="relatedGuides.length" class="editorial-panel">
          <span class="section-kicker">Guider</span>
          <h2 class="section-title">Läs mer innan du bokar</h2>
          <ul class="area-link-list">
            <li v-for="guide in relatedGuides" :key="guide.slug">
              <router-link :to="'/guide/' + guide.slug" class="text-accent text-weight-bold">{{ guide.h1 }}</router-link>
            </li>
          </ul>
        </div>
      </section>

      <section v-if="area.nearbyAreas?.length" class="editorial-panel">
        <span class="section-kicker">Utforska fler områden</span>
        <h2 class="section-title">Fönsterputs i närliggande områden</h2>
        <div class="nearby-areas-grid">
          <router-link
            v-for="nearby in area.nearbyAreas"
            :key="nearby.slug"
            :to="`/omrade/${nearby.slug}`"
            class="area-chip"
          >
            {{ nearby.name }}
          </router-link>
        </div>
        <p class="section-text q-mt-md">
          <router-link to="/omrade" class="text-accent text-weight-bold">Se alla områden där vi putsar fönster</router-link>
        </p>
      </section>

      <section class="cta-band">
        <div class="cta-band__text">
          <h2 class="cta-band__title">Vill du ha en offert för {{ area.name }}?</h2>
          <p class="cta-band__lead">Fyll i offertformuläret så återkommer vi med ett fast pris efter RUT-avdrag.</p>
        </div>
        <q-btn unelevated color="accent" text-color="black" label="Begär offert" to="/pris" />
      </section>

      <section class="editorial-panel faq-shell">
        <span class="section-kicker">Vanliga frågor</span>
        <h2 class="section-title">Vanliga frågor om fönsterputs {{ inArea }}</h2>
        <q-list bordered separator role="none">
          <q-expansion-item
            v-for="item in area.faq"
            :key="item.question"
            :label="item.question"
            expand-separator
            header-class="text-primary text-weight-medium"
          >
            <q-card flat>
              <q-card-section class="text-body2 text-primary">
                {{ item.answer }}
                <div v-if="item.links?.length" class="faq-link-row">
                  <router-link
                    v-for="link in item.links"
                    :key="link.to"
                    :to="link.to"
                    class="text-accent text-weight-bold"
                  >
                    {{ link.label }}
                  </router-link>
                </div>
                <div v-if="item.linkTo && item.linkLabel" class="faq-link-row">
                  <router-link :to="item.linkTo" class="text-accent text-weight-bold">
                    {{ item.linkLabel }}
                  </router-link>
                </div>
              </q-card-section>
            </q-card>
          </q-expansion-item>
        </q-list>
      </section>
    </div>
  </q-page>
</template>

<script lang="ts">
import { defineComponent, computed } from 'vue';
import { useRoute } from 'vue-router';
import { useToday } from 'src/composables/useToday';
import PriceTable from 'src/components/PriceTable.vue';
import WorkPhoto from 'src/components/WorkPhoto.vue';
import { getAreaBySlug, getServiceBySlug } from 'src/data/seo';
import { getGuideBySlug, isGuideInSeason } from 'src/data/guides';
import { areaLocative, heroImagesFor } from 'src/data/site-pages';
import { formatRange, getPriceRow } from 'src/data/prices';

export default defineComponent({
  name: 'AreaComponent',
  components: { PriceTable, WorkPhoto },
  setup() {
    const route = useRoute();
    const today = useToday();

    // Unknown slugs never reach this component: the route guard renders the
    // 404 page instead (see src/router/routes.ts).
    const area = computed(() => getAreaBySlug(route.params.area as string));

    // "i Kista" / "på Östermalm"
    const inArea = computed(() => (area.value ? areaLocative(area.value) : ''));

    // Viksjö, Kallhäll and Veddesta belong to Järfälla.
    const parentArea = computed(() => (area.value?.parent ? getAreaBySlug(area.value.parent) : undefined));
    const inParentArea = computed(() => (parentArea.value ? areaLocative(parentArea.value) : ''));

    const hero = computed(() => heroImagesFor(route.path));

    const relatedServices = computed(() => {
      const links = (area.value?.services ?? [])
        .map((slug) => getServiceBySlug(slug))
        .filter((service): service is NonNullable<typeof service> => !!service)
        .map((service) => ({
          to: `/tjanst/${service.slug}`,
          // The service titles name Stockholm, which is wrong on a page for another city.
          label: area.value?.county ? service.bodyTitle.replace(' i Stockholm', '') : service.bodyTitle,
        }));
      if (area.value?.company) {
        links.push({ to: '/foretag', label: 'Fönsterputs för företag' });
      }
      return links;
    });

    const priceExamples = computed(() =>
      (area.value?.priceExamples ?? []).flatMap((example) => {
        const row = getPriceRow(example.row);
        return row ? [{ ...example, price: formatRange(row.min, row.max) }] : [];
      }),
    );

    const relatedGuides = computed(() =>
      (area.value?.guides ?? [])
        .map((slug) => getGuideBySlug(slug))
        .filter((guide): guide is NonNullable<typeof guide> => !!guide && isGuideInSeason(guide, today.value)),
    );

    return {
      area,
      inArea,
      parentArea,
      inParentArea,
      areaLocative,
      hero,
      relatedServices,
      priceExamples,
      relatedGuides,
    };
  },
});
</script>

<style scoped>
.breadcrumbs {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  font-size: 0.85rem;
  opacity: 0.8;
  padding: 0.5rem 0;
}

.breadcrumbs a {
  color: var(--q-accent, #f4c542);
  text-decoration: none;
}

.area-hero__media {
  position: absolute;
  inset: 0;
}

.area-hero__title {
  max-width: 14ch;
}

.area-districts {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.area-districts--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

@media (max-width: 1023px) {
  .area-districts,
  .area-districts--three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .area-hero {
    min-height: auto;
  }

  .area-hero :deep(.hero-shell__content) {
    gap: 0.75rem;
    padding: 1rem;
  }

  .area-hero__title {
    max-width: none;
    font-size: clamp(1.8rem, 8vw, 2.25rem);
    line-height: 1.02;
    text-transform: none;
  }

  .area-hero :deep(.hero-lead) {
    font-size: 0.96rem;
    line-height: 1.6;
  }

  .area-hero :deep(.hero-actions) {
    gap: 0.65rem;
  }

  .area-districts {
    grid-template-columns: 1fr;
  }
}

.area-price__subtitle {
  margin: 1.75rem 0 0;
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.3;
}

.area-photos {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1rem;
  margin-top: 1rem;
}

.area-photos__item {
  margin: 0;
}

.area-photos__item img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: var(--radius-md);
}

.area-photos__item figcaption {
  margin-top: 0.4rem;
  font-size: 0.85rem;
}

.area-review {
  margin: 1.25rem 0 0;
  padding-left: 1rem;
  border-left: 3px solid var(--q-accent, #ff6101);
}

.area-review p {
  margin: 0;
  line-height: 1.7;
}

.area-review footer {
  margin-top: 0.4rem;
  font-size: 0.85rem;
}

.area-link-list {
  display: grid;
  gap: 0.6rem;
  margin: 1rem 0 0;
  padding-left: 1.1rem;
}

.nearby-areas-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 1rem;
}

.area-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.4rem 0.9rem;
  border: 1px solid var(--q-accent, #f4c542);
  border-radius: 9999px;
  color: var(--q-primary, #1a1a2e);
  text-decoration: none;
  font-size: 0.875rem;
  font-weight: 600;
  transition: background-color 0.15s, color 0.15s;
}

.area-chip:hover,
.area-chip:focus-visible {
  background-color: var(--q-accent, #f4c542);
  outline: 2px solid var(--q-accent, #f4c542);
  outline-offset: 2px;
}
</style>
