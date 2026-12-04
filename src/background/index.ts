// AccessiBob background service worker (Manifest V3)
import { DEFAULT_PREFERENCES } from '../shared/preferences'

chrome.runtime.onInstalled.addListener((details) => {
  console.log('AccessiBob installed:', details.reason)

  // Write default preferences to sync storage on first install or update
  chrome.storage.sync.set(DEFAULT_PREFERENCES)

  // Mark onboarding as not yet complete so the popup shows the onboarding flow
  chrome.storage.local.set({ onboardingComplete: false })
})

export {}
