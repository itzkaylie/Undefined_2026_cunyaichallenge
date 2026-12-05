// Head control panel: the camera, shown as a small panel inside the website.
//
// Why on the page (not a separate window): Chrome slows down windows it thinks
// are hidden — the separate camera window was usually behind the browser, which
// made the cursor laggy. As part of the page you're looking at, it runs at full
// speed.
//
// The panel is AccessiBob's own camera page (an extension page) in an iframe,
// so camera permission belongs to AccessiBob (granted once) — the website can't
// see the video. Only the visible tab shows the panel, so the camera runs in
// one place at a time.

import { handleCameraMessage, setCommandSender, quietClicksFor, stopCameraCursor } from './cameraCursor'

const PANEL_ID = 'accessibob-camera-panel'
const WIDTH = 236
const HEIGHT = 280

let wanted = false
let placeTimer: number | undefined

// ─── Normal mode: the always-on hidden camera page ──────────────────────────
// The background keeps a hidden camera page open while head control is on.
// This tab connects to it while it's the visible tab; the page sends positions
// and gestures back, and this tab draws the cursor and a small panel.
// "panel" mode (fallback) runs the camera in an iframe on the page instead.

let mode: 'offscreen' | 'panel' = 'offscreen'
let port: chrome.runtime.Port | null = null
let retryTimer: number | undefined

function connect(): void {
  if (port) return
  try {
    port = chrome.runtime.connect({ name: 'accessibob-head' })
  } catch {
    return // extension reloaded: this page needs a refresh
  }
  quietClicksFor(1000) // a new page: no gesture clicks for a second
  port.onMessage.addListener((m: { type?: string }) => handleCameraMessage(m))
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError // read it so Chrome doesn't log it
    port = null
    stopCameraCursor()
    // The camera page may still be starting: try again shortly
    window.clearTimeout(retryTimer)
    retryTimer = window.setTimeout(sync, 1000)
  })
}

function disconnect(): void {
  window.clearTimeout(retryTimer)
  port?.disconnect()
  port = null
  stopCameraCursor()
}

setCommandSender((cmd) => {
  if (port) port.postMessage({ cmd })
  else {
    // panel mode: the iframe has its own buttons; nothing to do here
  }
})

/** Sit just above the read-aloud toolbar if it's showing, otherwise in the corner. */
function place(panel: HTMLIFrameElement): void {
  const toolbar = document.querySelector('#accessibob-tts-toolbar [role="toolbar"]')
  const rect = toolbar?.getBoundingClientRect()
  const bottom = rect && rect.height > 0 ? innerHeight - rect.top + 10 : 16
  panel.style.setProperty('bottom', `${Math.round(bottom)}px`, 'important')
}

function inject(): void {
  const panel = document.createElement('iframe')
  panel.id = PANEL_ID
  panel.title = 'AccessiBob head control'
  panel.src = chrome.runtime.getURL('src/camera/index.html')
  panel.allow = 'camera'
  const styles: Record<string, string> = {
    position: 'fixed',
    left: '16px',
    bottom: '16px',
    width: `${WIDTH}px`,
    height: `${HEIGHT}px`,
    border: '0',
    'border-radius': '10px',
    'box-shadow': '0 4px 16px rgba(0,0,0,0.45)',
    'z-index': '2147483646',
    background: '#003B71',
    display: 'block',
    visibility: 'visible',
    opacity: '1',
    'color-scheme': 'normal',
  }
  // !important so the website's own CSS can't hide or resize the panel
  for (const [k, v] of Object.entries(styles)) panel.style.setProperty(k, v, 'important')
  // Give the panel a private, direct line to this page (much faster than going
  // through Chrome's extension messaging every frame). Sent only to AccessiBob's
  // own page, so the website can't read the head positions.
  panel.addEventListener('load', () => {
    const channel = new MessageChannel()
    channel.port1.onmessage = (e) => handleCameraMessage(e.data)
    const origin = new URL(panel.src, location.href).origin
    panel.contentWindow?.postMessage({ type: 'accessibob-port' }, origin, [channel.port2])
  })
  document.documentElement.appendChild(panel)
  place(panel)
  window.clearInterval(placeTimer)
  placeTimer = window.setInterval(() => {
    const p = document.getElementById(PANEL_ID) as HTMLIFrameElement | null
    if (p) place(p)
  }, 1000)
}

function remove(): void {
  window.clearInterval(placeTimer)
  document.getElementById(PANEL_ID)?.remove() // removing the frame also stops the camera
}

/** Run head control here only while it's on AND this tab is the one you're looking at. */
function sync(): void {
  const show = wanted && document.visibilityState === 'visible'
  const exists = !!document.getElementById(PANEL_ID)
  if (mode === 'offscreen') {
    if (exists) remove()
    if (show) connect()
    else if (port) disconnect()
    return
  }
  if (port) disconnect()
  if (show && !exists) inject()
  if (!show && exists) remove()
}

export function updateCameraPanel(enabled: boolean): void {
  wanted = enabled
  sync()
}

export function initCameraPanel(): void {
  document.addEventListener('visibilitychange', sync)
  // Which mode the background chose (it switches to "panel" if the hidden page is slow)
  chrome.storage.local.get('cameraMode', (items) => {
    mode = (items as { cameraMode?: string }).cameraMode === 'panel' ? 'panel' : 'offscreen'
    sync()
  })
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.cameraMode) {
      mode = changes.cameraMode.newValue === 'panel' ? 'panel' : 'offscreen'
      sync()
    }
  })
  // After the one-time "Allow camera" step, restart the panel so it picks up the permission
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.cameraGrantedAt && document.getElementById(PANEL_ID)) {
      remove()
      sync()
    }
  })
}
