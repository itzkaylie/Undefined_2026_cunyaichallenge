// CSS injection for reading/display preferences.
// Maintains a single <style id="accessibob-styles"> tag on the page.
//
// Only changes what the student actually changed: with default settings the
// page is left exactly as the website designed it.

import { DEFAULT_PREFERENCES, type UserPreferences } from '../../shared/preferences'

const STYLE_ID = 'accessibob-styles'

// Never restyle form fields, media, or AccessiBob's own on-page UI.
const SKIP =
  ':not(input):not(textarea):not(select):not(img):not(video):not(svg):not(svg *):not(canvas)' +
  ':not([id^="accessibob-"]):not([id^="accessibob-"] *)'

function getOrCreateStyleTag(): HTMLStyleElement {
  let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null
  if (!el) {
    el = document.createElement('style')
    el.id = STYLE_ID
    document.head.appendChild(el)
  }
  return el
}

export function applyDisplayPreferences(prefs: UserPreferences): void {
  const r = prefs.reading
  const d = DEFAULT_PREFERENCES.reading
  const rules: string[] = []

  if (r.fontFamily && r.fontFamily !== 'inherit') {
    rules.push(`body *${SKIP} { font-family: '${r.fontFamily}', sans-serif !important; }`)
  }
  if (r.fontSize !== d.fontSize) {
    rules.push(`body *${SKIP} { font-size: ${r.fontSize}px !important; }`)
  }
  if (r.lineHeight !== d.lineHeight) {
    rules.push(`body *${SKIP} { line-height: ${r.lineHeight} !important; }`)
  }

  if (r.contrast === 'high') {
    rules.push(`
body, body *${SKIP} { background-color: #000 !important; color: #fff !important; border-color: #fff !important; }
body a${SKIP}, body a *${SKIP} { color: #FFE14D !important; }`)
  } else if (r.contrast === 'dark') {
    rules.push(`
body, body *${SKIP} { background-color: #1a1a1a !important; color: #f0f0f0 !important; }
body a${SKIP}, body a *${SKIP} { color: #8ab4f8 !important; }`)
  }

  getOrCreateStyleTag().textContent = rules.join('\n')
}
