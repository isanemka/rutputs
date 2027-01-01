import { onMounted, ref } from 'vue';

/**
 * ISO date (YYYY-MM-DD) for content that is shown part of the year. Starts as
 * the build date so the prerendered HTML and hydration agree; becomes today's
 * date once mounted, so an old deploy does not keep showing a season that is over.
 */
export function useToday() {
  const today = ref<string>(process.env.BUILD_DATE as string);
  onMounted(() => {
    const now = new Date();
    today.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  return today;
}
