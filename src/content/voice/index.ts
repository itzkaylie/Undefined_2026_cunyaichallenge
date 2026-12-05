// Voice feature controller: connects the microphone, commands and dictation.
//
// How a spoken phrase is handled:
//   1. Dictation is on AND a text box has focus  → type the words
//      (say "stop dictation" to leave the text box and go back to commands)
//   2. Commands are on                            → run the matching command
//   3. Otherwise                                  → show what was heard

import type { VoicePreferences } from '../../shared/preferences'
import { startListening, stopListening } from './recognition'
import { runCommand, HELP_TEXT } from './commands'
import { dictate, focusedEditable } from './dictation'
import { showState, showMessage, setMode, removeBadge } from './micIndicator'

let current: VoicePreferences = { commandsEnabled: false, dictationEnabled: false }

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

  if (current.commandsEnabled) {
    const result = runCommand(phrase)
    showMessage(result ?? `Heard "${phrase}" — not a command. Say "help".`)
    return
  }

  if (current.dictationEnabled) {
    showMessage('Click a text box, then speak to type')
  }
}

export function updateVoice(prefs: VoicePreferences): void {
  const wasOn = current.commandsEnabled || current.dictationEnabled
  const isOn = prefs.commandsEnabled || prefs.dictationEnabled
  current = { ...prefs }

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
