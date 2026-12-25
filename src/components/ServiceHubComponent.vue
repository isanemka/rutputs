<template>
  <q-page class="page-shell">
    <div class="page-stack">
      <nav class="breadcrumbs" aria-label="Brödsmulor">
        <router-link to="/">Start</router-link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">Tjänster</span>
      </nav>

      <section class="hero-shell overview-hero">
        <div class="hero-shell__content">
          <span class="hero-kicker">Tjänster</span>
          <h1 class="hero-title">{{ serviceHub.bodyTitle }}</h1>
          <p class="hero-lead">{{ serviceHub.bodyIntro }}</p>
          <div class="hero-actions">
            <q-btn unelevated color="accent" text-color="black" label="Begär offert" to="/pris" />
          </div>
        </div>
      </section>

      <section v-for="group in serviceHub.groups" :key="group.heading" class="editorial-panel editorial-panel--solid">
        <h2 class="section-title">{{ group.heading }}</h2>
        <div class="overview-cards">
          <article v-for="item in group.items" :key="item.to" class="mini-card">
            <h3 class="mini-card__title">
              <router-link :to="item.to">{{ item.label }}</router-link>
            </h3>
            <p class="mini-card__text">{{ item.text }}</p>
          </article>
        </div>
      </section>

      <section class="editorial-panel">
        <h2 class="section-title">Enstaka putsning eller abonnemang?</h2>
        <p class="section-text">
          Boka en enstaka putsning om du vill prova oss, ska flytta eller vill ha rent till ett visst datum. Vill du ha
          rena fönster vår och höst varje år är abonnemang enklare: vi bokar in besöken åt dig och priset per tillfälle
          blir lägre. Du kan börja med en enstaka putsning och gå över till abonnemang senare.
        </p>
      </section>

      <section class="editorial-panel">
        <h2 class="section-title">Det här gäller för alla tjänster</h2>
        <ul class="feature-list">
          <li>Du får ett fast pris i offerten innan vi kommer, inget timpris.</li>
          <li>Du väljer om vi ska putsa utsidan, insidan eller även mellan glasen.</li>
          <li>Vi tar med stege och allt material.</li>
          <li>Privatpersoner får RUT-avdraget direkt på fakturan.</li>
        </ul>
        <p class="section-text q-mt-md">
          Se
          <router-link to="/pris" class="text-accent text-weight-bold">priser för fönsterputs</router-link>
          eller
          <router-link to="/omrade" class="text-accent text-weight-bold">områden där vi arbetar</router-link>.
        </p>
      </section>
    </div>
  </q-page>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { serviceHubSeo } from 'src/data/seo';

export default defineComponent({
  name: 'ServiceHubComponent',
  setup() {
    return { serviceHub: serviceHubSeo };
  },
});
</script>
