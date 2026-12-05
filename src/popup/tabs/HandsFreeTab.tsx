// HandsFreeTab — popup controls for motor accessibility (pointer assist).

import { Toggle, Slider, Stack } from '@carbon/react'
import { usePreferences } from '../../shared/usePreferences'

export default function HandsFreeTab() {
  const [prefs, updatePrefs] = usePreferences()
  const p = prefs.pointer

  function setPointer(patch: Partial<typeof p>) {
    updatePrefs({ pointer: { ...p, ...patch } })
  }

  return (
    <section style={{ padding: '16px' }}>
      <h2 className="cds--productive-heading-02" style={{ marginBottom: '8px' }}>
        Hands-Free
      </h2>
      <p className="cds--body-short-01" style={{ marginBottom: '16px', color: '#525252' }}>
        Makes buttons and links easier to hit. Works with a mouse, a trackpad, or your
        computer&apos;s built-in head or eye pointer.
      </p>

      <Stack gap={6}>
        <Toggle
          id="magnet-toggle"
          labelText="Magnetic click targets"
          toggled={p.magnetEnabled}
          onToggle={(checked) => setPointer({ magnetEnabled: checked })}
          size="sm"
        />

        {p.magnetEnabled && (
          <>
            <p className="cds--helper-text-01" style={{ color: '#525252', marginTop: '-12px' }}>
              The nearest button glows yellow. Clicking near it counts as clicking it.
            </p>

            <Slider
              id="magnet-radius-slider"
              labelText="Snap distance"
              min={20}
              max={150}
              step={10}
              value={p.magnetRadius}
              onChange={({ value }) => setPointer({ magnetRadius: value })}
              minLabel="Near"
              maxLabel="Far"
            />

            <Toggle
              id="dwell-toggle"
              labelText="Dwell click (rest on a button to click it)"
              toggled={p.dwellClickEnabled}
              onToggle={(checked) => setPointer({ dwellClickEnabled: checked })}
              size="sm"
            />

            {p.dwellClickEnabled && (
              <Slider
                id="dwell-time-slider"
                labelText="Dwell time (seconds)"
                min={0.6}
                max={3}
                step={0.1}
                value={p.dwellMs / 1000}
                onChange={({ value }) => setPointer({ dwellMs: Math.round(value * 1000) })}
                minLabel="0.6s"
                maxLabel="3s"
              />
            )}
          </>
        )}

        <p className="cds--helper-text-01" style={{ color: '#525252' }}>
          Tip: with Voice commands on, point at something and say <strong>&ldquo;click&rdquo;</strong>.
        </p>
      </Stack>
    </section>
  )
}
