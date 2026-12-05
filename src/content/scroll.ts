// Scrolling that works on real websites, shared by voice commands and head control.
//
// Many web apps (Google Docs, Gmail, Canvas, Brightspace) don't scroll the
// page itself: a box inside the page scrolls. So we find what actually scrolls,
// test that it really moves, and fall back to the next candidate if it doesn't.

import { getPointer } from './motor/pointerAssist'

// Many web apps (Google Docs, Gmail, Canvas, Brightspace) don't scroll the
// page itself: a box inside the page scrolls. So we find what actually scrolls.

function canScroll(el: Element): boolean {
  if (el.scrollHeight - el.clientHeight < 20) return false
  if (el === document.scrollingElement) {
    // The page itself: scrollable unless the site turned page scrolling off
    const hidden = (x: Element | null) => !!x && /hidden|clip/.test(getComputedStyle(x).overflowY)
    return !(hidden(document.documentElement) && hidden(document.body))
  }
  const oy = getComputedStyle(el).overflowY
  return oy === 'auto' || oy === 'scroll' || oy === 'overlay'
}

/** How much of the screen a box covers (0–1). */
function screenShare(el: Element): number {
  if (el === document.scrollingElement) return 1
  const r = el.getBoundingClientRect()
  const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0))
  const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0))
  return (w * h) / (innerWidth * innerHeight)
}

/** Room left to scroll in that direction (px). */
function room(el: Element, down: boolean): number {
  return down ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop
}

/** A short description of an element for the console, e.g. div.scroll-area#main */
function describe(el: Element): string {
  if (el === document.scrollingElement) return 'the page'
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
  return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${cls ? '.' + cls : ''}`
}

/**
 * Places that might scroll, best first:
 *   1. a BIG scrolling box under the cursor (a document area, a chat, an email list);
 *      small ones like thumbnails, dropdowns and previews are skipped
 *   2. the page itself (and <body>, which some sites scroll instead)
 *   3. other scrolling boxes, biggest first (web apps where the page doesn't scroll)
 * Only places that can still move in that direction count.
 */
function scrollCandidates(down: boolean): Element[] {
  const list: Element[] = []
  const add = (el: Element | null) => {
    if (el && !list.includes(el) && !el.closest('[id^="accessibob-"]') && canScroll(el) && room(el, down) > 2) list.push(el)
  }
  const pt = getPointer()
  const x = pt.x >= 0 ? pt.x : innerWidth / 2
  const y = pt.y >= 0 ? pt.y : innerHeight / 2
  for (let el = document.elementFromPoint(x, y); el && el !== document.documentElement; el = el.parentElement) {
    if (screenShare(el) >= 0.25) add(el)
  }
  add(document.scrollingElement)
  add(document.body)
  const rest = Array.from(document.querySelectorAll('body *'))
    .filter((el) => screenShare(el) >= 0.1)
    .sort((a, b) => screenShare(b) - screenShare(a))
  rest.forEach(add)
  return list
}

/** Try to move `el` by `delta` px. If it really moves, scroll it smoothly and return true. */
function tryScroll(el: Element, delta: number): boolean {
  const before = el.scrollTop
  el.scrollTo({ top: before + delta, behavior: 'instant' as ScrollBehavior }) // test jump ("instant" beats CSS smooth scrolling)
  const after = el.scrollTop
  if (Math.abs(after - before) < 1) return false
  el.scrollTo({ top: before, behavior: 'instant' as ScrollBehavior })     // undo the test…
  el.scrollTo({ top: before + delta, behavior: 'smooth' })                  // …and glide there instead
  console.info(`[AccessiBob] scrolled ${describe(el)} from ${Math.round(before)} toward ${Math.round(after)}`)
  return true
}

/** Scroll by a fraction of the visible height (+ down, − up). Returns a message. */
export function scrollBy(fraction: number): string {
  const down = fraction > 0
  const list = scrollCandidates(down)
  for (const el of list) {
    const height = el === document.scrollingElement || el === document.body ? innerHeight : el.clientHeight
    if (tryScroll(el, Math.round(height * fraction))) return down ? 'Scrolling down' : 'Scrolling up'
  }
  // Last resort: the window itself
  const before = window.scrollY
  window.scrollBy({ top: Math.round(innerHeight * fraction), behavior: 'instant' as ScrollBehavior })
  if (window.scrollY !== before) return down ? 'Scrolling down' : 'Scrolling up'
  console.warn('[AccessiBob] could not scroll. Tried:', list.map(describe), 'page size:', document.documentElement.scrollHeight, 'window:', innerHeight)
  return down ? 'Already at the bottom, or I can’t scroll this page' : 'Already at the top, or I can’t scroll this page'
}

export function scrollToEnd(top: boolean): string {
  for (const el of scrollCandidates(!top)) {
    const target = top ? 0 : el.scrollHeight
    if (tryScroll(el, target - el.scrollTop)) return top ? 'Top of page' : 'Bottom of page'
  }
  return top ? 'Already at the top' : 'Already at the bottom'
}

// ─── Continuous scrolling (head control's scroll zones) ─────────────────────

let held: { el: Element; down: boolean; at: number } | null = null

/**
 * Scroll a few pixels right now (called every camera frame while the head
 * cursor is in a scroll zone). Remembers what it scrolled, so it keeps
 * scrolling the same thing. Returns false if nothing can move that way.
 */
export function scrollStep(px: number): boolean {
  const down = px > 0
  const now = performance.now()
  if (!held || held.down !== down || now - held.at > 600 || room(held.el, down) <= 0) {
    held = null
    for (const el of scrollCandidates(down)) {
      const before = el.scrollTop
      el.scrollTo({ top: before + px, behavior: 'instant' as ScrollBehavior })
      if (Math.abs(el.scrollTop - before) >= 1) {
        held = { el, down, at: now }
        console.info(`[AccessiBob] head scrolling ${describe(el)}`)
        return true
      }
    }
    return false
  }
  held.at = now
  const before = held.el.scrollTop
  held.el.scrollTo({ top: before + px, behavior: 'instant' as ScrollBehavior })
  return Math.abs(held.el.scrollTop - before) >= 1 || room(held.el, down) > 0
}
