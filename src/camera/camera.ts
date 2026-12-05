// AccessiBob head control window.
//
// Runs the webcam + MediaPipe Face Landmarker in an extension page (so Chrome
// asks for camera permission once, for AccessiBob, instead of on every site).
// Every frame it sends the head pointer position to the tab you're using; the
// content script there draws the cursor and clicks (see content/motor/cameraCursor.ts).
//
// Privacy: video never leaves this computer. Nothing is recorded or uploaded,
// and no one is identified — only head direction and expressions are measured.

import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { DEFAULT_PREFERENCES, type CameraPreferences } from '../shared/preferences'
import { getPreferences, setPreferences } from '../shared/storage'
import { headPose, HeadPointer, gestureScore, GestureTrigger, MultiBlinkTrigger, EyeCloser, faceOutline, drawFaceOutline } from './headMath'

// Three ways this page runs:
//  - EMBEDDED: as a small panel inside the website you're using (normal case).
//    Being part of the visible page means Chrome doesn't slow it down.
//  - GRANT: opened once as its own window, only to ask for camera permission.
//  - window: the older separate-window mode (still works as a fallback).
const EMBEDDED = window.top !== window
const GRANT = new URLSearchParams(location.search).has('grant')
if (EMBEDDED) document.body.classList.add('embedded')

const video = document.getElementById('video') as HTMLVideoElement
const overlay = document.getElementById('overlay') as HTMLCanvasElement
const overlayCtx = overlay.getContext('2d')
const statusEl = document.getElementById('status') as HTMLDivElement
const meterFill = document.getElementById('meter-fill') as HTMLDivElement
const meterMark = document.getElementById('meter-mark') as HTMLDivElement
const meterLabel = document.getElementById('meter-label') as HTMLDivElement
const recenterBtn = document.getElementById('recenter') as HTMLButtonElement
const pauseBtn = document.getElementById('pause') as HTMLButtonElement
const allowBtn = document.getElementById('allow') as HTMLButtonElement

let camPrefs: CameraPreferences = { ...DEFAULT_PREFERENCES.camera }
let landmarker: FaceLandmarker | null = null
const pointer = new HeadPointer()
const clickTrigger = new GestureTrigger(150, 700)
const blinkTrigger = new MultiBlinkTrigger(2)
const eyeCloser = new EyeCloser()
let holdUntil = 0 // the cursor holds still during blinks (blinking shifts the eye points)
let eyesRaisedSince: number | null = null
let gestureHoldSince: number | null = null
let frames = 0
let fps = 0
let fpsSince = 0
let paused = false
let eyesClosedSince: number | null = null
let pauseToggledAt = 0
let lastVideoTime = -1
let targetTabId: number | undefined

// Recent cursor positions, so a click lands where the cursor was when the
// gesture STARTED (opening your mouth can move your head a little).
const history: { t: number; x: number; y: number }[] = []

function positionAt(t: number): { x: number; y: number } {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].t <= t) return history[i]
  }
  return history[0] ?? { x: pointer.x, y: pointer.y }
}

const GESTURE_NAMES = { mouth: 'Open mouth', smile: 'Smile', brows: 'Raise eyebrows', blink2: 'Double blink', blink3: 'Triple blink', none: 'None (dwell only)' }

function setStatus(text: string, warn = false): void {
  statusEl.textContent = text
  statusEl.classList.toggle('warn', warn)
}

// ─── Which tab to control ───────────────────────────────────────────────────
// The active tab of the last-focused normal browser window (not this window).

/** When embedded, messages go to the tab this panel lives in. */
async function ownTabId(): Promise<number | undefined> {
  try {
    const tab = await chrome.tabs.getCurrent()
    if (tab?.id !== undefined) return tab.id
  } catch {
    // not available in this context — ask the background script instead
  }
  try {
    const id = await chrome.runtime.sendMessage({ type: 'accessibob-whoami' })
    return typeof id === 'number' ? id : undefined
  } catch {
    return undefined
  }
}

