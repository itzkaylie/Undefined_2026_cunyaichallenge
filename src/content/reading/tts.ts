// Read-aloud.
// Reads selected text if available, otherwise the page's main content.
//
// The speaking is done by the extension's background (chrome.tts): Chrome only
// lets a web page speak after the person has clicked on it, and hands-free
// users don't click. Text is sent one sentence at a time, queued in order.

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

function control(cmd: 'stop' | 'pause' | 'resume'): void {
  chrome.runtime.sendMessage({ type: 'accessibob-say-control', cmd }).catch(() => {})
}

export function speak(text?: string, rate = 1): void {
  const sentences = splitSentences(resolveText(text))
  sentences.forEach((sentence, i) => {
    // The first sentence interrupts whatever was playing; the rest wait their turn
    chrome.runtime.sendMessage({ type: 'accessibob-say', text: sentence, rate, queue: i > 0 }).catch(() => {})
  })
}

export function pause(): void {
  control('pause')
}

export function resume(): void {
  control('resume')
}

export function stop(): void {
  control('stop')
}
