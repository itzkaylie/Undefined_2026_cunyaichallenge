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
import { headPose, HeadPointer, gestureScore, GestureTrigger, MultiBlinkTrigger, EyeCloser, BrowRaiser, faceOutline, drawFaceOutline } from './headMath'

// Four ways this page runs:
//  - OFFSCREEN (normal case): a hidden extension page that stays open while head
//    control is on, so the camera and tracking keep running when you change
//    pages. Each website shows a small panel and talks to it over a private port.
//  - EMBEDDED (fallback): a small panel inside the website you're using. Restarts
//    on every page, so it's used only if the hidden page turns out to be slow.
//  - GRANT: opened once as its own window, only to ask for camera permission.
//  - window: the older separate-window mode.
const OFFSCREEN = new URLSearchParams(location.search).has('offscreen')
const EMBEDDED = !OFFSCREEN && window.top !== window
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
const browRaiser = new BrowRaiser()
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

// Raw head direction every frame (even while the cursor is held still during a
// gesture), to tell a deliberate click from eyebrows rising as you look around.
const poseHistory: { t: number; dx: number; dy: number }[] = []

/** How far the head moved (in screen widths) from just before `since` until now. */
function headMovedSince(since: number): number {
  const gain = 2.5 * camPrefs.cursorSensitivity
  const first = poseHistory.find((p) => p.t >= since - 150)
  if (!first) return 0
  let most = 0
  for (const p of poseHistory) {
    if (p.t < first.t) continue
    most = Math.max(most, Math.hypot((p.dx - first.dx) * gain, (p.dy - first.dy) * gain * 1.6))
  }
  return most
}

function positionAt(t: number): { x: number; y: number } {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].t <= t) return history[i]
  }
  return history[0] ?? { x: pointer.x, y: pointer.y }
}

// ─── Remembering "straight ahead" across pages ───────────────────────────────
// Each new page starts a new camera panel. If it re-learned "straight ahead"
// then, it would learn whatever way your head was turned to click the link,
// and the cursor would be off-centre on the next page. So the centre is saved
// and reused. It's learned again only when head control is turned on, when you
// press Re-center, or after 30 minutes without head control (you may have moved).

const CENTER_KEY = 'headCenter'
const CENTER_MAX_AGE = 30 * 60 * 1000
let centerSaved = false
let centerTouched = 0

async function loadCenter(): Promise<void> {
  if (OFFSCREEN) return // the hidden page keeps running across pages: nothing to restore
  try {
    const { headCenter } = (await chrome.storage.local.get(CENTER_KEY)) as {
      headCenter?: { dx: number; dy: number; at: number }
    }
    if (headCenter && Date.now() - headCenter.at < CENTER_MAX_AGE) {
      pointer.setCenter(headCenter)
      centerSaved = true
      console.info('[AccessiBob] using your saved "straight ahead" from the last page')
    }
  } catch {
    // no saved centre: calibrate as usual
  }
}

/** Save the centre once it's learned, then refresh its time now and then while in use. */
function keepCenter(now: number): void {
  const c = pointer.getCenter()
  if (!c || OFFSCREEN) return
  if (!centerSaved || now - centerTouched > 60000) {
    centerSaved = true
    centerTouched = now
    Promise.resolve(chrome.storage.local.set({ [CENTER_KEY]: { ...c, at: Date.now() } })).catch(() => {})
  }
}

/** Forget the saved centre and learn it again from the next few frames. */
function relearnCenter(): void {
  pointer.recenter()
  centerSaved = false
  if (!OFFSCREEN) Promise.resolve(chrome.storage.local.remove(CENTER_KEY)).catch(() => {})
}

const GESTURE_NAMES = { mouth: 'Open mouth', smile: 'Smile', brows: 'Raise eyebrows', blink2: 'Double blink', blink3: 'Triple blink', none: 'None (dwell only)' }

let lastStatus = { text: '', warn: false, needsPermission: false }

