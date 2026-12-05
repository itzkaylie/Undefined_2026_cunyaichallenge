// Speech recognition wrapper (Web Speech API, built into Chrome).
//
// Listens continuously and calls `onPhrase` with each finished phrase.
// Chrome stops listening after a short silence, so we restart automatically
// for as long as voice is switched on.
//
// Only the tab you are looking at listens: when the tab is hidden we stop,
// when it becomes visible again we start. Otherwise every open tab would
// try to use the microphone at the same time.

// Minimal types — TypeScript's DOM library does not include SpeechRecognition.
interface RecognitionAlternative { transcript: string }
interface RecognitionResult { isFinal: boolean; 0: RecognitionAlternative }
interface RecognitionEvent { resultIndex: number; results: ArrayLike<RecognitionResult> }
interface RecognitionErrorEvent { error: string }
interface Recognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

export type MicState = 'listening' | 'idle' | 'blocked' | 'unsupported'

export interface RecognitionCallbacks {
  onPhrase: (phrase: string) => void
  onState: (state: MicState) => void
}

const Ctor: RecognitionCtor | undefined =
  (window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition

let recognizer: Recognition | null = null
let wanted = false          // true while voice is switched on
let running = false         // true while the recognizer is actually running
let blocked = false         // true if the user denied the microphone
let callbacks: RecognitionCallbacks | null = null
let restartTimer: number | undefined

export function isSupported(): boolean {
  return !!Ctor
}

function create(): Recognition | null {
  if (!Ctor) return null
  const r = new Ctor()
  r.continuous = true
  r.interimResults = false
  r.lang = navigator.language || 'en-US'

  r.onstart = () => {
    running = true
    callbacks?.onState('listening')
  }

  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i]
      if (result.isFinal) {
        const phrase = result[0].transcript.trim()
        if (phrase) callbacks?.onPhrase(phrase)
      }
    }
  }

  r.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      blocked = true
      wanted = false
      callbacks?.onState('blocked')
    }
    // 'no-speech', 'aborted', 'network' etc.: onend fires next and we restart.
  }

  r.onend = () => {
    running = false
    if (wanted && !blocked && document.visibilityState === 'visible') {
      // Small delay so a failing recognizer cannot restart in a tight loop.
      window.clearTimeout(restartTimer)
      restartTimer = window.setTimeout(startNow, 300)
    } else if (!blocked) {
      callbacks?.onState('idle')
    }
  }

  return r
}

function startNow(): void {
  if (!wanted || running || blocked) return
  if (document.visibilityState !== 'visible') return
  if (!recognizer) recognizer = create()
  if (!recognizer) return
  try {
    recognizer.start()
  } catch {
    // start() throws if it is already running; safe to ignore.
  }
}

function handleVisibility(): void {
  if (!wanted) return
  if (document.visibilityState === 'visible') {
    startNow()
  } else {
    recognizer?.abort()
  }
}

export function startListening(cb: RecognitionCallbacks): void {
  callbacks = cb
  if (!Ctor) {
    cb.onState('unsupported')
    return
  }
  if (wanted) return
  wanted = true
  blocked = false
  document.addEventListener('visibilitychange', handleVisibility)
  startNow()
}

export function stopListening(): void {
  wanted = false
  window.clearTimeout(restartTimer)
  document.removeEventListener('visibilitychange', handleVisibility)
  recognizer?.abort()
  recognizer = null
  running = false
  callbacks?.onState('idle')
}
