// Pointer assist — the "magnetic cursor".
//
// Problem: with a head pointer, eye tracker or shaky hand, hitting a small
// link or checkbox is the hardest part of using the web. Built-in tools
// (Apple head pointer, Windows, ChromeOS Face control) move a cursor, but they
// don't know where the buttons are. AccessiBob runs inside the page, so it does.
//
// What it does:
//   1. Magnet:  finds the button/link nearest the pointer and highlights it.
//   2. Snap click: a click that lands NEAR a target (empty space) clicks the target.
//   3. Dwell click (optional): resting on a target for a moment clicks it —
//      no physical click needed at all.
//
// Pointer sources: any mouse-like input (mouse, trackpad, OS head pointer,
// eye tracker) works automatically through mouse events. A camera head
// pointer can call `movePointer(x, y)` and `clickAtPointer()` directly.

import type { PointerPreferences } from '../../shared/preferences'

const RING_ID = 'accessibob-magnet-ring'

/** Things a person can click or type into. */
const TARGET_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  'label[for]',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="radio"]',
  '[role="option"]',
  '[role="switch"]',
  '[contenteditable="true"]',
  '[onclick]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

// ─── State ──────────────────────────────────────────────────────────────────

let prefs: PointerPreferences | null = null // null = assist is off
let pointerX = -1
let pointerY = -1
let snapped: HTMLElement | null = null
let ring: HTMLDivElement | null = null
let progress: HTMLDivElement | null = null

let candidates: HTMLElement[] = []
let candidatesStamp = 0
let frameRequested = false

let dwellTimer: number | undefined
let dwellArmed = true // after a dwell click, leave the target before it can fire again

// Always remember where the pointer is (two numbers — negligible cost), so the
// voice command "click" can work even if the magnet is off.
window.addEventListener(
  'mousemove',
  (e) => {
    pointerX = e.clientX
    pointerY = e.clientY
  },
  { passive: true, capture: true }
)

// ─── Finding the nearest target ─────────────────────────────────────────────

function refreshCandidates(): void {
  const now = performance.now()
  if (now - candidatesStamp < 500 && candidates.length) return
  candidatesStamp = now
  candidates = Array.from(document.querySelectorAll<HTMLElement>(TARGET_SELECTOR)).filter(
    (el) => !el.closest(`#${RING_ID}`) && !(el as HTMLInputElement).disabled
  )
}

/** Whole-page wrappers and big sections with click handlers aren't real targets. */
function isContainer(el: Element): boolean {
  if (el === document.body || el === document.documentElement) return true
  const r = el.getBoundingClientRect()
  return r.width * r.height > innerWidth * innerHeight * 0.4
}

/** The real target an element belongs to (skipping page-sized wrappers), or null. */
function targetFor(el: Element | null): HTMLElement | null {
  let t = el?.closest?.<HTMLElement>(TARGET_SELECTOR) ?? null
  while (t && isContainer(t)) {
    t = t.parentElement?.closest<HTMLElement>(TARGET_SELECTOR) ?? null
  }
  return t
}

/** Distance from a point to the nearest edge of a rectangle (0 if inside). */
function distanceToRect(x: number, y: number, r: DOMRect): number {
  const dx = Math.max(r.left - x, 0, x - r.right)
  const dy = Math.max(r.top - y, 0, y - r.bottom)
  return Math.hypot(dx, dy)
}

function isShown(el: HTMLElement, r: DOMRect): boolean {
  if (r.width < 2 || r.height < 2) return false
  if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false
  const s = getComputedStyle(el)
  return s.visibility !== 'hidden' && s.display !== 'none' && s.pointerEvents !== 'none'
}

