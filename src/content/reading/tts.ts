// Web Speech API TTS wrapper.
// Splits text into sentences to avoid the ~200-char browser limit.
// Reads selected text if available, otherwise reads from main/article.

const synth = window.speechSynthesis

/** Split text into sentences at ., !, ? boundaries */
function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0)
}

/** Resolve the text to speak: selection first, then main content */
function resolveText(overrideText?: string): string {
  if (overrideText) return overrideText

  const selection = window.getSelection()?.toString().trim()
  if (selection && selection.length > 0) return selection

  const main = document.querySelector('main, article, [role="main"]') as HTMLElement | null
  return main?.innerText ?? document.body.innerText ?? ''
}

let _utterances: SpeechSynthesisUtterance[] = []

export function speak(text?: string, rate = 1): void {
  stop()
  const resolved = resolveText(text)
  const sentences = splitSentences(resolved)

  _utterances = sentences.map(sentence => {
    const utt = new SpeechSynthesisUtterance(sentence)
    utt.rate = rate
    return utt
  })

  _utterances.forEach(utt => synth.speak(utt))
}

export function pause(): void {
  synth.pause()
}

export function resume(): void {
  synth.resume()
}

export function stop(): void {
  synth.cancel()
  _utterances = []
}
