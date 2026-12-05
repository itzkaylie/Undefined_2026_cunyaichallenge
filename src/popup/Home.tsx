// Home — the first screen of the popup (team design: Bob's framed window).
//
//   Bob · status · Start / Stop · Microphone + Camera envelopes
//
// Start turns on what the envelopes allow (voice = Microphone, head control =
// Camera). Stop turns everything off. Detailed settings ("More settings") are
// the original tabs.
//
// Art lives in public/ui/ (copied to the extension root as /ui/...).

import { useEffect, useState } from 'react'
import { usePreferences } from '../shared/usePreferences'

const CSS = `
.home { position: relative; width: 380px; aspect-ratio: 380 / 572; background: url(/ui/bigscreen.png) center / 100% 100% no-repeat; }
.home-close { position: absolute; left: 82.4%; top: 4.6%; width: 11.8%; height: 5.4%; border: 0; background: transparent; cursor: pointer; border-radius: 6px; }
.home-inner { position: absolute; left: 18.4%; right: 11.5%; top: 13.6%; bottom: 13.5%; display: flex; flex-direction: column; align-items: center; padding: 6px 8px 4px; }
.home-bob { width: 92px; height: auto; margin-top: 2px; }
.home-title { font: 700 28px/1.05 "Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", "Marker Felt", cursive; color: #0b2f6b; margin-top: 2px; letter-spacing: .3px; }
.home-status { display: flex; align-items: center; gap: 6px; font: 14px/1.3 -apple-system, "Segoe UI", system-ui, sans-serif; color: #4b5563; margin: 2px 0 6px; white-space: nowrap; text-align: center; }
.home-dot { width: 10px; height: 10px; border-radius: 50%; background: #6b7280; flex: none; }
.home-dot.on { background: #16a34a; box-shadow: 0 0 0 3px rgba(22,163,74,.2); }
.art-btn { position: relative; width: 178px; aspect-ratio: 420 / 147; border: 0; padding: 0; cursor: pointer; background: center / 100% 100% no-repeat;
  font: 700 21px "Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", "Marker Felt", cursive; display: flex; align-items: center; justify-content: center; gap: 8px; padding-top: 9%;
  transition: filter .15s, opacity .15s, transform .1s; }
.art-btn:active { transform: translateY(1px); }
.art-btn.go { background-image: url(/ui/go.png); color: #173d12; }
.art-btn.stop { background-image: url(/ui/stop.png); color: #4c0d0d; margin-top: 2px; }
.art-btn[aria-disabled="true"] { filter: grayscale(.85); opacity: .5; cursor: default; }
.art-btn.glow, .art-btn.glow[aria-disabled="true"] { filter: drop-shadow(0 0 6px #ffe066) drop-shadow(0 0 2px #ffd43b); opacity: 1; cursor: default; }
.art-btn:focus-visible, .env:focus-visible, .home-close:focus-visible, .home-more:focus-visible { outline: 3px solid #f59f00; outline-offset: 2px; border-radius: 8px; }
.env-row { display: flex; gap: 6px; margin-top: 6px; }
.env { position: relative; width: 120px; aspect-ratio: 320 / 256; border: 0; padding: 0; cursor: pointer; background: center / 100% 100% no-repeat; }
.env.cam { background-image: url(/ui/envelope.png); }
.env.mic { background-image: url(/ui/envelope-mic.png); }
.env-paper { position: absolute; left: 16%; right: 16%; top: 12%; display: flex; flex-direction: column; align-items: center; gap: 1px; }
.env-name { font: 700 13px "Chalkboard SE", "Comic Sans MS", "Comic Neue", "Segoe Print", cursive; color: #0b2f6b; }
.env-pill { display: flex; align-items: center; gap: 4px; background: #eef1f6; border-radius: 10px; padding: 1px 7px 1px 2px; font: 700 10px -apple-system, "Segoe UI", sans-serif; color: #475569; }
.env-knob { width: 12px; height: 12px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 1px #cbd5e1; }
.env[aria-checked="true"] .env-pill { background: #16a34a; color: #fff; flex-direction: row-reverse; padding: 1px 2px 1px 7px; }
.env-hint { font: 10px -apple-system, "Segoe UI", sans-serif; color: #374151; }
.home-caption { font: 12px -apple-system, "Segoe UI", sans-serif; color: #4b5563; text-align: center; margin-top: 4px; }
.home-more { margin-top: auto; border: 0; background: transparent; color: #0b2f6b; font: 600 12.5px -apple-system, "Segoe UI", sans-serif; text-decoration: underline; cursor: pointer; padding: 2px 6px; }
`

