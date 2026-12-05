// On-page cursor for camera head control.
//
// The head control window (src/camera) sends the head position every frame.
// Here we draw a big, easy-to-see cursor, feed it into pointer assist (so the
// magnet and dwell click work with your head), scroll at the screen edges,
// and click when the click gesture fires.

import { movePointer, clickAtPointer, getSnappedTarget } from './pointerAssist'
import { drawFaceOutline } from '../../camera/headMath'
import { answerOfferByGesture } from '../voice'
import { scrollStep } from '../scroll'

const CURSOR_ID = 'accessibob-head-cursor'
const WIDGET_ID = 'accessibob-face-widget'
// Scroll zones: rest the head cursor in the top or bottom 10% of the screen.
// A short wait first (so passing through doesn't scroll), then it scrolls,
// faster the deeper you go and the longer you stay.
const ZONE = 0.1          // top zone
const BOTTOM_ZONE = 0.14  // bigger at the bottom: looking down is harder
const ARM_MS = 450

let cursor: HTMLDivElement | null = null
let label: HTMLSpanElement | null = null
let hideTimer: number | undefined

function ensureCursor(): HTMLDivElement {
  if (cursor && document.documentElement.contains(cursor)) return cursor
  cursor = document.createElement('div')
  cursor.id = CURSOR_ID
  cursor.setAttribute('aria-hidden', 'true')
  // The cursor is Bob's head (team design). The point it clicks is Bob's face.
  Object.assign(cursor.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '74px',
    height: '55px',
    marginLeft: '-37px',
    marginTop: '-30px',
    background: `url(${chrome.runtime.getURL('ui/bob.png')}) center / contain no-repeat`,
    filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))',
    zIndex: '2147483647',
    pointerEvents: 'none', // must never block the click it makes
    transition: 'filter 150ms, opacity 150ms', // no easing on movement: it only adds lag
    willChange: 'transform',
  } as Partial<CSSStyleDeclaration>)

  label = document.createElement('span')
  Object.assign(label.style, {
    position: 'absolute',
    top: '60px',
    left: '50%',
    transform: 'translateX(-50%)',
    whiteSpace: 'nowrap',
    font: '600 12px -apple-system, "Segoe UI", system-ui, sans-serif',
    color: '#fff',
    background: '#003B71',
    padding: '2px 6px',
    borderRadius: '4px',
    display: 'none',
  })
  cursor.appendChild(label)
  document.documentElement.appendChild(cursor)
  return cursor
}

function showLabel(text: string, ms = 1500): void {
  ensureCursor()
  if (!label) return
  label.textContent = text
  label.style.display = 'block'
  window.setTimeout(() => {
    if (label && label.textContent === text) label.style.display = 'none'
  }, ms)
}

function hideCursor(): void {
  zoneDir = 0
  showZone(0, 0)
  cursor?.remove()
  cursor = label = null
  hideWidget()
}

// ─── Corner face widget ─────────────────────────────────────────────────────
// Shows the face outline the tracker sees (never the video), the click-gesture
// meter, and the tracking state — so the user knows it's working.

let widget: HTMLDivElement | null = null
let widgetCanvas: HTMLCanvasElement | null = null
let widgetStatus: HTMLDivElement | null = null
let widgetMeter: HTMLDivElement | null = null
let widgetMark: HTMLDivElement | null = null
let widgetGesture: HTMLDivElement | null = null
let usingPreview = false
let pauseButton: HTMLButtonElement | null = null
let allowButton: HTMLButtonElement | null = null

/** How the panel's buttons reach the camera (set by cameraPanel.ts). */
let sendCommand: (cmd: 'recenter' | 'pause') => void = () => {}
export function setCommandSender(fn: (cmd: 'recenter' | 'pause') => void): void {
  sendCommand = fn
}

// Positions inside the frame art (ui/campanel.png), as % of its size
const FRAME = {
  window: { left: 15.3, top: 24.1, width: 59.9, height: 47.3 },
  track: { left: 15.6, top: 73.7, width: 69.2, height: 3.6 },
  label: { left: 11.5, top: 78.6, width: 34.5, height: 7.8 },
  recenter: { left: 47.6, top: 90.3, width: 17.0, height: 7.2 },
  pause: { left: 67.8, top: 90.3, width: 16.5, height: 7.1 },
}
const FUN = '"Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", "Marker Felt", cursive'
const at = (r: { left: number; top: number; width: number; height: number }) =>
  ({ position: 'absolute', left: `${r.left}%`, top: `${r.top}%`, width: `${r.width}%`, height: `${r.height}%` })

