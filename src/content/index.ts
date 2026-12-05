// AccessiBob content script entry point
// Loaded on every page at document_idle

import { getPreferences } from '../shared/storage'
import { applyDisplayPreferences } from './reading/display'
import { simplifyPage, unsimplifyPage } from './reading/simplify'
import { stop as ttsStop } from './reading/tts'
import { updateVoice } from './voice'
import { updatePointerAssist } from './motor/pointerAssist'
import { initCameraCursor } from './motor/cameraCursor'

const TOOLBAR_HOST_ID = 'accessibob-tts-toolbar'

async function injectTTSToolbar() {
  if (document.getElementById(TOOLBAR_HOST_ID)) return

  // Dynamic import keeps React out of the initial bundle when TTS is off
  const { default: TTSToolbar } = await import('./reading/TTSToolbar')
  const { default: React } = await import('react')
  const { createRoot } = await import('react-dom/client')

  const host = document.createElement('div')
  host.id = TOOLBAR_HOST_ID
  document.body.appendChild(host)
  createRoot(host).render(React.createElement(TTSToolbar))
}

function removeTTSToolbar() {
  ttsStop()
  const host = document.getElementById(TOOLBAR_HOST_ID)
  if (host) host.remove()
}

async function applyAll() {
  const prefs = await getPreferences()

  applyDisplayPreferences(prefs)

  if (prefs.reading.ttsEnabled) {
    await injectTTSToolbar()
  } else {
    removeTTSToolbar()
  }

  if (prefs.reading.simplifyEnabled) {
    simplifyPage()
  } else {
    unsimplifyPage()
  }

  updateVoice(prefs.voice)
  updatePointerAssist(prefs.pointer)
}

// Listen for the head control (camera) window
initCameraCursor()

// Apply on load
applyAll()

// Re-apply whenever preferences change in storage
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'sync') {
    applyAll()
  }
})

console.log('AccessiBob loaded')

export {}
