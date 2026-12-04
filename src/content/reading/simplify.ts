// Page simplification: hides everything outside main/article,
// injects an "Exit simplified view" button, and can undo all changes.

const EXIT_BTN_ID = 'accessibob-exit-simplified'

/** Elements hidden by simplifyPage(), stored so we can restore them */
let _hiddenElements: HTMLElement[] = []
let _simplified = false

/** Find the best "main content" container */
function findMainContent(): HTMLElement | null {
  const candidates = [
    document.querySelector('main'),
    document.querySelector('article'),
    document.querySelector('[role="main"]'),
  ] as (HTMLElement | null)[]
  return candidates.find(el => el !== null) ?? null
}

/** Inject a small fixed "Exit simplified view" button */
function injectExitButton(): void {
  if (document.getElementById(EXIT_BTN_ID)) return

  const btn = document.createElement('button')
  btn.id = EXIT_BTN_ID
  btn.textContent = '✕ Exit simplified view'
  Object.assign(btn.style, {
    position: 'fixed',
    bottom: '16px',
    right: '16px',
    zIndex: '2147483647',
    padding: '8px 16px',
    background: '#003B71',
    color: '#fff',
    border: 'none',
    borderRadius: '4px',
    fontSize: '14px',
    cursor: 'pointer',
    pointerEvents: 'auto',
  })
  btn.addEventListener('click', () => unsimplifyPage())
  document.body.appendChild(btn)
}

export function simplifyPage(): void {
  if (_simplified) return

  const main = findMainContent()
  if (!main) return

  // Hide all direct children of body that are not the main element or our injected UI
  const bodyChildren = Array.from(document.body.children) as HTMLElement[]
  _hiddenElements = bodyChildren.filter(el => {
    return (
      el !== main &&
      el.id !== EXIT_BTN_ID &&
      !el.id.startsWith('accessibob-') &&
      getComputedStyle(el).visibility !== 'hidden'
    )
  })

  _hiddenElements.forEach(el => {
    el.dataset.accessibobPrevVisibility = el.style.visibility
    el.style.visibility = 'hidden'
  })

  injectExitButton()
  _simplified = true
}

export function unsimplifyPage(): void {
  if (!_simplified) return

  _hiddenElements.forEach(el => {
    el.style.visibility = el.dataset.accessibobPrevVisibility ?? ''
    delete el.dataset.accessibobPrevVisibility
  })
  _hiddenElements = []

  const btn = document.getElementById(EXIT_BTN_ID)
  if (btn) btn.remove()

  _simplified = false
}