let widgetDot: HTMLSpanElement | null = null
let startButton: HTMLButtonElement | null = null

/** Stop button on the page: turns head control and voice off (like Stop in the popup). */
function stopEverything(): void {
  chrome.storage.sync.get(['camera', 'voice'], (items) => {
    const { camera, voice } = items as { camera?: object; voice?: object }
    chrome.storage.sync.set({ camera: { ...camera, enabled: false }, voice: { ...voice, commandsEnabled: false } })
  })
}

function artButton(kind: 'go' | 'stop', text: string, act: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.innerHTML = `<span aria-hidden="true">${kind === 'go' ? '▶' : '■'}</span> ${text}`
  Object.assign(b.style, {
    all: 'unset', boxSizing: 'border-box', width: '150px', aspectRatio: '420 / 147', cursor: 'pointer',
    background: `url(${chrome.runtime.getURL(`ui/${kind}.png`)}) center / 100% 100% no-repeat`,
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', paddingTop: '9%',
    font: `700 18px ${FUN}`, color: kind === 'go' ? '#173d12' : '#4c0d0d',
    transition: 'filter .15s, opacity .15s',
  } as Partial<CSSStyleDeclaration>)
  b.addEventListener('click', (e) => { e.stopPropagation(); act() })
  return b
}

function ensureWidget(): void {
  if (widget && document.documentElement.contains(widget)) return
  widget = document.createElement('div')
  widget.id = WIDGET_ID
  widget.setAttribute('role', 'region')
  widget.setAttribute('aria-label', 'AccessiBob head control')
  Object.assign(widget.style, {
    position: 'fixed',
    left: '12px',
    bottom: '12px', // moved above the read-aloud toolbar by positionWidget()
    width: '300px',
    zIndex: '2147483646',
    pointerEvents: 'none', // only the buttons take clicks; the rest never blocks the page
    display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '2px',
    font: `600 12px/1.3 ${FUN}`,
    color: '#3b2a10',
  } as Partial<CSSStyleDeclaration>)

  // ── Start / Stop (team design). While head control runs, Start glows (it's on);
  // Stop lights up when you point at it.
  const controls = document.createElement('div')
  Object.assign(controls.style, { display: 'flex', flexDirection: 'column', gap: '2px', marginLeft: '8px', pointerEvents: 'auto' })
  startButton = artButton('go', 'Start', () => {})
  startButton.setAttribute('aria-disabled', 'true')
  startButton.title = 'AccessiBob is on'
  startButton.style.filter = 'drop-shadow(0 0 6px #ffe066) drop-shadow(0 0 2px #ffd43b)'
  startButton.style.cursor = 'default'
  const stopButton = artButton('stop', 'Stop', stopEverything)
  stopButton.title = 'Turn AccessiBob off'
  const dim = 'grayscale(.7)', lit = 'drop-shadow(0 0 6px #ffe066) drop-shadow(0 0 2px #ffd43b)'
  stopButton.style.filter = dim
  stopButton.style.opacity = '0.7'
  const light = (on: boolean) => { stopButton.style.filter = on ? lit : dim; stopButton.style.opacity = on ? '1' : '0.7' }
  stopButton.addEventListener('mouseenter', () => light(true))
  stopButton.addEventListener('mouseleave', () => light(false))
  stopButton.addEventListener('focus', () => light(true))
  stopButton.addEventListener('blur', () => light(false))
  controls.append(startButton, stopButton)

  // ── The camera frame
  const frame = document.createElement('div')
  Object.assign(frame.style, {
    position: 'relative', width: '300px', aspectRatio: '540 / 528',
    background: `url(${chrome.runtime.getURL('ui/campanel.png')}) center / 100% 100% no-repeat`,
    filter: 'drop-shadow(0 4px 10px rgba(0,0,0,.25))',
  } as Partial<CSSStyleDeclaration>)

  // Your camera picture, shown by AccessiBob's own preview page in a small frame
  // (the website can't read what's inside it).
  const preview = document.createElement('iframe')
  preview.src = chrome.runtime.getURL('src/camera/preview.html')
  preview.title = 'Camera preview'
  preview.setAttribute('aria-hidden', 'true')
  preview.tabIndex = -1
  Object.assign(preview.style, {
    ...at(FRAME.window), border: '0', borderRadius: '4px', background: '#00264a', pointerEvents: 'none', display: 'block',
  } as Partial<CSSStyleDeclaration>)
  usingPreview = true

  // Fallback drawing of the face outline (old separate-window mode only)
  widgetCanvas = document.createElement('canvas')
  widgetCanvas.setAttribute('aria-hidden', 'true')
  widgetCanvas.width = 268
  widgetCanvas.height = 200
  Object.assign(widgetCanvas.style, { ...at(FRAME.window), display: 'none' } as Partial<CSSStyleDeclaration>)

  // "● Tracking" on a light strip at the bottom of the camera window
  const statusWrap = document.createElement('div')
  Object.assign(statusWrap.style, {
    position: 'absolute', left: `${FRAME.window.left}%`, width: `${FRAME.window.width}%`,
    top: `${FRAME.window.top + FRAME.window.height - 9}%`, height: '9%',
    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px',
    background: 'rgba(255,255,255,.82)', borderRadius: '0 0 4px 4px',
    font: '600 12px -apple-system, "Segoe UI", system-ui, sans-serif', color: '#15803d',
  } as Partial<CSSStyleDeclaration>)
  widgetDot = document.createElement('span')
  Object.assign(widgetDot.style, { width: '8px', height: '8px', borderRadius: '50%', background: '#16a34a', flex: 'none' })
  widgetStatus = document.createElement('div')
  Object.assign(widgetStatus.style, { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '88%' })
  statusWrap.append(widgetDot, widgetStatus)

  // "Allow camera" (only when the one-time permission is still needed)
  allowButton = document.createElement('button')
  allowButton.type = 'button'
  allowButton.textContent = 'Allow camera'
  Object.assign(allowButton.style, {
    all: 'unset', position: 'absolute', left: '50%', top: `${FRAME.window.top + 18}%`, transform: 'translateX(-50%)',
    background: '#FFC72C', color: '#003B71', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer',
    font: `700 14px ${FUN}`, pointerEvents: 'auto', display: 'none', boxShadow: '0 2px 6px rgba(0,0,0,.3)',
  } as Partial<CSSStyleDeclaration>)
  allowButton.addEventListener('click', (e) => { e.stopPropagation(); chrome.runtime.sendMessage({ type: 'accessibob-open-grant' }).catch(() => {}) })

  // Gesture meter on the art's slider: the knob shows how strong your gesture is;
  // the line is where it clicks.
  const track = document.createElement('div')
  Object.assign(track.style, { ...at(FRAME.track) } as Partial<CSSStyleDeclaration>)
  widgetMark = document.createElement('div')
  Object.assign(widgetMark.style, { position: 'absolute', top: '-25%', bottom: '-25%', width: '2px', background: '#7a6338', left: '50%', borderRadius: '1px' })
  widgetMeter = document.createElement('div') // the knob
  Object.assign(widgetMeter.style, {
    position: 'absolute', top: '50%', left: '0%', width: '15px', height: '15px', transform: 'translate(-50%, -50%)',
    borderRadius: '50%', background: '#7be07b', border: '2px solid #2f6b2f', boxSizing: 'border-box', transition: 'left 80ms linear',
  } as Partial<CSSStyleDeclaration>)
  track.append(widgetMark, widgetMeter)

  widgetGesture = document.createElement('div')
  Object.assign(widgetGesture.style, {
    ...at(FRAME.label), display: 'flex', alignItems: 'center', font: `700 10.5px/1.05 ${FUN}`, color: '#5b4413', overflow: 'hidden',
  } as Partial<CSSStyleDeclaration>)

  // Re-center / Pause on the two yellow buttons in the art
  const pill = (r: typeof FRAME.recenter, text: string, act: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    Object.assign(b.style, {
      all: 'unset', ...at(r), boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center',
      font: `700 10.5px ${FUN}`, letterSpacing: '-0.2px', color: '#3b2a10', cursor: 'pointer', pointerEvents: 'auto', borderRadius: '6px',
    } as Partial<CSSStyleDeclaration>)
    b.addEventListener('mouseenter', () => { b.style.background = 'rgba(255,255,255,.35)' })
    b.addEventListener('mouseleave', () => { b.style.background = 'transparent' })
    b.addEventListener('click', (e) => { e.stopPropagation(); act() })
    return b
  }
  const recenterButton = pill(FRAME.recenter, 'Re-center', () => sendCommand('recenter'))
  pauseButton = pill(FRAME.pause, 'Pause', () => sendCommand('pause'))

  frame.append(preview, widgetCanvas, statusWrap, allowButton, track, widgetGesture, recenterButton, pauseButton)
  widget.append(controls, frame)
  document.documentElement.appendChild(widget)
}

