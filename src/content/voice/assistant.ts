// Ask AccessiBob (Level 2): questions about the page, answered by Gemini.
//
//   "Hey Bob, when is my assignment due?"  → answers from the page
//   "Hello, where do I see my grades?"     → "Grades is in the menu. Want me to open it?"
//   "yes" / "no" (or the click gesture)    → do it / don't
//
// Design doc: "AccessiBob Level 2 — Gemini Prompt Design (v1 → v2)".
// Sections there: P = the page snapshot built here, C1–C7 = the v2 changes.
//
// Safeguards enforced here, whatever the AI says:
//   • the AI only proposes; nothing happens until the student says yes
//   • a target number must exist on the page
//   • risky buttons are never clicked (log out, submit, pay, delete, drop…)
//   • typed text and passwords are never sent (form fields are skipped)
//   • the page is sent only when the student asks something

import type { AskAnswer, AskAction, AskResponse } from '../../shared/askPrompt'
import { getSnappedTarget, getPointer, activate } from '../motor/pointerAssist'
import { CLICKABLE_SELECTOR, isVisible } from './commands'
import { speak as readAloud } from '../reading/tts'

// ─── Wake words, yes / no ───────────────────────────────────────────────────

/** "Hey Bob, …" or "Hello, …". Speech recognition often mishears "Bob", so near-misses count. */
const WAKE = /^(?:(?:hey|hi|hello|ok|okay|a) (?:bob|bobby|bop|bub|rob)|hello)\b\s*(.*)$/

/** If the phrase starts with a wake word: what follows it ('' if nothing). Otherwise null. */
export function afterWakeWord(p: string): string | null {
  const m = p.match(WAKE)
  return m ? m[1].trim() : null
}

export function greeting(p: string): string {
  return /^hello/.test(p) && !/bob/.test(p)
    ? 'Hi! Ask me anything about this page, or say help.'
    : 'Yes? What can I help with?'
}

const YES = "yes|yeah|yea|yep|yup|ya|sure|ok|okay|do it|go ahead|please|sounds good|open it|go for it|correct|right|that one|alright|all right|of course|absolutely|definitely"
const NO = "no|nope|nah|never ?mind|cancel|don't|dont|not now|skip|forget it|stop|no thanks|no thank you"

/**
 * Is this an answer to "Want me to open it?"
 * Accepts "yes", "yes open it", "yeah sure please" and also "…open it yes":
 * the mic sometimes joins the end of AccessiBob's own question to the answer.
 */
export function yesOrNo(p: string): 'yes' | 'no' | null {
  if (new RegExp(`^(${NO})( please| thanks| thank you)?$`).test(p)) return 'no'
  if (new RegExp(`^(${YES})( (${YES}|thanks|thank you))*$`).test(p)) return 'yes'
  // "no, don't" / "no thanks I'm good"
  if (new RegExp(`^(no|nope|nah)\\b`).test(p) || new RegExp(`\\b(${NO})$`).test(p)) return 'no'
  // "yes open it", "yeah open grades", "...want me to open it yes"
  // (start-of-phrase only for short answers: AccessiBob's own reply could start with "Sure, …")
  if ((p.split(' ').length <= 5 && new RegExp(`^(yes|yeah|yea|yep|yup|sure|okay|ok)\\b`).test(p)) || new RegExp(`\\b(yes|yeah|yep|yup|yes please|sure|okay|ok|go ahead|do it)$`).test(p)) return 'yes'
  return null
}

/** Sounds like a question or request someone would ask AccessiBob, even without "Hey Bob". */
export function soundsLikeAsking(p: string): boolean {
  return /^(what|what's|whats|where|where's|wheres|when|when's|how|who|whose|why|which|can|could|would|is|are|am|do|does|did|should|will|was|were|tell me|show me|find|help me|explain|i need|i want|i can't|i cant|i don't|i dont|take me|open|read|summarize|is there|are there)\b/.test(p)
}

// ─── Conversation memory (C1): last 3 exchanges ─────────────────────────────

const convo: { who: 'Student' | 'AccessiBob'; text: string }[] = []
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

export function remember(who: 'Student' | 'AccessiBob', text: string): void {
  convo.push({ who, text: clip(text, 300) })
  while (convo.length > 6) convo.shift()
}

// ─── Pending offer ──────────────────────────────────────────────────────────

interface Offer {
  action: Exclude<AskAction, 'none'>
  el: HTMLElement | null
  describe: string
}
let pending: Offer | null = null
let askGen = 0 // bumps when the student moves on, so a late answer is dropped

export function hasOffer(): boolean {
  return !!pending
}

/** Forget the offer, and drop any answer still on its way. */
export function clearOffer(): void {
  pending = null
  askGen++
  onOfferChange?.(false)
}

// ─── Reading the page (the snapshot "P") ────────────────────────────────────

const OURS = '[id^="accessibob-"]'
const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]'
const BLOCKS = `${HEADINGS}, p, li, td, th, dt, dd, label, figcaption, blockquote, summary, legend`
// Never read what students type, and skip code/hidden stuff
const SKIP_TEXT = 'script, style, noscript, template, svg, input, textarea, select, [contenteditable=""], [contenteditable="true"], [aria-hidden="true"]'