async function refreshTargetTab(): Promise<void> {
  try {
    const win = await chrome.windows.getLastFocused({ populate: true, windowTypes: ['normal'] })
    targetTabId = win.tabs?.find((t) => t.active)?.id
  } catch {
    targetTabId = undefined
  }
}

function send(message: Record<string, unknown>): void {
  if (targetTabId === undefined) return
  // Let the page warn the user if Chrome has hidden this window (tracking may slow down)
  if (message.type === 'accessibob-head') {
    message.windowHidden = !EMBEDDED && document.visibilityState === 'hidden'
    message.embedded = EMBEDDED
  }
  // Pages Chrome protects (chrome://, the Web Store) have no content script — ignore.
  chrome.tabs.sendMessage(targetTabId, message).catch(() => {})
}

// ─── Setup ──────────────────────────────────────────────────────────────────

async function createLandmarker(): Promise<FaceLandmarker> {
  // Model + WASM files are bundled with the extension (Manifest V3 doesn't allow
  // loading code from the internet). `npm install` copies them into public/mediapipe.
  const fileset = await FilesetResolver.forVisionTasks(chrome.runtime.getURL('mediapipe/wasm'))
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: {
      modelAssetPath: chrome.runtime.getURL('mediapipe/face_landmarker.task'),
      delegate,
    },
    runningMode: 'VIDEO' as const,
    numFaces: 1,
    outputFaceBlendshapes: true,
  })
  try {
    return await FaceLandmarker.createFromOptions(fileset, options('GPU'))
  } catch {
    return await FaceLandmarker.createFromOptions(fileset, options('CPU'))
  }
}

/** Opened once just to ask for camera permission, then closes itself. */
async function grantOnly(): Promise<void> {
  setStatus('Click “Allow” when Chrome asks to use your camera…')
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
    stream.getTracks().forEach((t) => t.stop())
    await chrome.storage.local.set({ cameraGrantedAt: Date.now() })
    setStatus('Camera allowed ✓ — head control will start on your page.')
    window.setTimeout(() => window.close(), 1200)
  } catch {
    setStatus('Camera was not allowed. Click the camera icon in the address bar to allow it.', true)
  }
}

function openGrantWindow(): void {
  const url = chrome.runtime.getURL('src/camera/index.html?grant=1')
  chrome.windows.create({ url, type: 'popup', width: 380, height: 260, focused: true }).catch(() => {
    window.open(url, '_blank')
  })
}
allowBtn?.addEventListener('click', openGrantWindow)

async function start(): Promise<void> {
  if (GRANT) return grantOnly()
  const prefs = await getPreferences()
  camPrefs = { ...DEFAULT_PREFERENCES.camera, ...prefs.camera }
  updateMeterLabel()
  applyTrackingPrefs()

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    })
    video.srcObject = stream
    await video.play()
  } catch (err) {
    const name = (err as DOMException)?.name
    if (EMBEDDED) {
      // Usually: the extension hasn't been given the camera yet (one-time step),
      // or this website doesn't allow cameras in embedded frames.
      setStatus(
        name === 'NotAllowedError'
          ? 'Camera not allowed yet. Click “Allow camera” (one time only).'
          : 'No camera found, or this website blocks cameras.',
        true
      )
      if (allowBtn) allowBtn.hidden = false
    } else {
      setStatus('Camera blocked. Click the camera icon in the address bar and allow it, then reopen.', true)
    }
    return
  }

  setStatus('Loading face tracking…')
  try {
    landmarker = await createLandmarker()
  } catch (err) {
    console.error('AccessiBob: could not load MediaPipe', err)
    setStatus('Face tracking files missing. Run "npm install" and rebuild.', true)
    return
  }

  setStatus('Look at the screen — calibrating…')
  if (EMBEDDED) {
    targetTabId = await ownTabId()
  } else {
    // Separate-window mode: remember this window, follow the active tab
    const win = await chrome.windows.getCurrent()
    chrome.storage.local.set({ cameraWindowId: win.id })
    await setPreferences({ camera: { ...camPrefs, enabled: true } })
    await refreshTargetTab()
    window.setInterval(refreshTargetTab, 400)
  }
  startClock()
}