/** Zoom the face so it fills the widget (keeps proportions, 12% margin). */
function fitToBox(face: Record<string, number[]>): Record<string, number[]> {
  const all = Object.values(face).flat()
  const xs = all.filter((_, i) => i % 2 === 0)
  const ys = all.filter((_, i) => i % 2 === 1)
  if (!xs.length) return face
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const aspect = 268 / 200 // canvas width / height
  // Face size in "canvas units", with margin
  const size = Math.max((maxX - minX) / aspect, maxY - minY) * 1.24 || 1
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  const out: Record<string, number[]> = {}
  for (const [k, pts] of Object.entries(face)) {
    out[k] = pts.map((v, i) => (i % 2 === 0 ? 0.5 + (v - cx) / (size * aspect) : 0.5 + (v - cy) / size))
  }
  return out
}

/** Sit just above the read-aloud toolbar if it's showing, otherwise in the corner. */
function positionWidget(): void {
  if (!widget) return
  const toolbar = document.querySelector('#accessibob-tts-toolbar [role="toolbar"]')
  const rect = toolbar?.getBoundingClientRect()
  const bottom = rect && rect.height > 0 ? innerHeight - rect.top + 10 : 16
  widget.style.bottom = `${Math.round(bottom)}px`
}

function updateWidget(msg: HeadMessage): void {
  ensureWidget()
  positionWidget()
  if (!widgetCanvas || !widgetStatus || !widgetMeter || !widgetMark) return
  const ctx = widgetCanvas.getContext('2d')
  // (Only when there's no camera preview: the outline arrives every other frame)
  if (ctx && !usingPreview && (msg.face || msg.noFace)) {
    ctx.clearRect(0, 0, widgetCanvas.width, widgetCanvas.height)
    if (msg.face) {
      drawFaceOutline(ctx, fitToBox(msg.face), widgetCanvas.width, widgetCanvas.height, { mirror: true, lineWidth: 2.5 })
    }
  }
  if (msg.status) {
    setWidgetStatus({ text: msg.status, warn: !!msg.warn, paused: msg.paused, gestureName: msg.gestureName })
    widgetMeter.style.left = `${Math.round(Math.min(1, msg.gesture ?? 0) * 100)}%`
    if (msg.threshold !== undefined) widgetMark.style.left = `${Math.round(msg.threshold * 100)}%`
    return
  }
  widgetMeter.style.left = `${Math.round(Math.min(1, msg.gesture ?? 0) * 100)}%`
  if (msg.threshold !== undefined) widgetMark.style.left = `${Math.round(msg.threshold * 100)}%`
  widgetStatus.textContent = msg.noFace
    ? 'No face found'
    : msg.paused
      ? 'Paused'
      : msg.calibrating
        ? 'Look straight… calibrating'
        : msg.windowHidden
          ? 'Camera window is hidden — keep it visible'
          : 'Head control on'
  const warn = !!(msg.noFace || msg.paused || msg.windowHidden)
  widgetStatus.style.color = warn ? '#b45309' : '#15803d'
  if (widgetDot) widgetDot.style.background = warn ? '#f59e0b' : '#16a34a'
}

