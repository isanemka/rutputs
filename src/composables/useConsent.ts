import { ref, readonly } from 'vue';

export const CONSENT_KEY = 'analytics-consent';

export type ConsentStatus = 'pending' | 'accepted' | 'rejected';

// Reactive state stored at module level so it persists across the app
const consentStatus = ref<ConsentStatus>(getStoredConsent());

// Keep other open tabs in step: localStorage changes made in one tab fire a
// `storage` event in the others. Withdrawing consent in one tab then reloads
// any tab that already loaded trackers (see src/boot/analytics.ts).
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === CONSENT_KEY || event.key === null) {
      consentStatus.value = getStoredConsent();
    }
  });
}

// Flag to trigger showing the banner programmatically
const showBannerTrigger = ref(0);

function getStoredConsent(): ConsentStatus {
  if (typeof window === 'undefined') {
    return 'pending';
  }
  const stored = localStorage.getItem(CONSENT_KEY);
  if (stored === 'accepted' || stored === 'rejected') {
    return stored;
  }
  return 'pending';
}

function setConsent(status: 'accepted' | 'rejected'): void {
  localStorage.setItem(CONSENT_KEY, status);
  consentStatus.value = status;
}

export function useConsent() {
  const acceptConsent = () => {
    setConsent('accepted');
  };

  const rejectConsent = () => {
    setConsent('rejected');
  };

  const resetConsent = () => {
    localStorage.removeItem(CONSENT_KEY);
    consentStatus.value = 'pending';
  };

  const triggerShowBanner = () => {
    resetConsent();
    // Increment trigger to signal banner should show
    showBannerTrigger.value++;
  };

  const hasUserDecided = () => {
    return consentStatus.value !== 'pending';
  };

  const hasAccepted = () => {
    return consentStatus.value === 'accepted';
  };

  return {
    consentStatus: readonly(consentStatus),
    showBannerTrigger: readonly(showBannerTrigger),
    acceptConsent,
    rejectConsent,
    resetConsent,
    triggerShowBanner,
    hasUserDecided,
    hasAccepted,
  };
}