// ─── Main loop ──────────────────────────────────────────────────────────────

/** Run the tracker ~30 times a second, using a worker clock Chrome won't slow down. */
function startClock(): void {
  try {
    const clock = new Worker(new URL('./clock.worker.ts', import.meta.url), { type: 'module' })
    clock.onmessage = () => tick()
    clock.postMessage(33)
  } catch (err) {
    // Fallback: normal timer (may be slowed if this window is hidden)
    console.warn('AccessiBob: worker clock unavailable, using setInterval', err)
    window.setInterval(tick, 33)
  }
}

function tick(): void {
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return
  lastVideoTime = video.currentTime

  const now = performance.now()
  frames++
  if (now - fpsSince > 1000) {
    fps = frames
    frames = 0
    fpsSince = now
  }
  const result = landmarker.detectForVideo(video, now)
  const landmarks = result.faceLandmarks?.[0]
  const blend = result.faceBlendshapes?.[0]?.categories ?? []

  if (!landmarks) {
    setStatus('No face found — face the camera, with light in front of you', true)
    overlayCtx?.clearRect(0, 0, overlay.width, overlay.height)
    send({ type: 'accessibob-head', active: true, noFace: true, x: pointer.x, y: pointer.y })
    return
  }

  // Face outline: drawn on the preview here, and sent to the page's corner widget
  const face = faceOutline(landmarks)
  if (overlayCtx) {
    overlay.width = video.videoWidth
    overlay.height = video.videoHeight
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height)
    // The <video> is mirrored with CSS, so draw unmirrored here and mirror the canvas the same way
    drawFaceOutline(overlayCtx, face, overlay.width, overlay.height, { mirror: false, lineWidth: 3 })
  }

  // Eyes: 0 = this person's normal open eyes, 1 = closed (learned, two signals)
  const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3
  const eyes = eyeCloser.update(landmarks, blend, aspect)

  // Blinking shifts the eye points the tracker uses, so hold the cursor still
  // during short closures. (Longer half-closed eyes = squinting: don't hold.)
  if (eyes > 0.35) {
    eyesRaisedSince ??= now
    const longest = blinkTrigger.longestBlink
    if (now - eyesRaisedSince < longest) holdUntil = Math.min(now + 150, eyesRaisedSince + longest + 150)
  } else {
    eyesRaisedSince = null
  }

  // Pause / resume: close both eyes (clearly) for 2 seconds
  if (eyes > 0.75) {
    eyesClosedSince ??= now
    if (now - eyesClosedSince > 2000 && now - pauseToggledAt > 2500) {
      togglePause()
      pauseToggledAt = now
    }
  } else {
    eyesClosedSince = null
  }

  if (paused) {
    send({ type: 'accessibob-head', active: true, paused: true, x: pointer.x, y: pointer.y, face })
    return
  }

  // Click gesture
  const gesture = camPrefs.clickGesture
  let threshold = camPrefs.mouthThreshold
  let clicked = false
  let score = 0
  let onset: number | null = null
  if (gesture === 'blink2' || gesture === 'blink3') {
    // Meter shows how closed the eyes are; crossing the middle = a blink
    blinkTrigger.setCount(gesture === 'blink3' ? 3 : 2)
    clicked = blinkTrigger.update(eyes, now, 0.5, 0.3)
    score = eyes
    threshold = 0.5
    onset = blinkTrigger.onsetTime
    // Feedback so the user can see what was detected
    if (blinkTrigger.event === 'blink' && !clicked) {
      send({ type: 'accessibob-feedback', text: `Blink ${blinkTrigger.blinks.length} of ${blinkTrigger.count}…` })
    } else if (blinkTrigger.event === 'slow') {
      send({ type: 'accessibob-feedback', text: 'Too slow — blink quicker' })
    }
  } else if (gesture !== 'none') {
    score = gestureScore(blend, gesture)
    clicked = clickTrigger.update(score, threshold, now)
    onset = clickTrigger.onsetTime
    // Opening your mouth (or smiling / raising eyebrows) moves your face a little,
    // so hold the cursor still while the gesture happens. Capped at 1.2 s so
    // talking can't freeze the cursor for long.
    if (score > threshold * 0.5) {
      gestureHoldSince ??= now
      if (now - gestureHoldSince < 1200) holdUntil = Math.max(holdUntil, now + 200)
    } else {
      gestureHoldSince = null
    }
  }
  meterFill.style.width = `${Math.round(score * 100)}%`

  // Cursor (held still during blinks)
  const pose = headPose(landmarks, aspect)
  if (pose && (now >= holdUntil || !pointer.calibrated)) {
    const pos = pointer.update(pose, camPrefs.cursorSensitivity, now)
    if (!pos) setStatus('Look at the screen — calibrating…')
    else {
      history.push({ t: now, x: pos.x, y: pos.y })
      while (history.length && now - history[0].t > 6000) history.shift() // long enough for slow triple blinks
    }
  }
  if (pointer.calibrated) {
    if (fps && fps < 20) setStatus(`Tracking, but slow (${fps} fps) — close other apps or plug in`, true)
    else setStatus(`Tracking ✓  Click: ${GESTURE_NAMES[gesture]}`)
    send({ type: 'accessibob-head', active: true, paused: false, x: pointer.x, y: pointer.y, face, gesture: score, threshold, fps })
  } else {
    send({ type: 'accessibob-head', active: true, calibrating: true, x: 0.5, y: 0.5, face })
  }
  if (clicked) {
    // Click where the cursor was just before the gesture began
    const at = positionAt((onset ?? now) - 80)
    send({ type: 'accessibob-click', x: at.x, y: at.y })
  }
}