interface StatusMessage { text: string; warn?: boolean; needsPermission?: boolean; paused?: boolean; gestureName?: string }

function setWidgetStatus(st: StatusMessage): void {
  ensureWidget()
  positionWidget()
  if (!widgetStatus) return
  // Short and friendly in the frame: "Tracking ✓  Click: Raise eyebrows" → "Tracking"
  widgetStatus.textContent = st.text.split('  Click:')[0].replace(' ✓', '').trim()
  widgetStatus.title = st.text
  widgetStatus.style.color = st.warn ? '#b45309' : '#15803d'
  if (widgetDot) widgetDot.style.background = st.warn ? '#f59e0b' : '#16a34a'
  if (widgetGesture && st.gestureName) widgetGesture.textContent = `Click: ${st.gestureName.toLowerCase()}`
  if (pauseButton && st.paused !== undefined) pauseButton.textContent = st.paused ? 'Resume' : 'Pause'
  if (allowButton && st.needsPermission !== undefined) allowButton.style.display = st.needsPermission ? '' : 'none'
}

function hideWidget(): void {
  widget?.remove()
  widget = widgetCanvas = widgetStatus = widgetMeter = widgetMark = widgetGesture = null
  pauseButton = allowButton = startButton = null
  widgetDot = null
}

interface HeadMessage {
  type: 'accessibob-head'
  active: boolean
  paused?: boolean
  noFace?: boolean
  calibrating?: boolean
  x?: number
  y?: number
  face?: Record<string, number[]>
  gesture?: number
  threshold?: number
  windowHidden?: boolean
  embedded?: boolean
  status?: string        // from the hidden camera page: what to show in the panel
  warn?: boolean
  gestureName?: string
}

