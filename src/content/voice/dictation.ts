// Dictation: type spoken words into the text box that has focus.
//
// Privacy: this file only WRITES into fields. It never reads what is
// already typed in them (no .value, no .innerText of the field).

/** Spoken punctuation → characters. */
const PUNCTUATION: [RegExp, string][] = [
  [/\s*\b(full stop|period)\b/gi, '.'],
  [/\s*\bcomma\b/gi, ','],
  [/\s*\bquestion mark\b/gi, '?'],
  [/\s*\bexclamation (mark|point)\b/gi, '!'],
  [/\s*\bcolon\b/gi, ':'],
  [/\s*\b(new line|next line)\b\s*/gi, '\n'],
  [/\s*\bnew paragraph\b\s*/gi, '\n\n'],
]

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', 'tel', ''])

/** The focused element if it is a place you can type, otherwise null. */
export function focusedEditable(): HTMLElement | null {
  const el = document.activeElement as HTMLElement | null
  if (!el) return null
  if (el instanceof HTMLTextAreaElement) return el.readOnly || el.disabled ? null : el
  if (el instanceof HTMLInputElement) {
    // Never dictate into password fields.
    if (!TEXT_INPUT_TYPES.has(el.type)) return null
    return el.readOnly || el.disabled ? null : el
  }
  if (el.isContentEditable) return el
  return null
}

function formatSpeech(phrase: string): string {
  let text = phrase
  for (const [pattern, replacement] of PUNCTUATION) {
    text = text.replace(pattern, replacement)
  }
  return text
}

/** Type a spoken phrase into the focused field. Returns a status message. */
export function dictate(phrase: string): string {
  const el = focusedEditable()
  if (!el) return 'Click a text box first'

  const text = formatSpeech(phrase)

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    let start: number | null = null
    let end: number | null = null
    try {
      start = el.selectionStart
      end = el.selectionEnd
    } catch {
      // Some input types (e.g. email) don't expose the cursor position.
    }
    // Add a space before the new words unless we're at the very start
    // or the new text starts with punctuation / a new line.
    const needsSpace = start !== null && start > 0 && !/^[.,?!:\n]/.test(text)
    const insert = (needsSpace ? ' ' : '') + text

    if (start !== null && end !== null) {
      el.setRangeText(insert, start, end, 'end')
    } else {
      // No cursor info: let the browser insert at the cursor.
      document.execCommand('insertText', false, insert)
      return `Typed: ${text}`
    }
    // Tell the website the field changed (needed for React/Angular sites).
    el.dispatchEvent(new Event('input', { bubbles: true }))
  } else {
    // contenteditable (e.g. rich text editors in Brightspace / Google Docs-like boxes)
    document.execCommand('insertText', false, ' ' + text)
  }
  return `Typed: ${text}`
}