// ─── Controls ───────────────────────────────────────────────────────────────

function togglePause(): void {
  paused = !paused
  blinkTrigger.suppress() // opening your eyes after the pause gesture isn't a click
  pauseBtn.textContent = paused ? 'Resume' : 'Pause'
  if (paused) {
    setStatus('Paused — close your eyes for 2 seconds to resume', true)
  } else {
    pointer.recenter() // re-calibrate when coming back
    history.length = 0
  }
}

function applyTrackingPrefs(): void {
  pointer.setSteadiness(camPrefs.steadiness ?? 2)
  blinkTrigger.setPace(camPrefs.blinkPace ?? 2)
}

function updateMeterLabel(): void {
  meterLabel.textContent = `Click gesture: ${GESTURE_NAMES[camPrefs.clickGesture]}`
  // For blinks the meter shows how closed your eyes are; the mark is the blink line
  meterMark.style.left = camPrefs.clickGesture.startsWith('blink') ? '50%' : `${Math.round(camPrefs.mouthThreshold * 100)}%`
}

recenterBtn.addEventListener('click', () => {
  pointer.recenter()
  history.length = 0
})
pauseBtn.addEventListener('click', togglePause)

// Settings changed in the popup (gesture, sensitivity) — apply live
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.camera?.newValue) {
    camPrefs = { ...camPrefs, ...changes.camera.newValue, enabled: true }
    updateMeterLabel()
    applyTrackingPrefs()
  }
})

// Closing this window turns head control off
window.addEventListener('pagehide', () => {
  send({ type: 'accessibob-head', active: false })
  if (EMBEDDED || GRANT) return
  chrome.storage.local.remove('cameraWindowId')
  setPreferences({ camera: { ...camPrefs, enabled: false } })
})

start()