function onHead(msg: HeadMessage): void {
  window.clearTimeout(hideTimer)
  if (!msg.active || msg.x === undefined || msg.y === undefined) {
    hideCursor()
    return
  }
  // Hide if the camera window stops sending (closed or frozen)
  hideTimer = window.setTimeout(hideCursor, 1500)

  // The camera panel on the page already shows your face; the small outline
  // widget is only for the separate-window mode.
  if (msg.embedded) hideWidget()
  else updateWidget(msg)
  if (msg.noFace || msg.calibrating) { zoneDir = 0; showZone(0, 0); return } // keep the cursor where it is

  const el = ensureCursor()
  const px = msg.x * innerWidth
  const py = msg.y * innerHeight
  el.style.transform = `translate(${px}px, ${py}px)`

  if (msg.paused) {
    zoneDir = 0
    showZone(0, 0)
    el.style.filter = 'grayscale(1) drop-shadow(0 2px 3px rgba(0,0,0,.35))'
    el.style.opacity = '0.7'
    if (label) { label.textContent = 'Paused'; label.style.display = 'block' }
    return
  }
  el.style.filter = 'drop-shadow(0 2px 3px rgba(0,0,0,.35))'
  el.style.opacity = '1'
  if (label?.textContent === 'Paused') label.style.display = 'none'

  movePointer(px, py)

  // Draw the cursor pulled a little (10%) toward the button it's snapped to, so it
  // looks settled. (Just a little: Bob is big, and the yellow ring already marks the button.)
  const snap = getSnappedTarget()
  if (snap) {
    const r = snap.getBoundingClientRect()
    const cx = px + ((r.left + r.right) / 2 - px) * 0.1
    const cy = py + ((r.top + r.bottom) / 2 - py) * 0.1
    el.style.transform = `translate(${cx}px, ${cy}px)`
  }

  updateScrollZone(msg.y)
}

// ─── Scroll zones ───────────────────────────────────────────────────────────

let zoneDir = 0               // -1 = top zone, 1 = bottom zone, 0 = none
let zoneSince = 0
let zoneBar: HTMLDivElement | null = null

