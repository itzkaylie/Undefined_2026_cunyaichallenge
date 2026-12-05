// Talk-back: AccessiBob says its replies out loud.
//
// The speaking is done by the extension's background (chrome.tts), not by the
// web page: Chrome only lets a page speak after the person has clicked on it,
// and hands-free users don't click. The background uses the computer's own
// voices (free, no internet needed for speaking).
//
// The microphone keeps running while AccessiBob talks (stopping and
// restarting it makes Chrome block it). Instead, anything heard while a reply
// plays, and for a moment after, is treated as AccessiBob hearing itself.

let enabled = true
let speakingText = ''
let speakingId = 0
let ignoreUntil = 0
let lastSaid = ''
let failsafe: number | undefined
let nextId = 1

function finished(id: number): void {
  if (!id || id !== speakingId) return // not the line that's playing (or nothing is)
  window.clearTimeout(failsafe)
  speakingId = 0
  speakingText = ''
  ignoreUntil = Date.now() + 400
}

// The background says when a line is done
try {
  chrome.runtime.onMessage.addListener((m: { type?: string; id?: number }) => {
    if (m?.type === 'accessibob-said' && typeof m.id === 'number') finished(m.id)
  })
} catch {
  // not in an extension page (tests)
}

export function setTalkBack(on: boolean): void {
  enabled = on
  if (!on) stopTalking()
}

/** Say something out loud. `lang` is a language code such as "en" or "es". */
export function say(text: string, lang = 'en'): void {
  lastSaid = text
  if (!enabled || !text) return
  const id = nextId++
  speakingId = id
  speakingText = text.toLowerCase()
  // If the "done" message never comes, stop treating the mic as an echo after the
  // time the line should take (~14 characters a second)
  window.clearTimeout(failsafe)
  failsafe = window.setTimeout(() => finished(id), 800 + text.length * 70)
  chrome.runtime.sendMessage({ type: 'accessibob-say', text, lang, id }).catch(() => finished(id))
}

export function stopTalking(): void {
  if (speakingText) chrome.runtime.sendMessage({ type: 'accessibob-say-control', cmd: 'stop' }).catch(() => {})
  finished(speakingId)
}

export function lastReply(): string {
  return lastSaid
}

/** True if the mic is probably hearing AccessiBob's own voice right now. */
export function probablyEcho(): boolean {
  return !!speakingText || Date.now() < ignoreUntil
}