function findNearest(x: number, y: number, radius: number): HTMLElement | null {
  refreshCandidates()
  let best: HTMLElement | null = null
  let bestDist = Infinity
  let bestArea = Infinity

  for (const el of candidates) {
    const r = el.getBoundingClientRect()
    // Cheap rejection before the more expensive style check
    if (r.left - radius > x || r.right + radius < x || r.top - radius > y || r.bottom + radius < y) continue
    if (!isShown(el, r)) continue
    const d = distanceToRect(x, y, r)
    if (d > radius) continue
    const area = r.width * r.height
    // Skip huge containers (a whole section with a click handler) —
    // they would swallow the pointer everywhere and hide the real buttons.
    if (isContainer(el)) continue
    // Closest wins; if two are equally close (e.g. a link inside a big card),
    // the smaller, more specific one wins.
    if (d < bestDist - 0.5 || (Math.abs(d - bestDist) <= 0.5 && area < bestArea)) {
      best = el
      bestDist = d
      bestArea = area
    }
  }

  // Stickiness: don't jump away from the current target unless the new one
  // is clearly closer. Stops flickering between two neighbours (and helps
  // with head-pointer jitter).
  // (Never stick to a container when the pointer reaches a button inside it.)
  if (snapped && best && best !== snapped && !snapped.contains(best) && document.contains(snapped)) {
    const cur = snapped.getBoundingClientRect()
    const curDist = distanceToRect(x, y, cur)
    if (curDist <= radius && isShown(snapped, cur) && curDist - bestDist < 25) return snapped
  }
  return best
}

// ─── Highlight ring ─────────────────────────────────────────────────────────

function ensureRing(): HTMLDivElement {
  if (ring && document.documentElement.contains(ring)) return ring
  ring = document.createElement('div')
  ring.id = RING_ID
  ring.setAttribute('aria-hidden', 'true')
  Object.assign(ring.style, {
    position: 'fixed',
    zIndex: '2147483645',
    pointerEvents: 'none', // never block the click it is helping with
    // Team design: a thick, glowing yellow ring around the button Bob is on.
    // A thin dark inner line keeps it visible on yellow or white pages.
    border: '5px solid #FFC72C',
    borderRadius: '14px',
    boxShadow: '0 0 0 3px rgba(255, 199, 44, 0.35), 0 0 18px 4px rgba(255, 199, 44, 0.55), inset 0 0 0 1px rgba(0, 59, 113, 0.35)',
    transition: 'top 80ms, left 80ms, width 80ms, height 80ms',
    display: 'none',
    overflow: 'hidden',
  } as Partial<CSSStyleDeclaration>)

  progress = document.createElement('div')
  Object.assign(progress.style, {
    position: 'absolute',
    left: '0',
    bottom: '0',
    height: '5px',
    width: '0%',
    background: '#003B71',
  })
  ring.appendChild(progress)
  document.documentElement.appendChild(ring)
  return ring
}

function drawRing(): void {
  const el = snapped
  if (!el) {
    if (ring) ring.style.display = 'none'
    return
  }
  const r = el.getBoundingClientRect()
  const pad = 6
  const box = ensureRing()
  Object.assign(box.style, {
    display: 'block',
    left: `${r.left - pad}px`,
    top: `${r.top - pad}px`,
    width: `${r.width + pad * 2}px`,
    height: `${r.height + pad * 2}px`,
  })
}

// ─── Dwell click ────────────────────────────────────────────────────────────

function resetDwell(): void {
  window.clearTimeout(dwellTimer)
  dwellTimer = undefined
  if (progress) {
    progress.style.transition = 'none'
    progress.style.width = '0%'
  }
}

function startDwell(): void {
  resetDwell()
  if (!prefs?.dwellClickEnabled || !snapped || !dwellArmed) return
  const target = snapped
  const ms = prefs.dwellMs
  if (progress) {
    // Force a reflow so the transition restarts from 0
    void progress.offsetWidth
    progress.style.transition = `width ${ms}ms linear`
    progress.style.width = '100%'
  }
  dwellTimer = window.setTimeout(() => {
    if (snapped === target) {
      activate(target)
      dwellArmed = false
    }
    resetDwell()
  }, ms)
}

// ─── Clicking ───────────────────────────────────────────────────────────────

function flash(): void {
  if (!ring) return
  ring.style.background = 'rgba(255, 199, 44, 0.45)'
  window.setTimeout(() => {
    if (ring) ring.style.background = 'transparent'
  }, 200)
}

/** Click a target the way a person would: focus fields, click everything else. */
export function activate(el: HTMLElement): void {
  flash()
  const isTextField =
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    el.isContentEditable ||
    (el instanceof HTMLInputElement &&
      !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'image', 'range', 'color'].includes(el.type))
  if (isTextField) {
    el.focus()
    return
  }
  el.focus({ preventScroll: true })
  el.click()
}