function showZone(dir: number, armed: number): void {
  if (!dir) {
    zoneBar?.remove()
    zoneBar = null
    return
  }
  if (!zoneBar || !document.documentElement.contains(zoneBar)) {
    zoneBar = document.createElement('div')
    zoneBar.id = 'accessibob-scroll-zone'
    zoneBar.setAttribute('aria-hidden', 'true')
    Object.assign(zoneBar.style, {
      position: 'fixed', left: '0', right: '0', height: `${(dir > 0 ? BOTTOM_ZONE : ZONE) * 100}vh`,
      zIndex: '2147483645', pointerEvents: 'none',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      font: '700 15px -apple-system, "Segoe UI", system-ui, sans-serif', color: '#003B71',
    } as Partial<CSSStyleDeclaration>)
    document.documentElement.appendChild(zoneBar)
  }
  const edge = dir > 0 ? 'bottom' : 'top'
  zoneBar.style.top = dir > 0 ? '' : '0'
  zoneBar.style.bottom = dir > 0 ? '0' : ''
  // Fills in while arming; solid once scrolling
  const strength = 0.25 + 0.45 * armed
  zoneBar.style.background = `linear-gradient(to ${edge}, rgba(255,199,44,0) 0%, rgba(255,199,44,${strength}) 100%)`
  zoneBar.textContent = armed < 1 ? (dir > 0 ? '▼ hold to scroll down' : '▲ hold to scroll up') : dir > 0 ? '▼ Scrolling down' : '▲ Scrolling up'
}

function updateScrollZone(y: number): void {
  const dir = y > 1 - BOTTOM_ZONE ? 1 : y < ZONE ? -1 : 0
  const now = performance.now()
  if (dir !== zoneDir) {
    zoneDir = dir
    zoneSince = now
  }
  if (!dir) return showZone(0, 0)
  const waited = now - zoneSince
  showZone(dir, Math.min(1, waited / ARM_MS))
  if (waited < ARM_MS) return
  // Speed: 4–30 px per frame, more the deeper into the zone, ramping up over 1.5 s
  const depth = dir > 0 ? (y - (1 - BOTTOM_ZONE)) / BOTTOM_ZONE : (ZONE - y) / ZONE
  const ramp = Math.min(1, 0.35 + (waited - ARM_MS) / 1500)
  const px = Math.round((4 + 26 * Math.min(1, depth)) * ramp) * dir
  if (!scrollStep(px)) showZone(dir, 1) // nothing left to scroll; keep the bar but don't move
}

// No gesture clicks in the first second after a page loads (or the camera
// connects): your face is often still mid-gesture from the click that opened it.
let quietUntil = performance.now() + 1000
export function quietClicksFor(ms: number): void {
  quietUntil = Math.max(quietUntil, performance.now() + ms)
}

function onClick(msg: { x?: number; y?: number }): void {
  if (performance.now() < quietUntil) {
    console.info('[AccessiBob] ignored a click gesture right after the page loaded')
    return
  }
  // AccessiBob just asked "Want me to open it?" → the click gesture means yes
  if (answerOfferByGesture()) {
    showLabel('Yes ✓')
    return
  }
  // Click where the cursor was when the gesture started (sent by the camera window)
  if (msg.x !== undefined && msg.y !== undefined) {
    movePointer(msg.x * innerWidth, msg.y * innerHeight)
  }
  const result = clickAtPointer()
  if (cursor) {
    cursor.style.filter = 'drop-shadow(0 0 8px #FFC72C) drop-shadow(0 0 3px #FFC72C) brightness(1.1)' // a happy glow on click
    window.setTimeout(() => {
      if (cursor) cursor.style.filter = 'drop-shadow(0 2px 3px rgba(0,0,0,.35))'
    }, 200)
  }
  showLabel(result)
}

/** A message from the camera panel (through the direct line, or Chrome messaging as a fallback). */
export function handleCameraMessage(msg: { type?: string }): void {
  if (msg?.type === 'accessibob-head') onHead(msg as HeadMessage)
  else if (msg?.type === 'accessibob-click') onClick(msg as { x?: number; y?: number })
  else if (msg?.type === 'accessibob-feedback') showLabel((msg as { text?: string }).text ?? '', 1200)
  else if (msg?.type === 'accessibob-status') setWidgetStatus(msg as unknown as StatusMessage)
}

/** Head control stopped (or this tab hidden): remove the cursor and panel. */
export function stopCameraCursor(): void {
  window.clearTimeout(hideTimer)
  hideCursor()
}

/** Start listening for the head control window. Safe to call once per page. */
export function initCameraCursor(): void {
  chrome.runtime.onMessage.addListener((msg: { type?: string }) => handleCameraMessage(msg))
}
