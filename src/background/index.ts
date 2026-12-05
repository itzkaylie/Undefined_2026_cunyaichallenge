// AccessiBob background service worker (Manifest V3)
import { DEFAULT_PREFERENCES } from '../shared/preferences'

chrome.runtime.onInstalled.addListener((details) => {
  console.log('AccessiBob installed:', details.reason)

  // Write default preferences to sync storage on first install or update
  chrome.storage.sync.set(DEFAULT_PREFERENCES)

  // Mark onboarding as not yet complete so the popup shows the onboarding flow
  chrome.storage.local.set({ onboardingComplete: false })
})

// When the head control window is closed, turn the camera setting off.
chrome.windows.onRemoved.addListener((windowId) => {
  chrome.storage.local.get('cameraWindowId', ({ cameraWindowId }) => {
    if (cameraWindowId !== windowId) return
    chrome.storage.local.remove('cameraWindowId')
    chrome.storage.sync.get('camera', ({ camera }) => {
      chrome.storage.sync.set({ camera: { ...DEFAULT_PREFERENCES.camera, ...camera, enabled: false } })
    })
  })
})

// The head control panel (embedded in a page) asks which tab it's in,
// so it can send cursor positions to that tab.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'accessibob-whoami') {
    sendResponse(sender.tab?.id)
  }
  return false
})

export {}
