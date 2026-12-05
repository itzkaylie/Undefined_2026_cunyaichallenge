// AccessiBob background service worker (Manifest V3)
import { DEFAULT_PREFERENCES } from '../shared/preferences'
import {
  ASK_MODELS, ASK_RESPONSE_SCHEMA, ASK_SYSTEM_PROMPT, ASK_TIMEOUT_MS,
  type AskRequest, type AskResponse,
} from '../shared/askPrompt'

chrome.runtime.onInstalled.addListener((details) => {
  console.log('AccessiBob installed:', details.reason)

  if (details.reason === 'install') {
    // First install: default settings, and show the setup screen once
    chrome.storage.sync.set(DEFAULT_PREFERENCES)
    chrome.storage.local.set({ onboardingComplete: false })
    return
  }
  // Update or reload: keep the student's settings. Only add settings that are
  // new in this version, and start with AccessiBob off.
  chrome.storage.sync.get(null, (saved) => {
    const merged: Record<string, unknown> = {}
    for (const [key, defaults] of Object.entries(DEFAULT_PREFERENCES)) {
      merged[key] = { ...(defaults as object), ...((saved as Record<string, object>)[key] ?? {}) }
    }
    const m = merged as unknown as typeof DEFAULT_PREFERENCES
    m.camera = { ...m.camera, enabled: false }
    m.voice = { ...m.voice, commandsEnabled: false }
    chrome.storage.sync.set(merged)
  })
})

// When the head control window is closed, turn the camera setting off.
chrome.windows.onRemoved.addListener((windowId) => {
  chrome.storage.local.get('cameraWindowId', ({ cameraWindowId }) => {
    if (cameraWindowId !== windowId) return
    chrome.storage.local.remove('cameraWindowId')
    chrome.storage.sync.get('camera', ({ camera }) => {
      chrome.storage.sync.set({ camera: { ...DEFAULT_PREFERENCES.camera, ...camera, enabled: false } })
    })
  })
})

// The head control panel (embedded in a page) asks which tab it's in,
// so it can send cursor positions to that tab.
// "Ask AccessiBob" questions also come here: the Gemini call is made from the
// background so the API key never enters a web page and sites can't block it.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'accessibob-whoami') {
    sendResponse(sender.tab?.id)
    return false
  }
  if (msg?.type === 'accessibob-ask') {
    askGemini((msg as AskRequest).text).then(sendResponse)
    return true // answer arrives later
  }
  if (msg?.type === 'accessibob-open-grant') {
    // The page's head control panel asks for the one-time camera permission window
    const url = chrome.runtime.getURL('src/camera/index.html?grant=1')
    chrome.windows.create({ url, type: 'popup', width: 380, height: 260, focused: true })
    return false
  }
  if (msg?.type === 'accessibob-say') {
    say(msg as SayRequest, sender.tab?.id)
    return false
  }
  if (msg?.type === 'accessibob-say-control') {
    const cmd = (msg as { cmd?: string }).cmd
    if (cmd === 'stop') chrome.tts.stop()
    else if (cmd === 'pause') chrome.tts.pause()
    else if (cmd === 'resume') chrome.tts.resume()
    return false
  }
  if (msg?.type === 'accessibob-camera-prefs') {
    // The hidden camera page can't read settings itself
    chrome.storage.sync.get('camera', (items) => sendResponse((items as { camera?: object }).camera ?? null))
    return true
  }
  if (msg?.type === 'accessibob-camera-slow') {
    // The hidden camera page is too slow on this computer: use the on-page panel instead
    void useCameraMode('panel')
    return false
  }
  return false
})

// ─── Head control camera: a hidden page that stays open ─────────────────────
// While head control is on, the camera and face tracking run in an offscreen
// (hidden) extension page. It stays open when you change pages, so tracking
// never restarts. If this Chrome can't do that, or it turns out slow, pages
// fall back to running the camera in a small panel themselves ("panel" mode).

const CAMERA_URL = 'src/camera/index.html?offscreen=1'
type OffscreenApi = {
  createDocument(o: { url: string; reasons: unknown[]; justification: string }): Promise<void>
  closeDocument(): Promise<void>
  hasDocument?: () => Promise<boolean>
  Reason?: Record<string, unknown>
}
const offscreen = (chrome as unknown as { offscreen?: OffscreenApi }).offscreen

let cameraQueue: Promise<void> = Promise.resolve()
/** Run camera changes one at a time (storage events can arrive close together). */
function queue(task: () => Promise<void>): Promise<void> {
  cameraQueue = cameraQueue.then(task).catch((err) => console.warn('AccessiBob camera:', err))
  return cameraQueue
}

async function hasCameraPage(): Promise<boolean> {
  if (!offscreen) return false
  if (offscreen.hasDocument) return offscreen.hasDocument()
  const contexts = await (chrome.runtime as unknown as { getContexts?: (f: object) => Promise<unknown[]> }).getContexts?.({ contextTypes: ['OFFSCREEN_DOCUMENT'] })
  return !!contexts?.length
}

