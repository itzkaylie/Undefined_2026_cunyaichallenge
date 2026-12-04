import { DEFAULT_PREFERENCES, type UserPreferences } from './preferences'

/**
 * Read all preferences from chrome.storage.sync.
 * Falls back to DEFAULT_PREFERENCES for any missing keys.
 */
export function getPreferences(): Promise<UserPreferences> {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULT_PREFERENCES, (items) => {
      resolve(items as UserPreferences)
    })
  })
}

/**
 * Write a partial preferences update to chrome.storage.sync.
 * Accepts top-level section objects (reading, voice, video, camera).
 */
export function setPreferences(partial: Partial<UserPreferences>): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.sync.set(partial, () => resolve())
  })
}
