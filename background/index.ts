// AccessiBob background service worker (Manifest V3)
import { DEFAULT_PREFERENCES } from '../shared/preferences'
import {
  ASK_MODELS, ASK_RESPONSE_SCHEMA, ASK_SYSTEM_PROMPT, ASK_TIMEOUT_MS,
  type AskRequest, type AskResponse,
} from '../shared/askPrompt'

chrome.runtime.onInstalled.addListener((details) => {
  console.log('AccessiBob installed:', details.reason)

  // Write default preferences to sync storage on first install or update
  chrome.storage.sync.set(DEFAULT_PREFERENCES)

  // Mark onboarding as not yet complete so the popup shows the onboarding flow
  chrome.storage.local.set({ onboardingComplete: false })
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
  return false
})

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
