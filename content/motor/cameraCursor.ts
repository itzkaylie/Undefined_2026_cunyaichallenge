// On-page cursor for camera head control.
//
// The head control window (src/camera) sends the head position every frame.
// Here we draw a big, easy-to-see cursor, feed it into pointer assist (so the
// magnet and dwell click work with your head), scroll at the screen edges,
// and click when the click gesture fires.

import { movePointer, clickAtPointer, getSnappedTarget } from './pointerAssist'
import { drawFaceOutline } from '../../camera/headMath'
import { answerOfferByGesture } from '../voice'

const CURSOR_ID = 'accessibob-head-cursor'
const WIDGET_ID = 'accessibob-face-widget'
const EDGE = 0.08 // top/bottom 8% of the screen scrolls the page

let cursor: HTMLDivElement | null = null
let label: HTMLSpanElement | null = null
let hideTimer: number | undefined

function ensureCursor(): HTMLDivElement {
  if (cursor && document.documentElement.contains(cursor)) return cursor
  cursor = document.createElement('div')
  cursor.id = CURSOR_ID
  cursor.setAttribute('aria-hidden', 'true')
  Object.assign(cursor.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '28px',
    height: '28px',
    marginLeft: '-14px',
    marginTop: '-14px',
    borderRadius: '50%',
    border: '3px solid #003B71',
    background: 'rgba(255, 199, 44, 0.65)',
    boxShadow: '0 0 0 2px #fff',
    zIndex: '2147483647',
    pointerEvents: 'none', // must never block the click it makes
    transition: 'transform 40ms linear, background 150ms',
    willChange: 'transform',
  } as Partial<CSSStyleDeclaration>)

  label = document.createElement('span')
  Object.assign(label.style, {
    position: 'absolute',
    top: '32px',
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

function ensureWidget(): void {
  if (widget && document.documentElement.contains(widget)) return
  widget = document.createElement('div')
  widget.id = WIDGET_ID
  widget.setAttribute('aria-hidden', 'true')
  Object.assign(widget.style, {
    position: 'fixed',
    left: '16px',
    bottom: '16px', // moved above the read-aloud toolbar by positionWidget()
    width: '160px',
    padding: '8px',
    boxSizing: 'border-box',
    background: '#003B71',
    borderRadius: '10px',
    boxShadow: '0 2px 10px rgba(0,0,0,.45)',
    zIndex: '2147483646',
    pointerEvents: 'none', // never blocks the page
    font: '600 12px/1.3 -apple-system, "Segoe UI", system-ui, sans-serif',
    color: '#fff',
  } as Partial<CSSStyleDeclaration>)

  widgetCanvas = document.createElement('canvas')
  widgetCanvas.width = 268 // 2x for sharp lines
  widgetCanvas.height = 200
  Object.assign(widgetCanvas.style, { width: '100%', aspectRatio: '268 / 200', display: 'block', background: '#00264a', borderRadius: '6px' })

  const meter = document.createElement('div')
  Object.assign(meter.style, { position: 'relative', height: '6px', marginTop: '6px', background: 'rgba(255,255,255,.25)', borderRadius: '3px', overflow: 'hidden' })
  widgetMeter = document.createElement('div')
  Object.assign(widgetMeter.style, { position: 'absolute', left: '0', top: '0', bottom: '0', width: '0%', background: '#FFC72C' })
  widgetMark = document.createElement('div')
  Object.assign(widgetMark.style, { position: 'absolute', top: '0', bottom: '0', width: '2px', background: '#fff', left: '50%' })
  meter.append(widgetMeter, widgetMark)

  widgetStatus = document.createElement('div')
  widgetStatus.style.marginTop = '5px'

  widget.append(widgetCanvas, meter, widgetStatus)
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
  if (ctx) {
    ctx.clearRect(0, 0, widgetCanvas.width, widgetCanvas.height)
    if (msg.face) {
      drawFaceOutline(ctx, fitToBox(msg.face), widgetCanvas.width, widgetCanvas.height, { mirror: true, lineWidth: 2.5 })
    }
  }
  widgetMeter.style.width = `${Math.round((msg.gesture ?? 0) * 100)}%`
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
  widgetStatus.style.color = msg.noFace || msg.paused || msg.windowHidden ? '#FFC72C' : '#fff'
}

function hideWidget(): void {
  widget?.remove()
  widget = widgetCanvas = widgetStatus = widgetMeter = widgetMark = null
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
  if (msg.noFace || msg.calibrating) return // keep the cursor where it is

  const el = ensureCursor()
  const px = msg.x * innerWidth
  const py = msg.y * innerHeight
  el.style.transform = `translate(${px}px, ${py}px)`

  if (msg.paused) {
    el.style.background = 'rgba(160, 160, 160, 0.6)'
    if (label) { label.textContent = 'Paused'; label.style.display = 'block' }
    return
  }
  el.style.background = 'rgba(255, 199, 44, 0.65)'
  if (label?.textContent === 'Paused') label.style.display = 'none'

  movePointer(px, py)

  // Draw the cursor pulled a little (30%) toward the button it's snapped to,
  // so it looks settled while still visibly following your head.
  const snap = getSnappedTarget()
  if (snap) {
    const r = snap.getBoundingClientRect()
    const cx = px + ((r.left + r.right) / 2 - px) * 0.3
    const cy = py + ((r.top + r.bottom) / 2 - py) * 0.3
    el.style.transform = `translate(${cx}px, ${cy}px)`
  }

  // Edge scrolling: look toward the top or bottom of the screen to scroll
  if (msg.y > 1 - EDGE) {
    window.scrollBy(0, ((msg.y - (1 - EDGE)) / EDGE) * 30)
  } else if (msg.y < EDGE) {
    window.scrollBy(0, -((EDGE - msg.y) / EDGE) * 30)
  }
}

function onClick(msg: { x?: number; y?: number }): void {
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
    cursor.style.background = 'rgba(0, 59, 113, 0.8)'
    window.setTimeout(() => {
      if (cursor) cursor.style.background = 'rgba(255, 199, 44, 0.65)'
    }, 200)
  }
  showLabel(result)
}

/** Start listening for the head control window. Safe to call once per page. */
export function initCameraCursor(): void {
  chrome.runtime.onMessage.addListener((msg: { type?: string }) => {
    if (msg?.type === 'accessibob-head') onHead(msg as HeadMessage)
    else if (msg?.type === 'accessibob-click') onClick(msg as { x?: number; y?: number })
    else if (msg?.type === 'accessibob-feedback') showLabel((msg as { text?: string }).text ?? '', 1200)
  })
}
