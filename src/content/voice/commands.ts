// Voice commands: turn a spoken phrase into an action on the page.
//
// Supported phrases (case doesn't matter):
//   scroll down / scroll up / page down / page up
//   go to top / go to bottom
//   go back / go forward / refresh
//   click                                        → clicks what the pointer is on
//   click <text> / press <text> / open <text>   → clicks the matching link or button
//   go to <site>                                 → e.g. "go to cuny.edu", "go to brightspace"
//   read page / stop reading                     → uses the read-aloud feature
//   help / show commands                         → shows the command list on the mic badge
//
// Returns a short message to show the user, or null if the phrase wasn't a command.

import { speak, stop as stopSpeaking } from '../reading/tts'
import { clickAtPointer } from '../motor/pointerAssist'
import { scrollBy, scrollToEnd } from '../scroll'

/** Shortcuts for "go to <name>". Check these links work for your campus. */
const SITE_SHORTCUTS: Record<string, string> = {
  cuny: 'https://www.cuny.edu',
  cunyfirst: 'https://home.cunyfirst.cuny.edu',
  'cuny first': 'https://home.cunyfirst.cuny.edu',
  brightspace: 'https://brightspace.cuny.edu',
  blackboard: 'https://bbhosted.cuny.edu',
  google: 'https://www.google.com',
  youtube: 'https://www.youtube.com',
}

export const HELP_TEXT =
  'Try: "scroll down", "scroll up", "go back", "click [link name]", ' +
  '"go to cuny.edu", "read page", "stop reading". ' +
  'Or ask a question: "Hey Bob, when is this due?"'

/** When Ask AccessiBob is on, phrases the commands can't handle go to the AI instead. */
let aiOn = false
export function setAiAvailable(on: boolean): void {
  aiOn = on
}

/** Lowercase, drop punctuation, collapse spaces. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ─── Clicking things by name ────────────────────────────────────────────────

export const CLICKABLE_SELECTOR = [
  'a[href]',
  'button',
  'input[type="submit"]',
  'input[type="button"]',
  'input[type="reset"]',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="checkbox"]',
  '[role="option"]',
].join(',')

export function isVisible(el: HTMLElement): boolean {
  if (el.closest('[id^="accessibob-"]')) return false // skip our own UI
  const rect = el.getBoundingClientRect()
  if (rect.width === 0 || rect.height === 0) return false
  const style = getComputedStyle(el)
  return style.visibility !== 'hidden' && style.display !== 'none'
}

/** The name a person would use for this element. */
function labelOf(el: HTMLElement): string {
  // For <input type="submit|button|reset"> the value is the button's caption,
  // not something the student typed, so reading it is safe.
  const inputCaption = el instanceof HTMLInputElement ? el.value : ''
  const imgAlt = (el.querySelector('img[alt]') as HTMLImageElement | null)?.alt ?? ''
  return normalize(
    el.getAttribute('aria-label') ||
      el.innerText ||
      inputCaption ||
      el.getAttribute('title') ||
      imgAlt ||
      ''
  )
}

function findBestMatch(target: string): HTMLElement | null {
  const elements = Array.from(document.querySelectorAll<HTMLElement>(CLICKABLE_SELECTOR))
  let best: HTMLElement | null = null
  let bestScore = 0

  for (const el of elements) {
    if (!isVisible(el)) continue
    const label = labelOf(el)
    if (!label) continue

    let score = 0
    if (label === target) score = 100
    else if (label.startsWith(target)) score = 80
    else if (label.includes(target)) score = 60
    else if (target.includes(label) && label.length > 2) score = 40
    else {
      // Count matching words, e.g. "click course home" vs "Course Home Page"
      const words = target.split(' ').filter(w => w.length > 2)
      const hits = words.filter(w => label.includes(w)).length
      if (words.length > 0 && hits === words.length) score = 30
    }

    // Prefer shorter labels when scores tie (closer match).
    if (score > bestScore || (score === bestScore && score > 0 && best && label.length < labelOf(best).length)) {
      best = el
      bestScore = score
    }
  }
  return best
}

function flash(el: HTMLElement): void {
  const prev = el.style.outline
  el.style.outline = '3px solid #FFC72C'
  window.setTimeout(() => { el.style.outline = prev }, 800)
}

function clickByName(name: string): string | null {
  const target = normalize(name)
  if (!target) return 'Say "click" and then the name of a link or button.'
  const el = findBestMatch(target)
  if (!el) return aiOn ? null : `Couldn't find "${name}" on this page.` // the AI may work out what they meant
  el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  flash(el)
  el.focus({ preventScroll: true })
  window.setTimeout(() => el.click(), 250)
  return `Clicking "${labelOf(el).slice(0, 40)}"`
}

