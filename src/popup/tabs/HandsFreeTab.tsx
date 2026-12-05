// HandsFreeTab — popup controls for motor accessibility:
// camera head control and pointer assist (magnetic targets, dwell click).
// Main switches are at the top; fine-tuning lives in the "Adjust" sections
// so the popup fits without scrolling.

import { Toggle, Slider, Stack, Button, Select, SelectItem, Accordion, AccordionItem } from '@carbon/react'
import { usePreferences } from '../../shared/usePreferences'
import type { ClickGesture } from '../../shared/preferences'
import { BLINK_PACE } from '../../camera/headMath'

const sliderLabel = (_value: number, label?: string) => label ?? ''

export default function HandsFreeTab() {
  const [prefs, updatePrefs] = usePreferences()
  const p = prefs.pointer
  const c = prefs.camera

  function setPointer(patch: Partial<typeof p>) {
    updatePrefs({ pointer: { ...p, ...patch } })
  }
  function setCamera(patch: Partial<typeof c>) {
    updatePrefs({ camera: { ...c, ...patch } })
  }

  function startHeadControl() {
    // Head control works best with the magnet on (big targets, no precise aim needed).
    // Turning it on shows the camera panel in the corner of the page you're viewing.
    // Forget the saved "straight ahead": you may be sitting differently now.
    chrome.storage.local.remove('headCenter')
    if (!p.magnetEnabled) {
      updatePrefs({ pointer: { ...p, magnetEnabled: true }, camera: { ...c, enabled: true } })
    } else {
      setCamera({ enabled: true })
    }
  }

  function stopHeadControl() {
    setCamera({ enabled: false })
  }

  return (
    <section style={{ padding: '12px 16px 16px' }}>
      <Stack gap={5}>
        {/* ── Main switches ───────────────────────────────────── */}
        <div>
          <p className="cds--body-short-01" style={{ marginBottom: '8px', color: '#525252' }}>
            Move the cursor by turning your head. A small camera panel appears in the
            corner of the page. Video stays on this computer.
          </p>
          {c.enabled ? (
            <Button kind="danger--tertiary" size="sm" onClick={stopHeadControl}>
              Stop head control
            </Button>
          ) : (
            <Button kind="primary" size="sm" onClick={startHeadControl}>
              Start head control
            </Button>
          )}
        </div>

        <Toggle
          id="magnet-toggle"
          labelText="Magnetic click targets"
          toggled={p.magnetEnabled}
          onToggle={(checked) => setPointer({ magnetEnabled: checked })}
          size="sm"
        />

        <Toggle
          id="dwell-toggle"
          labelText="Dwell click (rest on a button to click it)"
          toggled={p.dwellClickEnabled}
          onToggle={(checked) => setPointer({ dwellClickEnabled: checked })}
          size="sm"
        />

        {/* ── Fine-tuning (collapsed) ─────────────────────────── */}
        <Accordion size="sm">
          <AccordionItem title="Adjust head control">
            <Stack gap={5}>
              <Select
                id="click-gesture-select"
                labelText="Click by"
                value={c.clickGesture}
                onChange={(e) => setCamera({ clickGesture: e.target.value as ClickGesture })}
              >
                <SelectItem value="brows" text="Raising your eyebrows" />
                <SelectItem value="mouth" text="Opening your mouth" />
                <SelectItem value="smile" text="Smiling" />
                <SelectItem value="blink2" text="Blinking twice" />
                <SelectItem value="blink3" text="Blinking three times" />
                <SelectItem value="none" text="Dwell only (no gesture)" />
              </Select>

              <Slider
                id="head-sensitivity-slider"
                labelText="Head pointer speed"
                min={0.4}
                max={2}
                step={0.1}
                value={c.cursorSensitivity}
                onChange={({ value }) => setCamera({ cursorSensitivity: value })}
                minLabel="Slow"
                maxLabel="Fast"
                formatLabel={sliderLabel}
                hideTextInput
              />

              {c.clickGesture.startsWith('blink') && (
                <Slider
                  id="blink-pace-slider"
                  labelText={`Blink speed: ${BLINK_PACE[c.blinkPace ?? 2].name} (each blink up to ${BLINK_PACE[c.blinkPace ?? 2].maxBlink / 1000}s)`}
                  min={1}
                  max={3}
                  step={1}
                  value={c.blinkPace ?? 2}
                  onChange={({ value }) => setCamera({ blinkPace: value })}
                  minLabel="Quick"
                  maxLabel="Relaxed"
                  formatLabel={sliderLabel}
                  hideTextInput
                />
              )}

              <Slider
                id="steadiness-slider"
                labelText="Steadiness"
                min={1}
                max={3}
                step={1}
                value={c.steadiness ?? 2}
                onChange={({ value }) => setCamera({ steadiness: value })}
                minLabel="Quick"
                maxLabel="Steady"
                formatLabel={sliderLabel}
                hideTextInput
              />

              {c.clickGesture !== 'none' && !c.clickGesture.startsWith('blink') && (
                <Slider
                  id="gesture-threshold-slider"
                  labelText="Gesture needed to click"
                  min={0.2}
                  max={0.8}
                  step={0.05}
                  value={c.mouthThreshold}
                  onChange={({ value }) => setCamera({ mouthThreshold: value })}
                  minLabel="Small"
                  maxLabel="Big"
                  formatLabel={sliderLabel}
                  hideTextInput
                />
              )}
            </Stack>
          </AccordionItem>

          <AccordionItem title="Adjust clicking">
            <Stack gap={5}>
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
                formatLabel={sliderLabel}
                hideTextInput
              />

              <Slider
                id="dwell-time-slider"
                labelText="Dwell time"
                min={0.6}
                max={3}
                step={0.1}
                value={p.dwellMs / 1000}
                onChange={({ value }) => setPointer({ dwellMs: Math.round(value * 1000) })}
                minLabel="0.6s"
                maxLabel="3s"
                formatLabel={sliderLabel}
                hideTextInput
              />
            </Stack>
          </AccordionItem>
        </Accordion>

        <p className="cds--helper-text-01" style={{ color: '#525252' }}>
          Look at the top or bottom edge to scroll. Close your eyes for 2 seconds to pause.
        </p>
      </Stack>
    </section>
  )
}
