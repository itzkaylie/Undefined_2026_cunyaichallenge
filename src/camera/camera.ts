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
import { headPose, HeadPointer, gestureScore, GestureTrigger, faceOutline, drawFaceOutline } from './headMath'

const video = document.getElementById('video') as HTMLVideoElement
const overlay = document.getElementById('overlay') as HTMLCanvasElement
const overlayCtx = overlay.getContext('2d')
const statusEl = document.getElementById('status') as HTMLDivElement
const meterFill = document.getElementById('meter-fill') as HTMLDivElement
const meterMark = document.getElementById('meter-mark') as HTMLDivElement
const meterLabel = document.getElementById('meter-label') as HTMLDivElement
const recenterBtn = document.getElementById('recenter') as HTMLButtonElement
const pauseBtn = document.getElementById('pause') as HTMLButtonElement

let camPrefs: CameraPreferences = { ...DEFAULT_PREFERENCES.camera }
let landmarker: FaceLandmarker | null = null
const pointer = new HeadPointer()
const clickTrigger = new GestureTrigger(150, 700)
let paused = false
let eyesClosedSince: number | null = null
let pauseToggledAt = 0
let lastVideoTime = -1
let targetTabId: number | undefined

const GESTURE_NAMES = { mouth: 'Open mouth', smile: 'Smile', brows: 'Raise eyebrows', none: 'None (dwell only)' }

function setStatus(text: string, warn = false): void {
  statusEl.textContent = text
  statusEl.classList.toggle('warn', warn)
}

// ─── Which tab to control ───────────────────────────────────────────────────
// The active tab of the last-focused normal browser window (not this window).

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

async function start(): Promise<void> {
  const prefs = await getPreferences()
  camPrefs = { ...DEFAULT_PREFERENCES.camera, ...prefs.camera }
  updateMeterLabel()

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    })
    video.srcObject = stream
    await video.play()
  } catch {
    setStatus('Camera blocked. Click the camera icon in the address bar and allow it, then reopen.', true)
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

  // Remember this window so the popup can focus or close it.
  const win = await chrome.windows.getCurrent()
  chrome.storage.local.set({ cameraWindowId: win.id })
  await setPreferences({ camera: { ...camPrefs, enabled: true } })

  setStatus('Look at the screen — calibrating…')
  await refreshTargetTab()
  window.setInterval(refreshTargetTab, 400)
  loop()
}

// ─── Main loop ──────────────────────────────────────────────────────────────

function loop(): void {
  // setTimeout instead of requestAnimationFrame: rAF stops when the window
  // isn't focused, and the user is focused on the browser tab, not this window.
  window.setTimeout(loop, 33)
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) return
  lastVideoTime = video.currentTime

  const now = performance.now()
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

  // Pause / resume: close both eyes for 2 seconds
  const eyes = gestureScore(blend, 'eyesClosed')
  if (eyes > 0.5) {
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
  const threshold = camPrefs.mouthThreshold
  let clicked = false
  let score = 0
  if (gesture !== 'none') {
    score = gestureScore(blend, gesture)
    meterFill.style.width = `${Math.round(score * 100)}%`
    clicked = clickTrigger.update(score, threshold, now)
  }

  // Cursor — frozen while a click gesture is starting so it doesn't drift
  const pose = headPose(landmarks)
  if (pose && !clickTrigger.starting) {
    const pos = pointer.update(pose, camPrefs.cursorSensitivity)
    if (!pos) setStatus('Look at the screen — calibrating…')
  }
  if (pointer.calibrated) {
    setStatus(`Tracking ✓  Click: ${GESTURE_NAMES[gesture]}`)
    send({ type: 'accessibob-head', active: true, paused: false, x: pointer.x, y: pointer.y, face, gesture: score, threshold })
  } else {
    send({ type: 'accessibob-head', active: true, calibrating: true, x: 0.5, y: 0.5, face })
  }
  if (clicked) send({ type: 'accessibob-click' })
}

// ─── Controls ───────────────────────────────────────────────────────────────

function togglePause(): void {
  paused = !paused
  pauseBtn.textContent = paused ? 'Resume' : 'Pause'
  if (paused) {
    setStatus('Paused — close your eyes for 2 seconds to resume', true)
  } else {
    pointer.recenter() // re-calibrate when coming back
  }
}

function updateMeterLabel(): void {
  meterLabel.textContent = `Click gesture: ${GESTURE_NAMES[camPrefs.clickGesture]}`
  meterMark.style.left = `${Math.round(camPrefs.mouthThreshold * 100)}%`
}

recenterBtn.addEventListener('click', () => pointer.recenter())
pauseBtn.addEventListener('click', togglePause)

// Settings changed in the popup (gesture, sensitivity) — apply live
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.camera?.newValue) {
    camPrefs = { ...camPrefs, ...changes.camera.newValue, enabled: true }
    updateMeterLabel()
  }
})

// Closing this window turns head control off
window.addEventListener('pagehide', () => {
  send({ type: 'accessibob-head', active: false })
  chrome.storage.local.remove('cameraWindowId')
  setPreferences({ camera: { ...camPrefs, enabled: false } })
})

start()
