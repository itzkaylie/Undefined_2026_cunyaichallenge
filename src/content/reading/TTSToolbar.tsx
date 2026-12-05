// TTS floating toolbar — React island injected into the page.
// Mounted into <div id="accessibob-tts-toolbar"> appended to document.body.
//
// Uses plain buttons with their own styles (not Carbon): Carbon's CSS only
// loads in the popup, and websites' own CSS would otherwise restyle these.

import { useState, type CSSProperties } from 'react'
import { speak, pause, resume, stop } from './tts'

type PlayState = 'stopped' | 'playing' | 'paused'

const FONT = '-apple-system, "Segoe UI", system-ui, sans-serif'

// `all: unset` first wipes any styles the website applies to buttons/labels.
const buttonStyle: CSSProperties = {
  all: 'unset',
  boxSizing: 'border-box',
  width: '36px',
  height: '36px',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '6px',
  background: 'rgba(255, 255, 255, 0.12)',
  color: '#ffffff',
  cursor: 'pointer',
}

const ICONS = {
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  stop: 'M6 6h12v12H6z',
}

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false" style={{ display: 'block' }}>
      <path d={ICONS[name]} fill="currentColor" />
    </svg>
  )
}

function ToolbarButton({ label, icon, onClick }: { label: string; icon: keyof typeof ICONS; onClick: () => void }) {
  const [focused, setFocused] = useState(false)
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{ ...buttonStyle, outline: focused ? '3px solid #FFC72C' : 'none', outlineOffset: '2px' }}
    >
      <Icon name={icon} />
    </button>
  )
}

export default function TTSToolbar() {
  const [state, setState] = useState<PlayState>('stopped')
  const [speed, setSpeed] = useState(1)

  function handlePlay() {
    if (state === 'paused') {
      resume()
    } else {
      speak(undefined, speed)
    }
    setState('playing')
  }

  function handlePause() {
    pause()
    setState('paused')
  }

  function handleStop() {
    stop()
    setState('stopped')
  }

  return (
    <div
      role="toolbar"
      aria-label="AccessiBob read aloud"
      style={{
        all: 'unset',
        boxSizing: 'border-box',
        position: 'fixed',
        bottom: '16px',
        left: '16px',
        zIndex: 2147483646,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: '#003B71',
        borderRadius: '8px',
        padding: '8px 12px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
        font: `600 13px/1.2 ${FONT}`,
        color: '#ffffff',
      }}
    >
      {state === 'playing' ? (
        <ToolbarButton label="Pause reading" icon="pause" onClick={handlePause} />
      ) : (
        <ToolbarButton label={state === 'paused' ? 'Resume reading' : 'Read page aloud'} icon="play" onClick={handlePlay} />
      )}
      <ToolbarButton label="Stop reading" icon="stop" onClick={handleStop} />

      <label
        style={{
          all: 'unset',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          marginLeft: '4px',
          font: `600 13px/1.2 ${FONT}`,
          color: '#ffffff',
        }}
      >
        Speed
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.25}
          value={speed}
          onChange={(e) => {
            const val = parseFloat(e.target.value)
            setSpeed(val)
            if (state === 'playing') {
              stop()
              speak(undefined, val)
            }
          }}
          style={{ width: '72px', margin: 0, accentColor: '#FFC72C' }}
          aria-label={`Reading speed ${speed}×`}
        />
        <span style={{ minWidth: '32px' }}>{speed}×</span>
      </label>
    </div>
  )
}
