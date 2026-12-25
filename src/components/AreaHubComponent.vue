<template>
  <q-page class="page-shell">
    <div class="page-stack">
      <nav class="breadcrumbs" aria-label="Brödsmulor">
        <router-link to="/">Start</router-link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">Områden</span>
      </nav>

      <section class="hero-shell overview-hero">
        <div class="hero-shell__content">
          <span class="hero-kicker">Områden</span>
          <h1 class="hero-title">{{ areaHub.bodyTitle }}</h1>
          <p class="hero-lead">{{ areaHub.bodyIntro }}</p>
          <div class="hero-actions">
            <q-btn unelevated color="accent" text-color="black" label="Begär offert" to="/pris" />
          </div>
        </div>
      </section>

      <section v-for="group in groups" :key="group.name" class="editorial-panel editorial-panel--solid">
        <h2 class="section-title">{{ group.name }}</h2>
        <p class="section-text">{{ group.text }}</p>
        <ul class="overview-links">
          <li v-for="area in group.areas" :key="area.slug">
            <router-link :to="'/omrade/' + area.slug" class="text-accent text-weight-bold">
              Fönsterputs {{ area.locative }}
            </router-link>
          </li>
        </ul>
      </section>

      <section class="editorial-panel">
        <h2 class="section-title">Hittar du inte ditt område?</h2>
        <p class="section-text">
          Skicka en förfrågan ändå och skriv var du bor, så svarar vi om vi kan hjälpa dig. Priset är detsamma i alla
          områden och beror på dina fönster, inte på adressen. Se
          <router-link to="/pris" class="text-accent text-weight-bold">prislistan för lägenhet och villa</router-link>
          eller läs om
          <router-link to="/tjanst" class="text-accent text-weight-bold">våra tjänster</router-link>.
        </p>
      </section>
    </div>
  </q-page>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import areaGroups from 'src/data/area-groups.js';
import { areaHubSeo, getAreaBySlug } from 'src/data/seo';
import { areaLocative } from 'src/data/site-pages';

const groups = areaGroups.map((group) => ({
  name: group.name,
  text: group.text,
  areas: group.slugs
    .map((slug) => getAreaBySlug(slug))
    .filter((area): area is NonNullable<typeof area> => !!area)
    .map((area) => ({ slug: area.slug, locative: areaLocative(area) })),
}));

export default defineComponent({
  name: 'AreaHubComponent',
  setup() {
    return { areaHub: areaHubSeo, groups };
  },
});
</script>