async function openCameraPage(): Promise<void> {
  if (!offscreen || (await hasCameraPage())) return
  await offscreen.createDocument({
    url: CAMERA_URL,
    reasons: [offscreen.Reason?.USER_MEDIA ?? 'USER_MEDIA'],
    justification: 'Head control: the webcam tracks head movement to move the cursor. Video stays on this computer.',
  })
}

async function closeCameraPage(): Promise<void> {
  if (offscreen && (await hasCameraPage())) await offscreen.closeDocument()
}

function useCameraMode(mode: 'offscreen' | 'panel'): Promise<void> {
  return queue(async () => {
    await chrome.storage.local.set({ cameraMode: mode })
    if (mode === 'panel') await closeCameraPage()
  }).then(syncCamera)
}

/** Open or close the hidden camera page to match the head control setting. */
function syncCamera(): Promise<void> {
  return queue(async () => {
    const { camera } = await new Promise<{ camera?: { enabled?: boolean } }>((res) => chrome.storage.sync.get('camera', (i) => res(i as { camera?: { enabled?: boolean } })))
    const { cameraMode } = (await chrome.storage.local.get('cameraMode')) as { cameraMode?: string }
    if (!offscreen) {
      if (cameraMode !== 'panel') await chrome.storage.local.set({ cameraMode: 'panel' })
      return
    }
    if (camera?.enabled && cameraMode !== 'panel') await openCameraPage()
    else await closeCameraPage()
  })
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.camera) {
    const was = !!(changes.camera.oldValue as { enabled?: boolean } | undefined)?.enabled
    const now = !!(changes.camera.newValue as { enabled?: boolean } | undefined)?.enabled
    // Starting head control: try the hidden page again (even if it was slow last time)
    if (now && !was && offscreen) void useCameraMode('offscreen')
    else if (now !== was) void syncCamera()
    // Pass gesture/speed changes on to the hidden camera page
    if (now) chrome.runtime.sendMessage({ type: 'accessibob-camera-prefs-changed', camera: changes.camera.newValue }).catch(() => {})
  }
  if (area === 'local' && changes.cameraGrantedAt) {
    // Camera just allowed: restart the hidden page so it can use it
    void queue(closeCameraPage).then(syncCamera)
  }
})

void syncCamera()

// ─── Ask AccessiBob (Gemini) ────────────────────────────────────────────────

async function askGemini(userText: string): Promise<AskResponse> {
  const { geminiApiKey } = (await chrome.storage.local.get('geminiApiKey')) as { geminiApiKey?: string }
  if (!geminiApiKey) return { ok: false, error: 'nokey' }

  const deadline = Date.now() + ASK_TIMEOUT_MS
  for (const model of ASK_MODELS) {
    const left = deadline - Date.now()
    if (left <= 0) return { ok: false, error: 'timeout' }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), left)
    let res: Response
    try {
      res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiApiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: ASK_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 400,
            responseMimeType: 'application/json',
            responseSchema: ASK_RESPONSE_SCHEMA,
          },
        }),
      })
    } catch (e) {
      clearTimeout(timer)
      return { ok: false, error: (e as Error).name === 'AbortError' ? 'timeout' : 'network' }
    }
    clearTimeout(timer)

    if (res.ok) {
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] }
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      return { ok: true, text, model }
    }
    const body = await res.text().catch(() => '')
    if (res.status === 401 || res.status === 403 || /API key not valid|API_KEY_INVALID/i.test(body)) {
      return { ok: false, error: 'badkey' }
    }
    // Model retired, not on this key, busy or rate-limited → try the next one
    console.warn(`AccessiBob: ${model} answered HTTP ${res.status}`, body.slice(0, 300))
  }
  return { ok: false, error: 'failed' }
}

export {}

// ─── Talking (talk-back and read-aloud) ─────────────────────────────────────
// Chrome only lets a web page speak after the person has clicked on it, and
// hands-free users don't click. Extension speech (chrome.tts) has no such rule,
// so pages ask the background to speak for them.

interface SayRequest { type: 'accessibob-say'; text: string; lang?: string; rate?: number; id?: number; queue?: boolean }

const NICE_VOICE = /Samantha|Google US English|Aria|Jenny|Natural/i
let niceVoice: string | undefined
chrome.tts.getVoices((voices) => {
  niceVoice = voices.find((v) => (v.lang ?? '').toLowerCase().startsWith('en') && NICE_VOICE.test(v.voiceName ?? ''))?.voiceName
})

function say(req: SayRequest, tabId?: number): void {
  const lang = req.lang || 'en'
  const english = lang.toLowerCase().startsWith('en')
  chrome.tts.speak(req.text, {
    lang: english ? undefined : lang,
    voiceName: english ? niceVoice : undefined,
    rate: req.rate ?? 1,
    enqueue: !!req.queue, // read-aloud queues sentences; talk-back interrupts
    onEvent: (e) => {
      // Tell the page when this line is done, so it knows the mic is hearing the person again
      if (tabId !== undefined && req.id !== undefined && ['end', 'interrupted', 'cancelled', 'error'].includes(e.type)) {
        chrome.tabs.sendMessage(tabId, { type: 'accessibob-said', id: req.id, event: e.type }).catch(() => {})
      }
    },
  })
}
