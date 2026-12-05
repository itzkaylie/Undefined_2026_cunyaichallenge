// AccessiBob's speech bubble on the page (team design).
//
//   ┌ AccessiBob ┐
//   │ Open the Outline tab? Say yes or no.        │   ← yellow bubble: what AccessiBob says
//   [✓ Yes] [✗ No]                                     ← only while AccessiBob is asking
//
// Shows whether AccessiBob is listening (the dot in the tab) and what it just
// heard, did or answered. Plain DOM (no React) so it loads instantly on every page.
// The art is in public/ui/ (bubble.png, reply.png).

import type { MicState } from './recognition'

const BADGE_ID = 'accessibob-mic-indicator'
const STYLE_ID = 'accessibob-mic-style'

const STATE_TEXT: Record<MicState, string> = {
  listening: 'Listening… say “help”',
  idle: 'Voice paused',
  blocked: 'Microphone blocked: allow it in the address bar',
  unsupported: 'Voice is not supported in this browser',
}

const FUN = '"Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", "Marker Felt", cursive'

let badge: HTMLDivElement | null = null
let dot: HTMLSpanElement | null = null
let stateLine: HTMLSpanElement | null = null
let messageLine: HTMLSpanElement | null = null
let messageTimer: number | undefined
let modeLabel = ''

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return
  const url = (f: string) => chrome.runtime.getURL(`ui/${f}`)
  const style = document.createElement('style')
  style.id = STYLE_ID
  // The bubble art stretches in the middle only (CSS border-image), so the
  // tab and the tail keep their shape however long the message is.
  style.textContent = `
#${BADGE_ID} { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; pointer-events: none; font: 15px/1.35 ${FUN}; color: #3b2a10; }
#${BADGE_ID} * { box-sizing: border-box; }
#${BADGE_ID} .ab-bubble { position: relative; isolation: isolate; min-width: 270px; max-width: 400px; padding: 34px 60px 30px 22px; }
#${BADGE_ID} .ab-bubble::before { content: ""; position: absolute; inset: 0; z-index: -1; border-style: solid; border-width: 28px 46px 30px 145px; border-image: url(${url('bubble.png')}) 66 110 70 345 fill stretch; filter: drop-shadow(0 3px 6px rgba(0,0,0,.18)); }
#${BADGE_ID} .ab-tab { position: absolute; left: 44px; top: 6px; width: 100px; height: 21px; display: flex; align-items: center; justify-content: center; gap: 5px; font: 700 12.5px ${FUN}; color: #3b2a10; }
#${BADGE_ID} .ab-dot { width: 8px; height: 8px; border-radius: 50%; background: #9ca3af; flex: none; }
#${BADGE_ID} .ab-state { display: block; font-size: 13px; color: #7a6338; }
#${BADGE_ID} .ab-text { display: block; font-weight: 700; }
#${BADGE_ID} .ab-text:empty, #${BADGE_ID} .ab-state:empty { display: none; }
#${BADGE_ID} .ab-replies { display: flex; gap: 10px; pointer-events: auto; }
#${BADGE_ID} .ab-reply { all: unset; position: relative; width: 168px; aspect-ratio: 380 / 96; background: url(${url('reply.png')}) center / 100% 100% no-repeat; cursor: pointer; }
#${BADGE_ID} .ab-reply:focus-visible { outline: 3px solid #f59f00; outline-offset: 2px; border-radius: 10px; }
#${BADGE_ID} .ab-reply:hover { filter: brightness(1.06) drop-shadow(0 0 5px #ffe066); }
#${BADGE_ID} .ab-icon { position: absolute; left: 6.4%; top: 21.8%; width: 12.6%; height: 49.7%; display: flex; align-items: center; justify-content: center; }
#${BADGE_ID} .ab-icon svg { width: 70%; height: 70%; }
#${BADGE_ID} .ab-label { position: absolute; left: 22%; right: 10%; top: 15%; bottom: 21%; display: flex; align-items: center; justify-content: center; font: 700 18px ${FUN}; color: #0b2f6b; }
@keyframes accessibob-pulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
@media (prefers-reduced-motion: reduce) { #${BADGE_ID} .ab-dot { animation: none !important } }`
  document.head.appendChild(style)
}

function ensureBadge(): HTMLDivElement {
  if (badge && document.body.contains(badge)) return badge
  ensureStyle()

  badge = document.createElement('div')
  badge.id = BADGE_ID

  const bubble = document.createElement('div')
  bubble.className = 'ab-bubble'
  bubble.setAttribute('role', 'status')
  bubble.setAttribute('aria-live', 'polite')

  const tab = document.createElement('span')
  tab.className = 'ab-tab'
  dot = document.createElement('span')
  dot.className = 'ab-dot'
  tab.append(dot, document.createTextNode('AccessiBob'))

  messageLine = document.createElement('span')
  messageLine.className = 'ab-text'
  stateLine = document.createElement('span')
  stateLine.className = 'ab-state'

  bubble.append(tab, messageLine, stateLine)
  badge.append(bubble)
  document.body.appendChild(badge)
  return badge
}

/** "Commands", "Dictation" or "Commands + Dictation" (kept for the console; the bubble stays simple). */
export function setMode(label: string): void {
  modeLabel = label
}

let lastState: MicState = 'idle'

export function showState(state: MicState): void {
  lastState = state
  ensureBadge()
  if (!dot || !stateLine) return
  // The state line shows only when AccessiBob has nothing else to say
  stateLine.textContent = messageLine?.textContent ? '' : STATE_TEXT[state]
  stateLine.title = modeLabel
  dot.style.background = state === 'listening' ? '#ef4444' : state === 'blocked' ? '#f59e0b' : '#9ca3af'
  dot.style.animation = state === 'listening' ? 'accessibob-pulse 1.2s ease-in-out infinite' : 'none'
}

/** Show what was heard / done / answered for a while. */
export function showMessage(text: string, ms = 4000): void {
  ensureBadge()
  if (!messageLine || !stateLine) return
  messageLine.textContent = text
  stateLine.textContent = ''
  window.clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => {
    if (messageLine) messageLine.textContent = ''
    showState(lastState)
  }, ms)
}

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#16a34a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#dc2626"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>'

/**
 * Yes / No buttons while AccessiBob waits for an answer ("Want me to open it?").
 * The bubble itself ignores the mouse; only these buttons can be clicked.
 */
export function showOfferButtons(open: boolean, onYes: () => void, onNo: () => void): void {
  document.getElementById('accessibob-offer-buttons')?.remove()
  if (!open) return
  const box = ensureBadge()
  const row = document.createElement('div')
  row.id = 'accessibob-offer-buttons'
  row.className = 'ab-replies'
  const make = (text: string, icon: string, act: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'ab-reply'
    b.setAttribute('aria-label', text)
    b.innerHTML = `<span class="ab-icon">${icon}</span><span class="ab-label">${text}</span>`
    b.addEventListener('click', (e) => {
      e.stopPropagation()
      row.remove()
      act()
    })
    return b
  }
  row.append(make('Yes', CHECK, onYes), make('No', CROSS, onNo))
  box.appendChild(row)
}

export function removeBadge(): void {
  window.clearTimeout(messageTimer)
  document.getElementById(BADGE_ID)?.remove()
  badge = dot = stateLine = messageLine = null
}
