// Bob's suggested settings after setup. Every tool can be switched before saving.
// Styled to match the team's art (bobTheme).

import { useState } from 'react'
import { type Recommendation } from '../shared/watsonxRecommend'
import { setPreferences } from '../shared/storage'
import { markOnboardingComplete } from '../shared/onboarding'
import { BOB_CSS } from './bobTheme'

interface RecommendationProps {
  recommendation: Recommendation
  onDone: () => void
}

type Key = 'camera' | 'voiceCommands' | 'dictation' | 'magnet' | 'tts' | 'highContrast' | 'simplify'

const ROWS: { key: Key; name: string; hint: string }[] = [
  { key: 'camera', name: 'Head control', hint: 'Your head moves the cursor; eyebrows click' },
  { key: 'voiceCommands', name: 'Voice commands', hint: '“Scroll down”, “Hey Bob, …”' },
  { key: 'dictation', name: 'Type by talking', hint: 'Speak into text boxes' },
  { key: 'magnet', name: 'Magnet cursor', hint: 'Snaps to the nearest button' },
  { key: 'tts', name: 'Read aloud', hint: 'A button to read the page' },
  { key: 'highContrast', name: 'High contrast', hint: 'Stronger colors' },
  { key: 'simplify', name: 'Simplify pages', hint: 'Hide clutter' },
]

export default function Recommendation({ recommendation, onDone }: RecommendationProps) {
  const rec = recommendation
  const [on, setOn] = useState<Record<Key, boolean>>({
    camera: rec.camera.enabled,
    voiceCommands: rec.voice.commandsEnabled,
    dictation: rec.voice.dictationEnabled,
    magnet: rec.pointer.magnetEnabled,
    tts: rec.reading.ttsEnabled,
    highContrast: rec.reading.contrast !== 'normal',
    simplify: rec.reading.simplifyEnabled,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    if (saving) return
    setSaving(true)
    setError(null)
    try {
      await setPreferences({
        pointer: { ...rec.pointer, magnetEnabled: on.magnet || on.camera },
        reading: {
          ...rec.reading,
          ttsEnabled: on.tts,
          contrast: on.highContrast ? (rec.reading.contrast === 'dark' ? 'dark' : 'high') : 'normal',
          simplifyEnabled: on.simplify,
        },
        voice: { ...rec.voice, commandsEnabled: on.voiceCommands, dictationEnabled: on.dictation },
        video: { ...rec.video, captionsEnabled: false, transcriptEnabled: false },
        camera: { ...rec.camera, enabled: on.camera },
      })
      // The home screen's Microphone / Camera envelopes match what was chosen
      await chrome.storage.local.set({ useMic: on.voiceCommands, useCam: on.camera })
      await markOnboardingComplete()
      onDone()
    } catch {
      setError('Could not save settings. Please try again.')
      setSaving(false)
    }
  }

  return (
    <div className="bob-screen">
      <style>{BOB_CSS}</style>
      <div className="bob-card">
        <img className="bob-head" src="/ui/bob-large.png" alt="" />
        <h1 className="bob-title">Here's my plan for you</h1>
        <p className="bob-summary">{rec.summary}</p>
        <div role="list">
          {ROWS.map((r) => (
            <div className="bob-row" role="listitem" key={r.key}>
              <span className="bob-row-name" id={`row-${r.key}`}>
                {r.name}
                <span className="bob-row-hint">{r.hint}</span>
              </span>
              <button
                type="button"
                className="bob-switch"
                role="switch"
                aria-checked={on[r.key]}
                aria-labelledby={`row-${r.key}`}
                onClick={() => setOn((o) => ({ ...o, [r.key]: !o[r.key] }))}
              />
            </div>
          ))}
        </div>
        {error && <p className="bob-error" role="alert">{error}</p>}
        <button type="button" className="bob-go" aria-disabled={saving} onClick={handleSave}>
          <span aria-hidden="true">▶</span> {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}
