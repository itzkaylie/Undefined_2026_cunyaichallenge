// Voice feature controller: connects the microphone, commands, dictation,
// spoken replies (talk-back) and Ask AccessiBob (Gemini).
//
// How a spoken phrase is handled:
//   1. Dictation is on AND a text box has focus  → type the words
//      (say "stop dictation" to leave the text box and go back to commands)
//   2. AccessiBob is talking right now            → ignore it (the mic hearing
//      AccessiBob's own voice), except "stop"
//      (but "yes" / "no" answering an offer always gets through)
//   3. AccessiBob just offered something          → "yes" does it, "no" doesn't
//   4. "Hey Bob, …" / "Hello, …"                  → a command if it is one, else Ask AccessiBob
//   5. A command                                  → run it
//   6. Short phrases and questions                → Ask AccessiBob
//      Long phrases that aren't questions are probably people talking nearby → ignored quietly

import type { VoicePreferences } from '../../shared/preferences'
import { startListening, stopListening } from './recognition'
import { runCommand, setAiAvailable, HELP_TEXT } from './commands'
import { dictate, focusedEditable } from './dictation'
import { showState, showMessage, setMode, removeBadge, showOfferButtons } from './micIndicator'
import { say, setTalkBack, stopTalking, probablyEcho, lastReply } from './speech'
import {
  ask, afterWakeWord, greeting, yesOrNo, soundsLikeAsking, remember, hasOffer, clearOffer,
  confirmOffer, cancelOffer, onOffer, type Reply,
} from './assistant'

let current: VoicePreferences = { commandsEnabled: false, dictationEnabled: false }

const aiOn = () => current.commandsEnabled && current.askAi !== false

/** Lowercase, no punctuation (keeps apostrophes so "don't" stays one word). */
const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim()

/** Results that start reading aloud: don't talk over them. */
const SILENT = new Set(['Reading page aloud'])

function respond(r: Reply | string): void {
  const reply = typeof r === 'string' ? { text: r } : r
  // Longer answers stay on screen longer (about 15 characters a second, 4–20 s)
  showMessage(reply.text, Math.min(20000, Math.max(4000, reply.text.length * 70)))
  remember('AccessiBob', reply.text)
  if (!SILENT.has(reply.text)) say(reply.text, reply.lang)
}

function handlePhrase(phrase: string): void {
  const lower = phrase.toLowerCase().trim()

  if (current.dictationEnabled && focusedEditable()) {
    if (/^(stop|end|exit) (dictation|typing)$/.test(lower)) {
      ;(document.activeElement as HTMLElement | null)?.blur()
      showMessage('Dictation stopped — commands are back on')
      return
    }
    showMessage(dictate(phrase))
    return
  }

  if (!current.commandsEnabled) {
    if (current.dictationEnabled) showMessage('Click a text box, then speak to type')
    return
  }

  const p = clean(phrase)
  const isStop = /^(stop|stop reading|stop talking|be quiet|quiet|cancel)$/.test(p)
  // While AccessiBob waits for an answer, "yes" / "no" always get through,
  // even if it still thinks it's talking (its own question never says "yes")
  const answer = aiOn() && hasOffer() ? yesOrNo(p) : null
  if (answer) {
    stopTalking()
    remember('Student', phrase)
    return answer === 'yes' ? confirmOffer(respond) : cancelOffer(respond)
  }
  if (probablyEcho() && !isStop) {
    // Probably AccessiBob hearing its own voice; say so instead of failing silently
    console.info('[AccessiBob] ignored while talking:', phrase)
    showMessage(`(ignored “${phrase}” — I was talking)`, 3000)
    return
  }
  if (isStop) stopTalking()
  remember('Student', phrase)

  if (/^(repeat|repeat that|say that again|what did you say)$/.test(p)) {
    return respond(lastReply() || 'I haven’t said anything yet.')
  }

  // "Hey Bob, …" / "Hello, …"
  const rest = afterWakeWord(p)
  if (rest !== null) {
    if (!rest) return respond(greeting(p))
    const result = runCommand(rest)
    if (result) { clearOffer(); return respond(result) }
    if (aiOn()) { void ask(rest, respond, (t) => showMessage(t, 9000)); return }
    return respond(`Heard "${rest}" — not a command. Say "help".`)
  }

  const result = runCommand(phrase)
  if (result) { clearOffer(); return respond(result) }

  if (aiOn()) {
    // Short phrases and natural questions go to the AI. Long phrases that
    // aren't questions are probably people talking nearby: ignored quietly.
    const words = p.split(' ').length
    if (words <= 5 || (words <= 14 && soundsLikeAsking(p))) {
      void ask(phrase, respond, (t) => showMessage(t, 9000))
    } else {
      console.info('[AccessiBob] ignored (sounded like conversation):', phrase)
    }
    return
  }
  showMessage(`Heard "${phrase}" — not a command. Say "help".`)
}

/**
 * The head-control click gesture answers "yes" while AccessiBob is waiting
 * for an answer. Returns true if it did.
 */
export function answerOfferByGesture(): boolean {
  if (!aiOn() || !hasOffer()) return false
  remember('Student', '(yes, by gesture)')
  confirmOffer(respond)
  return true
}

onOffer((open) => showOfferButtons(open, () => confirmOffer(respond), () => cancelOffer(respond)))

export function updateVoice(prefs: VoicePreferences): void {
  const wasOn = current.commandsEnabled || current.dictationEnabled
  const isOn = prefs.commandsEnabled || prefs.dictationEnabled
  current = { ...prefs }
  setTalkBack(prefs.commandsEnabled && prefs.talkBack !== false)
  setAiAvailable(aiOn())
  if (!aiOn()) clearOffer()

  if (!isOn) {
    if (wasOn) {
      stopListening()
      removeBadge()
    }
    return
  }

  setMode(
    prefs.commandsEnabled && prefs.dictationEnabled
      ? 'commands + dictation'
      : prefs.commandsEnabled
        ? 'commands'
        : 'dictation'
  )

  if (!wasOn) {
    startListening({ onPhrase: handlePhrase, onState: showState })
    if (prefs.commandsEnabled) showMessage(HELP_TEXT, 6000)
  } else {
    showState('listening') // refresh the mode label
  }
}
