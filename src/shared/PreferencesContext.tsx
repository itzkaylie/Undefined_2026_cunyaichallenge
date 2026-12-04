import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { DEFAULT_PREFERENCES, type UserPreferences } from './preferences'
import { getPreferences, setPreferences } from './storage'

interface PreferencesContextValue {
  prefs: UserPreferences
  updatePrefs: (partial: Partial<UserPreferences>) => Promise<void>
}

const PreferencesContext = createContext<PreferencesContextValue>({
  prefs: DEFAULT_PREFERENCES,
  updatePrefs: async () => {},
})

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFERENCES)

  // Load preferences on mount
  useEffect(() => {
    getPreferences().then(setPrefs)
  }, [])

  // Subscribe to external storage changes (e.g. from content script or other tabs)
  useEffect(() => {
    function handleChange(changes: { [key: string]: chrome.storage.StorageChange }) {
      const keys = Object.keys(changes) as (keyof UserPreferences)[]
      if (keys.length === 0) return
      const updated = Object.fromEntries(
        keys.map((k) => [k, changes[k].newValue])
      ) as Partial<UserPreferences>
      setPrefs((prev) => ({ ...prev, ...updated }))
    }
    chrome.storage.sync.onChanged.addListener(handleChange)
    return () => chrome.storage.sync.onChanged.removeListener(handleChange)
  }, [])

  async function updatePrefs(partial: Partial<UserPreferences>) {
    await setPreferences(partial)
    setPrefs((prev) => ({ ...prev, ...partial }))
  }

  return (
    <PreferencesContext.Provider value={{ prefs, updatePrefs }}>
      {children}
    </PreferencesContext.Provider>
  )
}

export function usePreferencesContext(): PreferencesContextValue {
  return useContext(PreferencesContext)
}
