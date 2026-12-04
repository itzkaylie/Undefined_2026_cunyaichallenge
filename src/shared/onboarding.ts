/**
 * Onboarding state helpers backed by chrome.storage.local.
 * Local storage keeps onboarding state device-specific (not synced).
 */

export function hasCompletedOnboarding(): Promise<boolean> {
  return new Promise((resolve) => {
    chrome.storage.local.get({ onboardingComplete: false }, (items) => {
      resolve(items['onboardingComplete'] === true)
    })
  })
}

export function markOnboardingComplete(): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ onboardingComplete: true }, () => resolve())
  })
}