// ─── Going to a site ────────────────────────────────────────────────────────

function goTo(spoken: string): string {
  let site = normalize(spoken).replace(/\s+dot\s+/g, '.').replace(/^(the|my)\s+/, '')
  if (!site) return 'Say "go to" and then a website.'

  const shortcut = SITE_SHORTCUTS[site]
  let url: string
  if (shortcut) {
    url = shortcut
  } else if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(site.replace(/\s+/g, ''))) {
    url = 'https://' + site.replace(/\s+/g, '')
  } else {
    url = 'https://www.google.com/search?q=' + encodeURIComponent(site)
  }
  window.location.href = url
  return `Going to ${url.replace(/^https:\/\//, '')}`
}

// ─── Command table ──────────────────────────────────────────────────────────

/** "can you please scroll down for me" → "scroll down" */
function stripFillers(p: string): string {
  let prev
  do {
    prev = p
    p = p.replace(/\.+$/, '')
    p = p.replace(/^(hey bob|ok bob|okay bob|bob|hey|okay|ok|um+|uh+|so|and|now|please|can you|could you|would you|will you|i want to|i wanna|i d like to|id like to|let s|lets|go ahead and|just)\s+/, '')
    p = p.replace(/\s+(please|for me|now|real quick|thanks|thank you)$/, '')
  } while (p !== prev)
  return p
}

export function runCommand(phrase: string): string | null {
  const p = stripFillers(normalize(phrase))

  // Scrolling: "scroll down", "scroll down a little", "go down", "keep scrolling", "next", "page down"…
  const amount = /\b(a (little|bit)|a little bit|slightly|some)\b/.test(p) ? 0.35 : /\b(a lot|lots|way)\b/.test(p) ? 1.6 : 0.8
  const SIZE = '( (a little|a bit|a little bit|slightly|some|a lot|lots|more|again|further|the page|this page|it))*'
  const DOWN = new RegExp(`^((scroll|page|go|move|swipe) ?down|down|next( page)?|more|show (me )?more|keep (scrolling|going)|scroll|continue scrolling|lower)${SIZE}$`)
  const UP = new RegExp(`^((scroll|page|go|move|swipe) ?up|up|back up|previous page|higher)${SIZE}$`)
  // also anywhere in a longer request: "can you help me scroll down the page"
  if (DOWN.test(p) || /\bscroll(ing)? (it |the page |this page |this )?down\b/.test(p)) return scrollBy(amount)
  if (UP.test(p) || /\bscroll(ing)? (it |the page |this page |this )?up\b/.test(p)) return scrollBy(-amount)
  if (/^(go to |scroll to |back to |jump to |take me to )?(the )?(very )?(top|beginning|start)( of (the |this )?page)?$/.test(p)) {
    return scrollToEnd(true)
  }
  if (/^(go to |scroll to |jump to |take me to )?(the )?(very )?(bottom|end)( of (the |this )?page)?$/.test(p)) {
    return scrollToEnd(false)
  }
  if (/^(go )?back$/.test(p)) {
    history.back()
    return 'Going back'
  }
  if (/^(go )?forward$/.test(p)) {
    history.forward()
    return 'Going forward'
  }
  if (/^(refresh|reload)( (the )?page)?$/.test(p)) {
    location.reload()
    return 'Refreshing'
  }
  if (/^(read|read (the |this )?page|read aloud|start reading)$/.test(p)) {
    speak()
    return 'Reading page aloud'
  }
  if (/^(stop|stop reading|be quiet|quiet|pause reading)$/.test(p)) {
    stopSpeaking()
    return 'Stopped reading'
  }
  if (/^(help|show commands|what can i say)$/.test(p)) {
    return HELP_TEXT
  }
  // "What is this?" about the thing the head cursor or mouse is on → the AI answers
  if (aiOn && /^(what is (this|that)|what's (this|that)|what s (this|that)|what does (this|that) (mean|say|do))$/.test(p)) {
    return null
  }

  // "click" on its own: click whatever the pointer is on (point + speak)
  if (/^(click|click (this|that|here|it)|press (this|that|it)|tap|select (this|that))$/.test(p)) {
    return clickAtPointer()
  }

  // Phrases with a target
  let m =p.match(/^(?:click|press|tap|select|open)(?: on)? (.+)$/)
  if (m) return clickByName(m[1])

  m = p.match(/^(?:go to|open site|visit|navigate to) (.+)$/)
  if (m) return goTo(m[1])

  return null
}
