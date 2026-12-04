// CSS injection for reading/display preferences.
// Maintains a single <style id="accessibob-styles"> tag on the page.

import type { UserPreferences } from '../../shared/preferences'

const STYLE_ID = 'accessibob-styles'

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
  const style = getOrCreateStyleTag()

  // Build contrast overrides — never touch form inputs
  let contrastRules = ''
  if (r.contrast === 'high') {
    contrastRules = `
:root body *:not(input):not(textarea):not(select):not(form) {
  background-color: #000 !important;
  color: #fff !important;
}
:root {
  --accessibob-bg: #000;
  --accessibob-fg: #fff;
}`
  } else if (r.contrast === 'dark') {
    contrastRules = `
:root body *:not(input):not(textarea):not(select):not(form) {
  background-color: #1a1a1a !important;
  color: #f0f0f0 !important;
}
:root {
  --accessibob-bg: #1a1a1a;
  --accessibob-fg: #f0f0f0;
}`
  }

  style.innerHTML = `
:root {
  --accessibob-font-family: ${r.fontFamily === 'inherit' ? 'inherit' : `'${r.fontFamily}', sans-serif`};
  --accessibob-font-size: ${r.fontSize}px;
  --accessibob-line-height: ${r.lineHeight};
}

body, body * {
  font-family: var(--accessibob-font-family) !important;
  font-size: var(--accessibob-font-size) !important;
  line-height: var(--accessibob-line-height) !important;
}
${contrastRules}
`
}
