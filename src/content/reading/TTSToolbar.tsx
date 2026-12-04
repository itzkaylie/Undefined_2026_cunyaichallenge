// TTS floating toolbar — React island injected into the page.
// Mounted into <div id="accessibob-tts-toolbar"> appended to document.body.

import { useState } from 'react'
import { IconButton } from '@carbon/react'
import { PlayFilled, PauseFilled, StopFilled } from '@carbon/icons-react'
import { speak, pause, resume, stop } from './tts'

type PlayState = 'stopped' | 'playing' | 'paused'

export default function TTSToolbar() {
  const [state, setState] = useState<PlayState>('stopped')
  const [speed, setSpeed] = useState(1)

  function handlePlay() {
    if (state === 'paused') {
      resume()
      setState('playing')
    } else {
      speak(undefined, speed)
      setState('playing')
    }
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
      style={{
        position: 'fixed',
        bottom: '16px',
        left: '16px',
        zIndex: '2147483646',
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        background: '#003B71',
        borderRadius: '8px',
        padding: '8px 12px',
        pointerEvents: 'auto',
        boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
      }}
    >
      {state === 'playing' ? (
        <IconButton
          label="Pause"
          kind="ghost"
          size="sm"
          onClick={handlePause}
          style={{ color: '#fff' }}
        >
          <PauseFilled />
        </IconButton>
      ) : (
        <IconButton
          label="Play"
          kind="ghost"
          size="sm"
          onClick={handlePlay}
          style={{ color: '#fff' }}
        >
          <PlayFilled />
        </IconButton>
      )}

      <IconButton
        label="Stop"
        kind="ghost"
        size="sm"
        onClick={handleStop}
        style={{ color: '#fff' }}
      >
        <StopFilled />
      </IconButton>

      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          color: '#fff',
          fontSize: '12px',
          marginLeft: '4px',
        }}
      >
        Speed
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.25}
          value={speed}
          onChange={e => {
            const val = parseFloat(e.target.value)
            setSpeed(val)
            if (state === 'playing') {
              stop()
              speak(undefined, val)
            }
          }}
          style={{ width: '72px', accentColor: '#FFC72C' }}
          aria-label={`Speed ${speed}×`}
        />
        <span style={{ minWidth: '28px' }}>{speed}×</span>
      </label>
    </div>
  )
}
