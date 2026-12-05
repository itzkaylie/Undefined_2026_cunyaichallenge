// ReadingTab — popup controls for reading & display preferences.

import { useEffect, useState } from 'react'
import {
  Toggle,
  Slider,
  Select,
  SelectItem,
  Button,
  Tooltip,
  Stack,
} from '@carbon/react'
import { usePreferences } from '../../shared/usePreferences'

export default function ReadingTab() {
  const [prefs, updatePrefs] = usePreferences()
  const r = prefs.reading

  const [hasWatsonxKey, setHasWatsonxKey] = useState(false)

  useEffect(() => {
    chrome.storage.local.get('watsonxApiKey', result => {
      setHasWatsonxKey(!!result.watsonxApiKey)
    })
  }, [])

  function setReading(patch: Partial<typeof r>) {
    updatePrefs({ reading: { ...r, ...patch } })
  }

  return (
    <section style={{ padding: '16px' }}>
      <h2 className="cds--productive-heading-02" style={{ marginBottom: '16px' }}>
        Reading &amp; Display
      </h2>

      <Stack gap={6}>
        {/* TTS toggle */}
        <Toggle
          id="tts-toggle"
          labelText="Read aloud"
          toggled={r.ttsEnabled}
          onToggle={checked => setReading({ ttsEnabled: checked })}
          size="sm"
        />

        {/* Font size */}
        <Slider
          id="font-size-slider"
          labelText="Font size"
          min={14}
          max={28}
          step={1}
          value={r.fontSize}
          onChange={({ value }) => setReading({ fontSize: value })}
          minLabel="14px"
          maxLabel="28px"
          formatLabel={(_value: number, label?: string) => label ?? ''}
          hideTextInput
        />

        {/* Font family */}
        <Select
          id="font-family-select"
          labelText="Font family"
          value={r.fontFamily}
          onChange={e => setReading({ fontFamily: e.target.value })}
        >
          <SelectItem value="inherit" text="System default" />
          <SelectItem value="OpenDyslexic" text="OpenDyslexic" />
          <SelectItem value="Arial" text="Arial" />
          <SelectItem value="Verdana" text="Verdana" />
        </Select>

        {/* Contrast */}
        <Select
          id="contrast-select"
          labelText="Contrast"
          value={r.contrast}
          onChange={e =>
            setReading({ contrast: e.target.value as 'normal' | 'high' | 'dark' })
          }
        >
          <SelectItem value="normal" text="Normal" />
          <SelectItem value="high" text="High contrast" />
          <SelectItem value="dark" text="Dark mode" />
        </Select>

        {/* Line height */}
        <Slider
          id="line-height-slider"
          labelText="Line spacing"
          min={1.2}
          max={2.0}
          step={0.1}
          value={r.lineHeight}
          onChange={({ value }) => setReading({ lineHeight: value })}
          minLabel="1.2×"
          maxLabel="2.0×"
          formatLabel={(_value: number, label?: string) => label ?? ''}
          hideTextInput
        />

        {/* Simplify page */}
        <Toggle
          id="simplify-toggle"
          labelText="Simplify page"
          toggled={r.simplifyEnabled}
          onToggle={checked => setReading({ simplifyEnabled: checked })}
          size="sm"
        />

        {/* Summarize page */}
        {hasWatsonxKey ? (
          <Button
            kind="secondary"
            size="sm"
            onClick={() => setReading({ summarizeEnabled: true })}
          >
            Summarize page
          </Button>
        ) : (
          <Tooltip
            align="top"
            label="Requires watsonx API key — set it in Settings"
            triggerType="button"
          >
            <Button kind="secondary" size="sm" disabled>
              Summarize page
            </Button>
          </Tooltip>
        )}
      </Stack>
    </section>
  )
}