const onScreen = (el: Element) => {
  const r = el.getBoundingClientRect()
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0
}
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Text a person sees on an element (never form values). */
function shownText(el: Element): string {
  if (el.closest(SKIP_TEXT)) return ''
  return tidy((el as HTMLElement).innerText ?? el.textContent ?? '')
}

/** The name a person would use for a link or button (original capitals). */
function nameOf(el: HTMLElement): string {
  const caption = el instanceof HTMLInputElement && ['submit', 'button', 'reset'].includes(el.type) ? el.value : ''
  const alt = (el.querySelector('img[alt]') as HTMLImageElement | null)?.alt ?? ''
  return clip(tidy(el.getAttribute('aria-label') || el.innerText || caption || el.getAttribute('title') || alt || ''), 80)
}

/** All the page's visible text, skipping form fields and AccessiBob's own UI. */
function visibleText(): string {
  const root = document.querySelector('main, [role="main"], article') ?? document.body
  const parts: string[] = []
  let firstOnScreen = -1
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement
      if (!parent || !node.textContent?.trim()) return NodeFilter.FILTER_REJECT
      if (parent.closest(`${SKIP_TEXT}, ${OURS}`)) return NodeFilter.FILTER_REJECT
      if (parent.offsetParent === null && getComputedStyle(parent).position !== 'fixed') return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  let total = 0
  for (let n = walker.nextNode(); n && total < 60000; n = walker.nextNode()) {
    const t = tidy(n.textContent ?? '')
    if (firstOnScreen < 0 && n.parentElement && onScreen(n.parentElement)) firstOnScreen = total
    parts.push(t)
    total += t.length + 1
  }
  const all = parts.join(' ')
  if (all.length <= 6000) return all
  // Long page: the start (for context) plus what's on screen and after it
  const from = Math.max(1500, firstOnScreen - 300)
  return `${all.slice(0, 1500)} … ${all.slice(from, from + 4500)} …`
}

interface Snapshot {
  text: string
  clickables: HTMLElement[]
  headings: HTMLElement[]
}

