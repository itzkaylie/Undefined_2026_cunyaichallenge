import { useState } from 'react'
import { Toggle, Button, InlineNotification } from '@carbon/react'
import { type Recommendation } from '../shared/watsonxRecommend'
import { setPreferences } from '../shared/storage'
import { markOnboardingComplete } from '../shared/onboarding'

interface RecommendationProps {
  recommendation: Recommendation
  onDone: () => void
}

interface ToggleState {
  magnet: boolean
  tts: boolean
  highContrast: boolean
  simplify: boolean
  voiceCommands: boolean
  dictation: boolean
  captions: boolean
  transcript: boolean
  camera: boolean
}

export default function Recommendation({ recommendation, onDone }: RecommendationProps) {
  const rec = recommendation

  const [toggles, setToggles] = useState<ToggleState>({
    magnet: rec.pointer.magnetEnabled,
    tts: rec.reading.ttsEnabled,
    highContrast: rec.reading.contrast !== 'normal',
    simplify: rec.reading.simplifyEnabled,
    voiceCommands: rec.voice.commandsEnabled,
    dictation: rec.voice.dictationEnabled,
    captions: rec.video.captionsEnabled,
    transcript: rec.video.transcriptEnabled,
    camera: rec.camera.enabled,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function toggle(key: keyof ToggleState) {
    setToggles((prev) => ({ ...prev, [key]: !prev[key] }))
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      await setPreferences({
        pointer: {
          ...rec.pointer,
          magnetEnabled: toggles.magnet,
        },
        reading: {
          ...rec.reading,
          ttsEnabled: toggles.tts,
          contrast: toggles.highContrast ? (rec.reading.contrast === 'dark' ? 'dark' : 'high') : 'normal',
          simplifyEnabled: toggles.simplify,
        },
        voice: {
          commandsEnabled: toggles.voiceCommands,
          dictationEnabled: toggles.dictation,
        },
        video: {
          ...rec.video,
          captionsEnabled: toggles.captions,
          transcriptEnabled: toggles.transcript,
        },
        camera: {
          ...rec.camera,
          enabled: toggles.camera,
        },
      })
      await markOnboardingComplete()
      onDone()
    } catch {
      setError('Could not save settings. Please try again.')
      setSaving(false)
    }
  }

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div>
        <h1 className="cds--productive-heading-03" style={{ color: '#003B71' }}>
          Your recommended settings
        </h1>
        <p className="cds--body-short-01" style={{ marginTop: '8px', color: '#57606a' }}>
          {rec.summary}
        </p>
        <p className="cds--label" style={{ marginTop: '8px', color: '#57606a' }}>
          Review and adjust each setting below before saving.
        </p>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <Toggle
          id="toggle-magnet"
          labelText="Magnetic click targets"
          labelA="Off"
          labelB="On"
          toggled={toggles.magnet}
          onToggle={() => toggle('magnet')}
        />
        <Toggle
          id="toggle-tts"
          labelText="Text-to-speech"
          labelA="Off"
          labelB="On"
          toggled={toggles.tts}
          onToggle={() => toggle('tts')}
        />
        <Toggle
          id="toggle-contrast"
          labelText="High contrast"
          labelA="Off"
          labelB="On"
          toggled={toggles.highContrast}
          onToggle={() => toggle('highContrast')}
        />
        <Toggle
          id="toggle-simplify"
          labelText="Simplify page layout"
          labelA="Off"
          labelB="On"
          toggled={toggles.simplify}
          onToggle={() => toggle('simplify')}
        />
        <Toggle
          id="toggle-voice"
          labelText="Voice navigation commands"
          labelA="Off"
          labelB="On"
          toggled={toggles.voiceCommands}
          onToggle={() => toggle('voiceCommands')}
        />
        <Toggle
          id="toggle-dictation"
          labelText="Voice dictation"
          labelA="Off"
          labelB="On"
          toggled={toggles.dictation}
          onToggle={() => toggle('dictation')}
        />
        <Toggle
          id="toggle-captions"
          labelText="Video captions"
          labelA="Off"
          labelB="On"
          toggled={toggles.captions}
          onToggle={() => toggle('captions')}
        />
        <Toggle
          id="toggle-transcript"
          labelText="Video transcript panel"
          labelA="Off"
          labelB="On"
          toggled={toggles.transcript}
          onToggle={() => toggle('transcript')}
        />
        <Toggle
          id="toggle-camera"
          labelText="Hands-free camera controls"
          labelA="Off"
          labelB="On"
          toggled={toggles.camera}
          onToggle={() => toggle('camera')}
        />
      </div>

      {error && (
        <InlineNotification
          kind="error"
          title="Error"
          subtitle={error}
          lowContrast
        />
      )}

      <Button
        onClick={handleSave}
        disabled={saving}
        style={{ width: '100%' }}
      >
        {saving ? 'Saving…' : 'Save my settings'}
      </Button>
    </div>
  )
}