export default function Home({ onMoreSettings }: { onMoreSettings: () => void }) {
  const [prefs, updatePrefs] = usePreferences()
  const v = prefs.voice
  const c = prefs.camera
  const p = prefs.pointer
  const running = v.commandsEnabled || c.enabled

  // Which tools Start turns on (remembered between sessions)
  const [useMic, setUseMic] = useState(false)
  const [useCam, setUseCam] = useState(false)
  useEffect(() => {
    chrome.storage.local.get(['useMic', 'useCam'], (i) => {
      setUseMic(!!i.useMic)
      setUseCam(!!i.useCam)
    })
  }, [])
  // While running, the envelopes show what's actually on
  const micOn = running ? v.commandsEnabled : useMic
  const camOn = running ? c.enabled : useCam

  function apply(mic: boolean, cam: boolean) {
    if (cam && !c.enabled) chrome.storage.local.remove('headCenter') // learn "straight ahead" fresh
    updatePrefs({
      voice: { ...v, commandsEnabled: mic },
      camera: { ...c, enabled: cam },
      // Head control works best with the magnet on
      pointer: cam ? { ...p, magnetEnabled: true } : p,
    })
  }

  function start() {
    if (running) return
    // Nothing chosen yet: turn both on
    const mic = useMic || !useCam
    const cam = useCam || !useMic
    remember(mic, cam)
    if (cam) askCameraOnce()
    apply(mic, cam)
  }

  function stop() {
    if (!running) return
    updatePrefs({ voice: { ...v, commandsEnabled: false }, camera: { ...c, enabled: false } })
  }

  function remember(mic: boolean, cam: boolean) {
    setUseMic(mic)
    setUseCam(cam)
    chrome.storage.local.set({ useMic: mic, useCam: cam })
  }

  /** The camera needs a one-time permission for AccessiBob; open that window if it hasn't been given. */
  function askCameraOnce() {
    chrome.storage.local.get('cameraGrantedAt', (i) => {
      if (i.cameraGrantedAt) return
      const url = chrome.runtime.getURL('src/camera/index.html?grant=1')
      chrome.windows.create({ url, type: 'popup', width: 380, height: 260, focused: true })
    })
  }

  function toggleMic() {
    const next = !micOn
    remember(next, camOn)
    if (running) {
      if (!next && !camOn) stop()
      else apply(next, camOn)
    }
  }

  function toggleCam() {
    const next = !camOn
    remember(micOn, next)
    if (next) askCameraOnce()
    if (running) {
      if (!next && !micOn) stop()
      else apply(micOn, next)
    }
  }

  const doing = [micOn && 'listening', camOn && 'watching'].filter(Boolean).join(' & ')
  const status = running ? `On · ${doing}` : 'Off · press Start'

  return (
    <div className="home">
      <style>{CSS}</style>
      <button className="home-close" aria-label="Close" onClick={() => window.close()} />
      <div className="home-inner">
        <img className="home-bob" src="/ui/bob-large.png" alt="" />
        <h1 className="home-title">AccessiBob</h1>
        <p className="home-status" role="status">
          <span className={`home-dot${running ? ' on' : ''}`} aria-hidden="true" />
          {status}
        </p>

        <button
          className={`art-btn go${running ? ' glow' : ''}`}
          aria-disabled={running}
          onClick={start}
        >
          <span aria-hidden="true">▶</span> Start
        </button>
        <button
          className="art-btn stop"
          aria-disabled={!running}
          onClick={stop}
        >
          <span aria-hidden="true">■</span> Stop
        </button>

        <div className="env-row">
          <button className="env mic" role="switch" aria-checked={micOn} aria-label="Microphone: Bob listens to your voice" onClick={toggleMic}>
            <span className="env-paper">
              <span className="env-name">Microphone</span>
              <span className="env-pill"><span className="env-knob" />{micOn ? 'ON' : 'OFF'}</span>
              <span className="env-hint">{micOn ? 'Bob can listen' : 'Click to allow'}</span>
            </span>
          </button>
          <button className="env cam" role="switch" aria-checked={camOn} aria-label="Camera: Bob follows your head" onClick={toggleCam}>
            <span className="env-paper">
              <span className="env-name">Camera</span>
              <span className="env-pill"><span className="env-knob" />{camOn ? 'ON' : 'OFF'}</span>
              <span className="env-hint">{camOn ? 'Bob can see' : 'Click to allow'}</span>
            </span>
          </button>
        </div>
        <p className="home-caption">Turn these on so Bob can listen and see</p>
        <button className="home-more" onClick={onMoreSettings}>More settings ⚙</button>
      </div>
    </div>
  )
}
