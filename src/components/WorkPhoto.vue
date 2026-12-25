<template>
  <figure class="work-photo">
    <img
      :src="photo.src"
      :srcset="photo.srcset"
      sizes="(min-width: 1024px) 540px, 92vw"
      :alt="photo.alt"
      width="1200"
      height="675"
      loading="lazy"
      decoding="async"
    >
  </figure>
</template>

<script lang="ts">
import { computed, defineComponent } from 'vue';
import { useRoute } from 'vue-router';
import { workPhotoFor } from 'src/data/site-pages';

/**
 * One of Rutputs' own photos of the work. The photos are from one job, so
 * never caption them as taken in a certain area.
 */
export default defineComponent({
  name: 'WorkPhoto',
  setup() {
    const route = useRoute();
    return { photo: computed(() => workPhotoFor(route.path)) };
  },
});
</script>

<style scoped>
.work-photo {
  margin: 1.25rem 0 0;
}

.work-photo img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: var(--radius-md);
}
</style>