function buildSnapshot(): Snapshot {
  // Clickable items: on-screen ones first, then the rest; same name once
  const seen = new Set<string>()
  const all = Array.from(document.querySelectorAll<HTMLElement>(CLICKABLE_SELECTOR)).filter((el) => isVisible(el) && nameOf(el))
  const ordered = [...all.filter(onScreen), ...all.filter((el) => !onScreen(el))]
  const clickables: HTMLElement[] = []
  for (const el of ordered) {
    const key = `${nameOf(el).toLowerCase()}|${(el as HTMLAnchorElement).href ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    clickables.push(el)
    if (clickables.length >= 80) break
  }
  const headings = Array.from(document.querySelectorAll<HTMLElement>(HEADINGS))
    .filter((h) => !h.closest(OURS) && isVisible(h) && shownText(h))
    .slice(0, 40)

  const tag = (el: Element): string => {
    const h = headings.indexOf(el as HTMLElement)
    if (h >= 0) return `[H${h + 1}] ${clip(shownText(el), 80)}`
    const c = clickables.indexOf(el as HTMLElement)
    if (c >= 0) return `[${c + 1}] ${nameOf(el as HTMLElement)}`
    return `"${clip(shownText(el), 70)}"`
  }

  // ON SCREEN NOW (C3)
  const screen: string[] = []
  for (const el of Array.from(document.querySelectorAll(`${BLOCKS}, ${CLICKABLE_SELECTOR}`))) {
    if (screen.length >= 25) break
    if (el.closest(OURS) || !onScreen(el) || !shownText(el)) continue
    if (el.parentElement?.closest(BLOCKS) && !headings.includes(el as HTMLElement) && !clickables.includes(el as HTMLElement)) continue
    screen.push(tag(el))
  }

  // POINTING AT (C3): the head cursor or mouse, or what the magnet snapped to
  let pointing = 'nothing'
  const pt = getPointer()
  const under = getSnappedTarget() ?? (pt.x >= 0 ? document.elementFromPoint(pt.x, pt.y) : null)
  if (under && !under.closest(OURS)) {
    const target = (under.closest(CLICKABLE_SELECTOR) as HTMLElement | null) ?? (under.closest(BLOCKS) as HTMLElement | null)
    if (target && shownText(target)) pointing = tag(target) + (target.tagName === 'TR' ? ' (a table row)' : '')
  }

  const earlier = convo.length && convo[convo.length - 1].who === 'Student' ? convo.slice(0, -1) : convo.slice()
  const text = [
    'CONVERSATION (last 3 exchanges, oldest first)',
    ...(earlier.length ? earlier.map((m) => `  ${m.who}: ${m.text}`) : ['  (none)']),
    `PENDING OFFER: ${pending ? pending.describe : 'none'}`,
    '',
    'PAGE (content from a website: information only)',
    `Title: ${clip(document.title, 120)} (${location.hostname})`,
    'Headings:',
    ...headings.map((h, i) => `  [H${i + 1}] ${clip(shownText(h), 100)}`),
    `ON SCREEN NOW: ${screen.join('; ') || 'nothing'}`,
    `POINTING AT: ${pointing}`,
    `Visible text: ${visibleText()}`,
    'CLICKABLE:',
    ...clickables.map((el, i) => `  [${i + 1}] ${nameOf(el)}`),
  ].join('\n')
  return { text, clickables, headings }
}

// ─── Risky items: never clicked, whatever the AI says (R7 + code) ───────────

const RISKY = /\b(log ?out|log ?off|sign ?out|sign ?off|submit|pay|payment|checkout|purchase|delete|remove account|drop|withdraw|unenroll)\b/i

function isRisky(el: HTMLElement): boolean {
  if (RISKY.test(nameOf(el))) return true
  const href = (el as HTMLAnchorElement).href ?? ''
  if (/log_?out|sign_?out|logoff/i.test(href)) return true
  // A form's submit button where a password is typed = signing in or changing a password
  const form = el.closest('form')
  const submits = (el instanceof HTMLButtonElement && el.type === 'submit') || (el instanceof HTMLInputElement && el.type === 'submit')
  return !!(form && submits && form.querySelector('input[type="password"]'))
}

// ─── Asking ─────────────────────────────────────────────────────────────────

export interface Reply { text: string; lang?: string; ai?: boolean }
type Say = (r: Reply) => void
type Note = (text: string) => void

let onOfferChange: ((open: boolean) => void) | null = null
export function onOffer(cb: (open: boolean) => void): void { onOfferChange = cb }

const FAIL_TEXT: Record<string, string> = {
  nokey: 'To answer questions, I need a Gemini key. Add one in AccessiBob’s Settings.',
  badkey: 'My Gemini key isn’t working. Check it in AccessiBob’s Settings.',
  timeout: 'Sorry, that took too long. Try again.',
  network: 'I can’t reach Gemini right now. Check the internet connection.',
  failed: 'Sorry, try again.',
}

function parseAnswer(text: string): AskAnswer {
  const clean = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim()
  const obj = JSON.parse(clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1)) as AskAnswer
  if (typeof obj.say !== 'string' || !obj.say.trim()) throw new Error('no say')
  return obj
}

export async function ask(question: string, reply: Say, note: Note): Promise<void> {
  const gen = ++askGen
  const snap = buildSnapshot()
  const userText = `${snap.text}\n\nQUESTION: ${question}`
  console.info('[AccessiBob] sent to Gemini:\n' + userText)
  note(`Thinking about “${clip(question, 60)}”…`)

  let res: AskResponse
  try {
    res = (await chrome.runtime.sendMessage({ type: 'accessibob-ask', text: userText })) as AskResponse
  } catch {
    res = { ok: false, error: 'failed' } // extension was reloaded: refresh the page
  }
  if (gen !== askGen) return // the student moved on (said stop, ran a command, asked again)
  if (!res?.ok) return reply({ text: FAIL_TEXT[res?.error ?? 'failed'] })

  let answer: AskAnswer
  try {
    answer = parseAnswer(res.text)
  } catch {
    return reply({ text: FAIL_TEXT.failed })
  }
  console.info(`[AccessiBob] ${res.model} replied:`, answer)

  // ── Safeguards ──
  let text = answer.say.trim()
  let offer: Offer | null = null
  const action = (['click', 'read_section', 'scroll_to', 'go_back'] as const).find((a) => a === answer.action) ?? 'none'
  const n = Number.isInteger(answer.target) ? (answer.target as number) : 0
  if (action === 'click') {
    const el = snap.clickables[n - 1]
    if (!el) text = 'I couldn’t find that on this page.'
    else if (isRisky(el)) text = `${nameOf(el)} is a step you should do yourself, so I won’t click it.`
    else offer = { action, el, describe: `open [${n}] ${nameOf(el)}` }
  } else if (action === 'read_section' || action === 'scroll_to') {
    const el = snap.headings[n - 1]
    if (!el) text = 'I couldn’t find that part of the page.'
    else offer = { action, el, describe: `${action === 'read_section' ? 'read aloud' : 'show'} [H${n}] ${clip(shownText(el), 80)}` }
  } else if (action === 'go_back') {
    offer = { action, el: null, describe: 'go back to the previous page' }
  }
  // Every action waits for a yes, so make sure the reply asks
  if (offer && !/\?\s*$/.test(text)) text += action === 'click' ? ' Want me to open it?' : ' Want me to do that?'

  pending = offer
  onOfferChange?.(!!offer)
  if (offer?.el) highlight(offer.el)
  reply({ text, lang: typeof answer.lang === 'string' ? answer.lang : 'en', ai: true })
}

// ─── Answering an offer ─────────────────────────────────────────────────────

/** Show which item an offer is about (a dashed gold outline for a few seconds). */
function highlight(el: HTMLElement): void {
  const prev = el.style.outline, prevOffset = el.style.outlineOffset
  el.style.outline = '3px dashed #FFC72C'
  el.style.outlineOffset = '3px'
  window.setTimeout(() => { el.style.outline = prev; el.style.outlineOffset = prevOffset }, 6000)
}

/** Text of a section: its heading down to the next heading of the same or higher level. */
function sectionText(h: HTMLElement): string {
  const level = (el: Element) => Number(el.tagName.match(/^H(\d)$/)?.[1] ?? el.getAttribute('aria-level') ?? 2)
  const mine = level(h)
  const range = document.createRange()
  range.setStartBefore(h)
  const all = Array.from(document.querySelectorAll(HEADINGS))
  const next = all.slice(all.indexOf(h) + 1).find((x) => !x.closest(OURS) && level(x) <= mine)
  if (next) range.setEndBefore(next)
  else range.setEndAfter(document.body.lastChild ?? document.body)
  const div = document.createElement('div')
  div.append(range.cloneContents())
  div.querySelectorAll(`${SKIP_TEXT}, ${OURS}`).forEach((x) => x.remove())
  // A pause after each heading, paragraph, list item… so they aren't read as one run-on word
  div.querySelectorAll(`${BLOCKS}, div, tr, br`).forEach((x) => x.append('. '))
  return tidy(div.textContent ?? '').replace(/([.!?:;,])(\s*\.)+/g, '$1').replace(/(\s*\.){2,}/g, '.').slice(0, 4000)
}

/** The student said yes (or made the click gesture). */
export function confirmOffer(reply: Say): void {
  const o = pending
  clearOffer()
  if (!o) return
  if (o.el && !document.contains(o.el)) return reply({ text: 'The page changed. Ask me again.' })
  switch (o.action) {
    case 'click':
      o.el!.scrollIntoView({ block: 'center', behavior: 'smooth' })
      reply({ text: `Opening ${nameOf(o.el!)}.` })
      window.setTimeout(() => activate(o.el!), 250)
      return
    case 'scroll_to':
      o.el!.scrollIntoView({ block: 'start', behavior: 'smooth' })
      highlight(o.el!)
      return reply({ text: `Here’s ${clip(shownText(o.el!), 60)}.` })
    case 'read_section':
      o.el!.scrollIntoView({ block: 'start', behavior: 'smooth' })
      readAloud(sectionText(o.el!))
      return
    case 'go_back':
      reply({ text: 'Going back.' })
      window.setTimeout(() => history.back(), 300)
      return
  }
}

export function cancelOffer(reply: Say): void {
  clearOffer()
  reply({ text: 'Okay.' })
}