function setStatus(text: string, warn = false, needsPermission = false, force = false): void {
  const changed = text !== lastStatus.text
  lastStatus = { text, warn, needsPermission }
  statusEl.textContent = text
  statusEl.classList.toggle('warn', warn)
  // The hidden page has no screen of its own: tell the page's panel
  if (OFFSCREEN && (changed || force)) sendToPage({ type: 'accessibob-status', ...lastStatus, gestureName: GESTURE_NAMES[camPrefs.clickGesture], paused })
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

// ─── Hidden-page mode: talking to the tab you're looking at ─────────────────
// Each visible tab with head control on connects a port named "accessibob-head".
// Positions go to the most recently connected one (the tab you switched to).
let pagePorts: chrome.runtime.Port[] = []

function sendToPage(message: Record<string, unknown>): void {
  const p = pagePorts[pagePorts.length - 1]
  if (!p) return
  try {
    p.postMessage(message)
  } catch {
    pagePorts = pagePorts.filter((x) => x !== p) // that tab went away
  }
}

// ─── Camera preview for the panel ───────────────────────────────────────────
// The panel shows your face through a small AccessiBob page (preview.html) that
// connects here. We send it a small JPEG about 15 times a second, plus the outline.

let previewPorts: chrome.runtime.Port[] = []
let previewCanvas: OffscreenCanvas | null = null
let previewBusy = false
let lastPreviewAt = 0
let lastFace: Record<string, number[]> | null = null

function capturePreview(source: CanvasImageSource, w: number, h: number): void {
  if (!previewPorts.length || previewBusy || !w || !h) return
  const now = performance.now()
  if (now - lastPreviewAt < 80) return // ~12 per second: leaves more power for tracking
  lastPreviewAt = now
  previewBusy = true
  const W = 400 // sharper than before (480 made Chrome's encoder much slower)
  const H = Math.round((W * h) / w)
  previewCanvas ??= new OffscreenCanvas(W, H)
  if (previewCanvas.width !== W) previewCanvas.width = W
  if (previewCanvas.height !== H) previewCanvas.height = H
  previewCanvas.getContext('2d')?.drawImage(source, 0, 0, W, H) // copied now; the frame can be released
  const face = lastFace
  previewCanvas
    .convertToBlob({ type: 'image/jpeg', quality: 0.8 })
    .then((blob) => new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(r.result as string)
      r.onerror = rej
      r.readAsDataURL(blob)
    }))
    .then((jpeg) => {
      for (const p of previewPorts) {
        try { p.postMessage({ type: 'preview', jpeg, face }) } catch { /* that tab went away */ }
      }
    })
    .catch(() => {})
    .finally(() => { previewBusy = false })
}

if (OFFSCREEN) {
  chrome.runtime.onConnect.addListener((p) => {
    if (p.name === 'accessibob-preview') {
      previewPorts.push(p)
      p.onDisconnect.addListener(() => { previewPorts = previewPorts.filter((x) => x !== p) })
      return
    }
    if (p.name !== 'accessibob-head') return
    pagePorts = pagePorts.filter((x) => x !== p).concat(p)
    p.onDisconnect.addListener(() => { pagePorts = pagePorts.filter((x) => x !== p) })
    p.onMessage.addListener((m: { cmd?: string }) => {
      if (m?.cmd === 'recenter') recenter()
      else if (m?.cmd === 'pause') togglePause()
    })
    // A new page: tell it what's going on right away
    p.postMessage({ type: 'accessibob-status', ...lastStatus, gestureName: GESTURE_NAMES[camPrefs.clickGesture], paused })
  })
}

// Fast path: when the panel is embedded in the page, the page hands us a
// private MessagePort. Positions then go straight to the page (same tab, no trip
// through Chrome's extension messaging), and the page's own scripts can't see them.
let port: MessagePort | null = null
window.addEventListener('message', (e) => {
  if (!port && e.source === window.parent && e.data?.type === 'accessibob-port' && e.ports[0]) {
    port = e.ports[0]
    console.info('[AccessiBob] camera panel: direct connection to the page')
  }
})

