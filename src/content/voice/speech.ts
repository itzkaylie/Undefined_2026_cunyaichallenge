// Talk-back: AccessiBob says its replies out loud, using the voices already
// installed on the computer (free, no internet needed for speaking).
//
// The microphone keeps running while AccessiBob talks (stopping and
// restarting it makes Chrome block it). Instead, anything heard while a reply
// plays, and for a moment after, is treated as AccessiBob hearing itself.

const synth: SpeechSynthesis | undefined = window.speechSynthesis
let enabled = true
let speakingText = ''
let ignoreUntil = 0
let lastSaid = ''

/** Natural-sounding voices, if the computer has them (Mac, Chrome, Windows/Edge). */
const NICE = /Samantha|Google US English|Aria|Jenny|Natural/i

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = synth?.getVoices() ?? []
  const base = (lang || 'en').toLowerCase().split('-')[0]
  const inLang = voices.filter((v) => v.lang.toLowerCase().startsWith(base))
  return inLang.find((v) => NICE.test(v.name)) ?? inLang[0]
}

export function setTalkBack(on: boolean): void {
  enabled = on
  if (!on) stopTalking()
}

/** Say something out loud. `lang` is a language code such as "en" or "es". */
export function say(text: string, lang = 'en'): void {
  lastSaid = text
  if (!enabled || !synth || !text) return
  synth.cancel()
  const u = new SpeechSynthesisUtterance(text)
  const v = pickVoice(lang)
  try { if (v) u.voice = v } catch { /* some voices throw; use the default */ }
  if (!lang.toLowerCase().startsWith('en')) u.lang = lang
  speakingText = text.toLowerCase()
  u.onend = u.onerror = () => {
    if (speakingText === text.toLowerCase()) speakingText = ''
    ignoreUntil = Date.now() + 400
  }
  synth.speak(u)
}

export function stopTalking(): void {
  if (speakingText) synth?.cancel()
  speakingText = ''
}

export function lastReply(): string {
  return lastSaid
}

/** True if the mic is probably hearing AccessiBob's own voice right now. */
export function probablyEcho(): boolean {
  return !!speakingText || Date.now() < ignoreUntil
}
