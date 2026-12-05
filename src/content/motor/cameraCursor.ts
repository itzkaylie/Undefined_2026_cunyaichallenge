// On-page cursor for camera head control.
//
// The head control window (src/camera) sends the head position every frame.
// Here we draw a big, easy-to-see cursor, feed it into pointer assist (so the
// magnet and dwell click work with your head), scroll at the screen edges,
// and click when the click gesture fires.

import { movePointer, clickAtPointer } from './pointerAssist'

const CURSOR_ID = 'accessibob-head-cursor'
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
}

interface HeadMessage {
  type: 'accessibob-head'
  active: boolean
  paused?: boolean
  x?: number
  y?: number
}

function onHead(msg: HeadMessage): void {
  window.clearTimeout(hideTimer)
  if (!msg.active || msg.x === undefined || msg.y === undefined) {
    hideCursor()
    return
  }
  // Hide if the camera window stops sending (closed or frozen)
  hideTimer = window.setTimeout(hideCursor, 1500)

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

  // Edge scrolling: look toward the top or bottom of the screen to scroll
  if (msg.y > 1 - EDGE) {
    window.scrollBy(0, ((msg.y - (1 - EDGE)) / EDGE) * 30)
  } else if (msg.y < EDGE) {
    window.scrollBy(0, -((EDGE - msg.y) / EDGE) * 30)
  }
}

function onClick(): void {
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
    else if (msg?.type === 'accessibob-click') onClick()
  })
}
