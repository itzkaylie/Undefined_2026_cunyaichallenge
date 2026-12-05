// HandsFreeTab — popup controls for motor accessibility:
// pointer assist (magnetic targets, dwell click) and camera head control.

import { Toggle, Slider, Stack, Button, Select, SelectItem } from '@carbon/react'
import { usePreferences } from '../../shared/usePreferences'
import type { ClickGesture } from '../../shared/preferences'

const sliderLabel = (_value: number, label?: string) => label ?? ''

/** Open the head control window, or bring it to the front if it's already open. */
async function openHeadControl() {
  const { cameraWindowId } = await chrome.storage.local.get('cameraWindowId')
  if (typeof cameraWindowId === 'number') {
    try {
      await chrome.windows.update(cameraWindowId, { focused: true })
      return
    } catch {
      // It was closed — open a new one below.
    }
  }
  await chrome.windows.create({
    url: chrome.runtime.getURL('src/camera/index.html'),
    type: 'popup',
    width: 340,
    height: 430,
    left: 20,
    top: 80,
    focused: true,
  })
}

async function closeHeadControl() {
  const { cameraWindowId } = await chrome.storage.local.get('cameraWindowId')
  if (typeof cameraWindowId === 'number') {
    try {
      await chrome.windows.remove(cameraWindowId)
    } catch {
      // Already closed
    }
  }
}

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

  async function startHeadControl() {
    // Head control works best with the magnet on (big targets, no precise aim needed)
    if (!p.magnetEnabled) setPointer({ magnetEnabled: true })
    await openHeadControl()
  }

  return (
    <section style={{ padding: '16px' }}>
      <h2 className="cds--productive-heading-02" style={{ marginBottom: '8px' }}>
        Hands-Free
      </h2>

      <Stack gap={6}>
        {/* ── Head control (camera) ───────────────────────────── */}
        <div>
          <h3 className="cds--productive-heading-01" style={{ marginBottom: '4px' }}>
            Head control
          </h3>
          <p className="cds--body-short-01" style={{ marginBottom: '12px', color: '#525252' }}>
            Move the cursor by turning your head. Uses your webcam — video stays on this computer.
          </p>
          {c.enabled ? (
            <Button kind="danger--tertiary" size="sm" onClick={closeHeadControl}>
              Stop head control
            </Button>
          ) : (
            <Button kind="primary" size="sm" onClick={startHeadControl}>
              Start head control
            </Button>
          )}
        </div>

        <Select
          id="click-gesture-select"
          labelText="Click by"
          value={c.clickGesture}
          onChange={(e) => setCamera({ clickGesture: e.target.value as ClickGesture })}
        >
          <SelectItem value="mouth" text="Opening your mouth" />
          <SelectItem value="smile" text="Smiling" />
          <SelectItem value="brows" text="Raising your eyebrows" />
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

        {c.clickGesture !== 'none' && (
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

        {/* ── Pointer assist ──────────────────────────────────── */}
        <div>
          <h3 className="cds--productive-heading-01" style={{ marginBottom: '4px' }}>
            Easier clicking
          </h3>
          <p className="cds--body-short-01" style={{ color: '#525252' }}>
            Works with head control, a mouse, or your computer&apos;s built-in head or eye pointer.
          </p>
        </div>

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
              formatLabel={sliderLabel}
              hideTextInput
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
            )}
          </>
        )}

        <p className="cds--helper-text-01" style={{ color: '#525252' }}>
          Tips: look at the top or bottom edge of the screen to scroll. Close your eyes for
          2 seconds to pause. With Voice commands on, say <strong>&ldquo;click&rdquo;</strong>.
        </p>
      </Stack>
    </section>
  )
}