function send(message: Record<string, unknown>): void {
  if (OFFSCREEN) {
    if (message.type === 'accessibob-head') {
      message.embedded = false // the page draws its own small panel
      message.status = lastStatus.text
      message.warn = lastStatus.warn
      message.paused ??= paused
      message.gestureName = GESTURE_NAMES[camPrefs.clickGesture]
      // The panel's preview gets the outline with its picture; positions don't need it
      delete message.face
    }
    sendToPage(message)
    return
  }
  if (port) {
    if (message.type === 'accessibob-head') {
      message.embedded = true
      delete message.face // the panel shows your face itself; no need to send it every frame
    }
    port.postMessage(message)
    return
  }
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
  // The hidden page can only use Chrome's messaging, so it asks the background for settings
  const camera = OFFSCREEN
    ? ((await chrome.runtime.sendMessage({ type: 'accessibob-camera-prefs' }).catch(() => null)) as Partial<CameraPreferences> | null)
    : (await getPreferences()).camera
  camPrefs = { ...DEFAULT_PREFERENCES.camera, ...camera }
  updateMeterLabel()
  applyTrackingPrefs()

  setStatus('Starting camera…')
  // The hidden page can't show Chrome's "allow camera?" question. If the camera
  // was never allowed, the request may just wait: after 5 s, offer the Allow button.
  const askTimer = OFFSCREEN
    ? window.setTimeout(() => setStatus('Camera not allowed yet. Click “Allow camera” (one time only).', true, true), 5000)
    : undefined
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
      audio: false,
    })
    window.clearTimeout(askTimer)
    if (lastStatus.needsPermission) setStatus('Starting camera…') // allowed after all
    // The hidden page reads camera frames directly (a hidden <video> may be paused by Chrome)
    if (!(OFFSCREEN && canReadFrames())) {
      video.srcObject = stream
      await video.play()
    }
  } catch (err) {
    window.clearTimeout(askTimer)
    const name = (err as DOMException)?.name
    if (OFFSCREEN) {
      setStatus(
        name === 'NotAllowedError' ? 'Camera not allowed yet. Click “Allow camera” (one time only).' : 'No camera found.',
        true,
        name === 'NotAllowedError'
      )
      return
    }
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
  await loadCenter()
  if (OFFSCREEN) {
    if (canReadFrames()) {
      void readFrames(stream.getVideoTracks()[0])
    } else {
      startClock()
    }
    watchSpeed()
    return
  }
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
  // Embedded in a visible page: run once per new camera frame. No timer, so no
  // backlog of ticks can build up when a frame takes longer than usual.
  type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number }
  const v = video as FrameVideo
  if (EMBEDDED && typeof v.requestVideoFrameCallback === 'function') {
    const loop = () => {
      tick()
      v.requestVideoFrameCallback!(loop)
    }
    v.requestVideoFrameCallback(loop)
    return
  }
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
  processFrame(video, video.videoWidth, video.videoHeight)
  if (OFFSCREEN) capturePreview(video, video.videoWidth, video.videoHeight)
}

// ─── Reading camera frames directly (hidden-page mode) ──────────────────────

type FrameLike = { displayWidth: number; displayHeight: number; close(): void }
type TrackProcessor = new (init: { track: MediaStreamTrack; maxBufferSize?: number }) => {
  readable: ReadableStream<FrameLike>
}

function canReadFrames(): boolean {
  return typeof (window as unknown as { MediaStreamTrackProcessor?: unknown }).MediaStreamTrackProcessor === 'function'
}

let frameCanvas: OffscreenCanvas | null = null

/** Every new camera frame, as it arrives. maxBufferSize 1 = always the newest frame, never a backlog. */
async function readFrames(track: MediaStreamTrack): Promise<void> {
  const Processor = (window as unknown as { MediaStreamTrackProcessor: TrackProcessor }).MediaStreamTrackProcessor
  const reader = new Processor({ track, maxBufferSize: 1 }).readable.getReader()
  for (;;) {
    const { value: frame, done } = await reader.read()
    if (done || !frame) break
    try {
      if (landmarker) {
        const w = frame.displayWidth, h = frame.displayHeight
        if (!frameCanvas) {
          try {
            processFrame(frame as unknown as TexImageSource, w, h)
            capturePreview(frame as unknown as CanvasImageSource, w, h)
            continue
          } catch (err) {
            // Some MediaPipe builds can't read camera frames directly: copy to a canvas instead
            console.info('[AccessiBob] reading frames through a canvas', err)
            frameCanvas = new OffscreenCanvas(w, h)
          }
        }
        if (frameCanvas.width !== w) frameCanvas.width = w
        if (frameCanvas.height !== h) frameCanvas.height = h
        frameCanvas.getContext('2d')?.drawImage(frame as unknown as CanvasImageSource, 0, 0)
        processFrame(frameCanvas, w, h)
        capturePreview(frameCanvas, w, h)
      }
    } finally {
      frame.close()
    }
  }
}

/** If the hidden page is too slow on this computer, go back to the panel in the page. */
function watchSpeed(): void {
  let slowSeconds = 0
  window.setTimeout(() => {
    window.setInterval(() => {
      slowSeconds = fps > 0 && fps < 12 ? slowSeconds + 1 : 0
      if (slowSeconds >= 5) {
        console.warn(`[AccessiBob] hidden camera page is slow (${fps} fps): switching to the on-page panel`)
        chrome.runtime.sendMessage({ type: 'accessibob-camera-slow', fps }).catch(() => {})
        slowSeconds = -1000 // only once
      }
    }, 1000)
  }, 6000) // give it a few seconds to warm up
}

