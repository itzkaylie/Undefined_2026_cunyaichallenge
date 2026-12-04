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
}

export interface VideoPreferences {
  captionsEnabled: boolean
  transcriptEnabled: boolean
  captionLanguage: string   // BCP-47 language tag, e.g. 'en', 'es'
}

export interface CameraPreferences {
  enabled: boolean
  blinkDwellMs: number      // ms both eyes must be closed to trigger click
  cursorSensitivity: number // 0.1–2.0 multiplier
  mouthThreshold: number    // 0.0–1.0 mouth-open ratio
}

export interface UserPreferences {
  reading: ReadingPreferences
  voice: VoicePreferences
  video: VideoPreferences
  camera: CameraPreferences
}

export const DEFAULT_PREFERENCES: UserPreferences = {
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
  },
  video: {
    captionsEnabled: false,
    transcriptEnabled: false,
    captionLanguage: 'en',
  },
  camera: {
    enabled: false,
    blinkDwellMs: 400,
    cursorSensitivity: 1.0,
    mouthThreshold: 0.5,
  },
}
