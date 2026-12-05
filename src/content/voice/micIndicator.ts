// Floating microphone badge shown on the page while voice is on.
// Shows whether AccessiBob is listening and what it just heard/did.
// Plain DOM (no React) so it loads instantly on every page.

import type { MicState } from './recognition'

const BADGE_ID = 'accessibob-mic-indicator'

const STATE_TEXT: Record<MicState, string> = {
  listening: 'Listening…',
  idle: 'Voice paused',
  blocked: 'Microphone blocked — allow it in the address bar',
  unsupported: 'Voice is not supported in this browser',
}

let badge: HTMLDivElement | null = null
let dot: HTMLSpanElement | null = null
let stateLine: HTMLSpanElement | null = null
let messageLine: HTMLSpanElement | null = null
let messageTimer: number | undefined
let modeLabel = ''

function ensureBadge(): HTMLDivElement {
  if (badge && document.body.contains(badge)) return badge

  badge = document.createElement('div')
  badge.id = BADGE_ID
  badge.setAttribute('role', 'status')
  badge.setAttribute('aria-live', 'polite')
  Object.assign(badge.style, {
    position: 'fixed',
    right: '16px',
    bottom: '72px', // sits above the "Exit simplified view" button
    zIndex: '2147483646',
    maxWidth: '280px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    padding: '10px 14px',
    background: '#003B71',
    color: '#ffffff',
    borderRadius: '8px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
    font: '14px/1.4 -apple-system, "Segoe UI", system-ui, sans-serif',
    pointerEvents: 'none',
  } as Partial<CSSStyleDeclaration>)

  const top = document.createElement('div')
  Object.assign(top.style, { display: 'flex', alignItems: 'center', gap: '8px', fontWeight: '600' })

  dot = document.createElement('span')
  Object.assign(dot.style, {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    flex: '0 0 auto',
    background: '#9ca3af',
  })

  stateLine = document.createElement('span')
  top.append(dot, stateLine)

  messageLine = document.createElement('span')
  Object.assign(messageLine.style, { fontSize: '13px', color: '#FFC72C' })

  badge.append(top, messageLine)
  document.body.appendChild(badge)

  // Gentle pulse for the "listening" dot
  if (!document.getElementById('accessibob-mic-style')) {
    const style = document.createElement('style')
    style.id = 'accessibob-mic-style'
    style.textContent = `
@keyframes accessibob-pulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
@media (prefers-reduced-motion: reduce) { #${BADGE_ID} span { animation: none !important } }`
    document.head.appendChild(style)
  }
  return badge
}

/** "Commands", "Dictation" or "Commands + Dictation" — shown next to the state. */
export function setMode(label: string): void {
  modeLabel = label
}

export function showState(state: MicState): void {
  ensureBadge()
  if (!dot || !stateLine) return
  stateLine.textContent = STATE_TEXT[state] + (state === 'listening' && modeLabel ? ` (${modeLabel})` : '')
  dot.style.background = state === 'listening' ? '#ef4444' : state === 'blocked' ? '#f59e0b' : '#9ca3af'
  dot.style.animation = state === 'listening' ? 'accessibob-pulse 1.2s ease-in-out infinite' : 'none'
}

/** Show what was heard / done for a few seconds. */
export function showMessage(text: string, ms = 4000): void {
  ensureBadge()
  if (!messageLine) return
  messageLine.textContent = text
  window.clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => {
    if (messageLine) messageLine.textContent = ''
  }, ms)
}

/**
 * Yes / No buttons while AccessiBob waits for an answer ("Want me to open it?").
 * The badge itself ignores the mouse; only these buttons can be clicked.
 */
export function showOfferButtons(open: boolean, onYes: () => void, onNo: () => void): void {
  document.getElementById('accessibob-offer-buttons')?.remove()
  if (!open) return
  const box = ensureBadge()
  const row = document.createElement('div')
  row.id = 'accessibob-offer-buttons'
  Object.assign(row.style, { display: 'flex', gap: '8px', marginTop: '4px', pointerEvents: 'auto' })
  const make = (text: string, primary: boolean, act: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    Object.assign(b.style, {
      flex: '1',
      padding: '8px 10px',
      minHeight: '36px',
      borderRadius: '6px',
      border: '2px solid #FFC72C',
      background: primary ? '#FFC72C' : 'transparent',
      color: primary ? '#003B71' : '#ffffff',
      font: '700 14px -apple-system, "Segoe UI", system-ui, sans-serif',
      cursor: 'pointer',
    } as Partial<CSSStyleDeclaration>)
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      row.remove()
      act()
    })
    return b
  }
  row.append(make('Yes', true, onYes), make('No', false, onNo))
  box.appendChild(row)
}

export function removeBadge(): void {
  window.clearTimeout(messageTimer)
  document.getElementById(BADGE_ID)?.remove()
  badge = dot = stateLine = messageLine = null
}
