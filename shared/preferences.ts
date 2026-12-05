// UserPreferences — typed schema for all AccessiBob settings.
// Stored in chrome.storage.sync (100 KB quota; split by section key if needed).

export interface ReadingPreferences {
  ttsEnabled: boolean
  fontSize: number          // 14–28 px
  contrast: 'normal' | 'high' | 'dark'
  simplifyEnabled: boolean
  summarizeEnabled: boolean
  fontFamily: string        // e.g. 'inherit', 'OpenDyslexic', 'Arial'
  lineHeight: number        // multiplier, e.g. 1.5
}

export interface VoicePreferences {
  commandsEnabled: boolean
  dictationEnabled: boolean
  talkBack?: boolean   // say replies out loud ("Scrolling down", answers from Ask AccessiBob)
  askAi?: boolean      // "Hey Bob, …" questions answered by Gemini (needs a key in Settings)
}

export interface VideoPreferences {
  captionsEnabled: boolean
  transcriptEnabled: boolean
  captionLanguage: string   // BCP-47 language tag, e.g. 'en', 'es'
}

export type ClickGesture = 'mouth' | 'smile' | 'brows' | 'blink2' | 'blink3' | 'none'

export interface CameraPreferences {
  enabled: boolean
  clickGesture: ClickGesture // facial gesture that clicks ('none' = use dwell click only)
  blinkDwellMs: number      // ms both eyes must be closed to trigger click
  cursorSensitivity: number // 0.1–2.0 multiplier
  mouthThreshold: number    // 0.0–1.0 how strong a gesture must be to count
  steadiness: number        // 1 = quick, 2 = balanced, 3 = steady (cursor smoothing)
  blinkPace: number         // 1 = quick, 2 = normal, 3 = relaxed (double/triple blink timing)
}

/** Pointer assist ("magnetic cursor") — works with a mouse, a trackpad,
 *  or any built-in head/eye pointer (Apple, Windows, ChromeOS). */
export interface PointerPreferences {
  magnetEnabled: boolean     // snap to the nearest button/link and highlight it
  magnetRadius: number       // px — how far away a target can be and still snap
  dwellClickEnabled: boolean // click automatically after resting on a target
  dwellMs: number            // ms to rest on a target before it is clicked
}

export interface UserPreferences {
  pointer: PointerPreferences
  reading: ReadingPreferences
  voice: VoicePreferences
  video: VideoPreferences
  camera: CameraPreferences
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  pointer: {
    magnetEnabled: false,
    magnetRadius: 60,
    dwellClickEnabled: false,
    dwellMs: 1200,
  },
  reading: {
    ttsEnabled: false,
    fontSize: 16,
    contrast: 'normal',
    simplifyEnabled: false,
    summarizeEnabled: false,
    fontFamily: 'inherit',
    lineHeight: 1.5,
  },
  voice: {
    commandsEnabled: false,
    dictationEnabled: false,
    talkBack: true,
    askAi: true,
  },
  video: {
    captionsEnabled: false,
    transcriptEnabled: false,
    captionLanguage: 'en',
  },
  camera: {
    enabled: false,
    clickGesture: 'mouth',
    blinkDwellMs: 400,
    cursorSensitivity: 1.0,
    mouthThreshold: 0.5,
    steadiness: 2,
    blinkPace: 2,
  },
}