/**
 * Click whatever the pointer is on (or snapped to). Used by the voice command
 * "click" and by camera gestures. Returns a message for the user.
 */
export function clickAtPointer(): string {
  if (pointerX < 0) return 'Move the pointer over something first'
  const radius = prefs?.magnetRadius ?? 0
  const target =
    (prefs ? findNearest(pointerX, pointerY, radius) : null) ??
    targetFor(document.elementFromPoint(pointerX, pointerY))
  if (!target) return 'Nothing to click here'
  activate(target)
  const name = (target.getAttribute('aria-label') || target.innerText || target.getAttribute('title') || '').trim()
  return name ? `Clicked "${name.slice(0, 40)}"` : 'Clicked'
}

/**
 * Snap click: if a real click lands on empty space near a target, click the
 * target instead. Makes every button effectively bigger.
 */
function onClickCapture(e: MouseEvent): void {
  if (!prefs || !e.isTrusted || e.button !== 0) return // ignore our own synthetic clicks
  if (targetFor(e.target as Element | null)) return // they hit a real target — leave it alone
  if (window.getSelection()?.toString()) return // they were selecting text
  const target = findNearest(e.clientX, e.clientY, prefs.magnetRadius)
  if (!target) return
  e.preventDefault()
  e.stopPropagation()
  e.stopImmediatePropagation()
  activate(target)
}

// ─── Main loop ──────────────────────────────────────────────────────────────

function update(): void {
  frameRequested = false
  if (!prefs || pointerX < 0) return

  const next = findNearest(pointerX, pointerY, prefs.magnetRadius)
  if (next !== snapped) {
    snapped = next
    dwellArmed = true // moved to a new target (or away): dwell may fire again
    startDwell()
  }
  drawRing()
}

function requestUpdate(): void {
  if (frameRequested) return
  frameRequested = true
  requestAnimationFrame(update)
}

/** Feed a pointer position from any source (mouse events or the camera). */
/** The button/link the pointer is currently snapped to (for drawing the head cursor). */
/** Where the mouse or head cursor is (x = -1 if it hasn't moved yet). */
export function getPointer(): { x: number; y: number } {
  return { x: pointerX, y: pointerY }
}

export function getSnappedTarget(): HTMLElement | null {
  return prefs && snapped && document.contains(snapped) ? snapped : null
}

export function movePointer(x: number, y: number): void {
  pointerX = x
  pointerY = y
  if (prefs) requestUpdate()
}

function onMouseMove(e: MouseEvent): void {
  movePointer(e.clientX, e.clientY)
}

function onScrollOrResize(): void {
  candidatesStamp = 0 // layout changed — recheck which targets are on screen
  requestUpdate()
}

function onMouseLeave(e: MouseEvent): void {
  if (e.relatedTarget === null) {
    // Pointer left the window
    snapped = null
    resetDwell()
    drawRing()
  }
}

// ─── On / off ───────────────────────────────────────────────────────────────

export function updatePointerAssist(p: PointerPreferences | undefined): void {
  const turnOn = !!p?.magnetEnabled
  const wasOn = prefs !== null

  if (!turnOn) {
    if (wasOn) {
      prefs = null
      window.removeEventListener('mousemove', onMouseMove, true)
      window.removeEventListener('click', onClickCapture, true)
      window.removeEventListener('scroll', onScrollOrResize, true)
      window.removeEventListener('resize', onScrollOrResize)
      document.removeEventListener('mouseout', onMouseLeave)
      resetDwell()
      snapped = null
      ring?.remove()
      ring = progress = null
    }
    return
  }

  prefs = { ...p! }
  if (!wasOn) {
    window.addEventListener('mousemove', onMouseMove, { passive: true, capture: true })
    window.addEventListener('click', onClickCapture, true)
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true })
    window.addEventListener('resize', onScrollOrResize, { passive: true })
    document.addEventListener('mouseout', onMouseLeave)
  }
  // Settings changed (e.g. dwell time) — restart the dwell on the current target
  if (!prefs.dwellClickEnabled) resetDwell()
  candidatesStamp = 0
  requestUpdate()
}
