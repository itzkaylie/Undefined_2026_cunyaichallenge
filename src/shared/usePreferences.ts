import { type UserPreferences } from './preferences'
import { usePreferencesContext } from './PreferencesContext'

/**
 * Hook that returns the current preferences and an updater function.
 *
 * Usage:
 *   const [prefs, updatePrefs] = usePreferences()
 *   updatePrefs({ reading: { ...prefs.reading, ttsEnabled: true } })
 */
export function usePreferences(): [UserPreferences, (partial: Partial<UserPreferences>) => Promise<void>] {
  const { prefs, updatePrefs } = usePreferencesContext()
  return [prefs, updatePrefs]
}