function processFrame(source: TexImageSource, width: number, height: number): void {
  if (!landmarker) return
  const now = performance.now()
  frames++
  if (now - fpsSince > 1000) {
    fps = frames
    frames = 0
    fpsSince = now
  }
  const result = landmarker.detectForVideo(source, now)
  const landmarks = result.faceLandmarks?.[0]
  const blend = result.faceBlendshapes?.[0]?.categories ?? []

  if (!landmarks) {
    lastFace = null // the preview shows just the camera picture
    setStatus('No face found — face the camera, with light in front of you', true)
    overlayCtx?.clearRect(0, 0, overlay.width, overlay.height)
    send({ type: 'accessibob-head', active: true, noFace: true, x: pointer.x, y: pointer.y })
    return
  }

  // Face outline: drawn on the preview here, and sent to the page's corner widget
  const face = faceOutline(landmarks)
  lastFace = face
  if (overlayCtx && !OFFSCREEN) {
    // Resizing a canvas reallocates it, so only do it when the size changes
    if (overlay.width !== width) overlay.width = width
    if (overlay.height !== height) overlay.height = height
    overlayCtx.clearRect(0, 0, overlay.width, overlay.height)
    // The <video> is mirrored with CSS, so draw unmirrored here and mirror the canvas the same way
    drawFaceOutline(overlayCtx, face, overlay.width, overlay.height, { mirror: false, lineWidth: 3 })
  }

  // Eyes: 0 = this person's normal open eyes, 1 = closed (learned, two signals)
  const aspect = width && height ? width / height : 4 / 3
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
    // Eyebrows: measured against YOUR resting brows (learned in the first second)
    score = gesture === 'brows' ? browRaiser.update(landmarks, blend, aspect) : gestureScore(blend, gesture)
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
  if (pose) {
    poseHistory.push({ t: now, dx: pose.dx, dy: pose.dy })
    while (poseHistory.length && now - poseHistory[0].t > 3000) poseHistory.shift()
  }
  if (pose && (now >= holdUntil || !pointer.calibrated)) {
    const pos = pointer.update(pose, camPrefs.cursorSensitivity, now)
    if (!pos) setStatus('Look at the screen — calibrating…')
    else {
      history.push({ t: now, x: pos.x, y: pos.y })
      while (history.length && now - history[0].t > 6000) history.shift() // long enough for slow triple blinks
    }
  }
  if (pointer.calibrated) {
    keepCenter(now)
    if (fps && fps < 20) setStatus(`Tracking, but slow (${fps} fps) — close other apps or plug in`, true)
    else setStatus(`Tracking ✓  Click: ${GESTURE_NAMES[gesture]}`)
    send({ type: 'accessibob-head', active: true, paused: false, x: pointer.x, y: pointer.y, face, gesture: score, threshold, fps })
  } else {
    send({ type: 'accessibob-head', active: true, calibrating: true, x: 0.5, y: 0.5, face })
  }
  if (clicked) {
    // Click where the cursor was just before the gesture began
    const start = onset ?? now
    const at = positionAt(start - 80)
    // A real click comes from a steady head. People raise their eyebrows when they
    // look up (e.g. toward the top scroll zone): if the head was moving fast just
    // before, it wasn't a click.
    const before = positionAt(start - 400)
    if (Math.hypot(at.x - before.x, at.y - before.y) > 0.06 || headMovedSince(start) > 0.07) {
      send({ type: 'accessibob-feedback', text: 'Hold still, then raise your eyebrows' })
    } else {
      send({ type: 'accessibob-click', x: at.x, y: at.y })
    }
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
    setStatus('Look at the screen — calibrating…')
    relearnCenter() // re-calibrate when coming back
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

function recenter(): void {
  relearnCenter()
  browRaiser.reset()
  history.length = 0
}
recenterBtn.addEventListener('click', recenter)
pauseBtn.addEventListener('click', togglePause)

// Settings changed in the popup (gesture, sensitivity) — apply live
function applyCameraPrefs(camera: Partial<CameraPreferences>): void {
  camPrefs = { ...camPrefs, ...camera, enabled: true }
  updateMeterLabel()
  applyTrackingPrefs()
  if (OFFSCREEN) setStatus(lastStatus.text, lastStatus.warn, lastStatus.needsPermission, true) // refresh the gesture name on the page
}
if (OFFSCREEN) {
  // Forwarded by the background (the hidden page can't watch settings itself)
  chrome.runtime.onMessage.addListener((m: { type?: string; camera?: Partial<CameraPreferences> }) => {
    if (m?.type === 'accessibob-camera-prefs-changed' && m.camera) applyCameraPrefs(m.camera)
  })
} else {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'sync' && changes.camera?.newValue) applyCameraPrefs(changes.camera.newValue)
  })
}

// Closing this window turns head control off
window.addEventListener('pagehide', () => {
  send({ type: 'accessibob-head', active: false })
  if (EMBEDDED || GRANT || OFFSCREEN) return
  chrome.storage.local.remove('cameraWindowId')
  setPreferences({ camera: { ...camPrefs, enabled: false } })
})

start()
