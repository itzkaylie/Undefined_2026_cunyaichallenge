# CUNY Accessibility Chrome Extension — Plan

## Top-Level Overview

Build a Chrome extension called **AccessiBob** that lets any CUNY student customize how they read, watch, and navigate campus websites. Preferences are stored in Chrome sync storage and optionally in a cloud profile so a trusted helper can configure the extension on the student's behalf. The extension injects a content script into every page to apply accessibility transformations in real time.

**Tech stack:**
- Chrome Extension Manifest V3
- React 18 + TypeScript + Vite (popup / options UI)
- IBM watsonx (text summarization, speech-to-text via Watson Speech API)
- Web Speech API (browser TTS as primary, watsonx as fallback/enhancement)
- MediaPipe FaceMesh (in-browser head tracking, blink, and mouth gesture detection)
- Chrome sync storage + a lightweight Node/Express cloud profile API (for trusted-helper access)

**Timeline note:** ~24 hours remaining. Sub-tasks are ordered so each one is independently demoable. If time runs short, Sub-Tasks 7 (camera) and 3 (cloud profile) are the lowest-risk cuts — the other seven tasks cover all four disability categories from the CUNY brief.

**IBM Cloud setup (do this before Sub-Task 4):**
1. Go to cloud.ibm.com and create a free Lite account
2. Create a **watsonx.ai** instance (free tier) — copy the API key and project ID to a local `.env` file
3. Create a **Watson Speech to Text** instance (Lite plan, 500 min/month free) — copy its API key and service URL
4. Store both keys in `src/options/Options.tsx` fields backed by `chrome.storage.local` (never `sync` — keys stay on one machine)

**Four feature pillars:**
1. Reading & Display — TTS, font, contrast, size, simplify/summarize
2. Voice Navigation & Dictation — speak to scroll/click/navigate, dictate into fields
3. Video Accessibility — captions, transcripts, ASL version lookup
4. Hands-Free Camera Controls — head movement, blink, mouth gestures, on-screen keyboard

---

## Sub-Tasks

---

### Sub-Task 1 — Project Scaffolding & Extension Shell

**Status:** `[x] done`

**Intent:**
Set up the Vite + React + TypeScript project configured as a Manifest V3 Chrome extension. This creates the skeleton every other sub-task builds on.

**Expected Outcomes:**
- `manifest.json` present with correct permissions, content script, background service worker, and popup entries
- Popup opens when the extension icon is clicked and renders a placeholder React component
- Content script loads on all pages and logs a confirmation message
- Background service worker starts without errors
- `npm run build` produces a loadable `dist/` folder

**Todo List:**
1. Initialise the project: `npm create vite@latest . -- --template react-ts`
2. Install `vite-plugin-chrome-extension` (or `@crxjs/vite-plugin`) to handle manifest bundling
3. Write `manifest.json` — declare `activeTab`, `storage`, `tabs`, `scripting`, `camera`, `microphone` permissions; register popup, options page, background SW, and content script
4. Create `src/popup/Popup.tsx` — placeholder with four nav tabs (Reading, Voice, Video, Camera)
5. Create `src/content/index.ts` — entry point for the content script; logs `AccessiBob loaded`
6. Create `src/background/index.ts` — service worker; listens for `chrome.runtime.onInstalled`
7. Verify `npm run build` and load `dist/` as an unpacked extension in Chrome

**Relevant Context:**
- Manifest V3 requires a service worker, not a background page
- `@crxjs/vite-plugin` handles HMR for extension development; set it up per its docs
- Camera and microphone permissions must be declared in `manifest.json` and requested at runtime via `getUserMedia`

---

### Sub-Task 2 — Preferences Store & Sync

**Status:** `[x] done`

**Intent:**
Define a typed preferences schema and a React context/hook that reads and writes to `chrome.storage.sync`. This shared layer is used by every feature sub-task so preferences persist across sites and Chrome installs.

**Expected Outcomes:**
- `UserPreferences` TypeScript interface covers all settings for all four feature pillars
- `usePreferences` hook reads from storage on mount and writes on change
- Changes made in the popup are reflected in the content script on the same page within one second
- Default preferences are written on `chrome.runtime.onInstalled`

**Todo List:**
1. Define `src/shared/preferences.ts` — `UserPreferences` interface with sections: `reading`, `voice`, `video`, `camera`; export `DEFAULT_PREFERENCES`
2. Write `src/shared/storage.ts` — `getPreferences()` and `setPreferences(partial)` wrappers around `chrome.storage.sync`
3. Create `src/shared/PreferencesContext.tsx` — React context + `PreferencesProvider` that calls `getPreferences` on mount and subscribes to `chrome.storage.onChanged`
4. Create `src/shared/usePreferences.ts` — hook that consumes the context and returns `[prefs, updatePrefs]`
5. In the background service worker, write default preferences on `onInstalled`
6. Add a message listener in the content script that re-reads preferences whenever storage changes, so live adjustments apply immediately

**Relevant Context:**
- `chrome.storage.sync` has a 100 KB total quota and 8 KB per key — keep the preferences object flat or split into sub-keys if needed
- The content script cannot import from the React context directly; it uses `chrome.storage.sync.get` and the `onChanged` event


---

### Sub-Task 2.5 — AI Onboarding & Profile Recommendation

**Status:** `[x] done`

**Intent:**
On first install, show a one-time onboarding screen where the student describes their accessibility needs — either by ticking checkboxes or typing freely. Send that input to watsonx, which returns a recommended `UserPreferences` object. Show the student exactly what will be turned on, let them adjust, then save. This is the core AI feature of the challenge submission — it removes the burden of self-configuration from students who may not know which settings help them.

**Expected Outcomes:**
- On first install, the popup opens to an onboarding screen instead of the normal tabs
- The student can choose from four disability-category checkboxes (Visual, Hearing, Motor, Cognitive) and/or type a free-text description
- Submitting sends the input to watsonx.ai and shows a loading state
- The result screen shows a plain-English summary of recommended settings with individual toggles to accept/reject each one
- Clicking "Save my settings" writes the accepted recommendations to `UserPreferences` and transitions to the normal popup
- A "Redo setup" button in the Options page re-runs onboarding at any time
- If watsonx is unavailable or the API key is not set, the student is shown sensible defaults and can configure manually

**The watsonx prompt:**
```
You are an accessibility assistant helping a CUNY student set up a browser extension called AccessiBob.
The student has described their accessibility needs as follows:
"{userInput}"

Based on this, return ONLY a valid JSON object (no explanation, no markdown) with the following structure:
{
  "reading": { "ttsEnabled": boolean, "fontSize": number (14-28), "contrast": "normal"|"high"|"dark", "simplifyEnabled": boolean },
  "voice": { "commandsEnabled": boolean, "dictationEnabled": boolean },
  "video": { "captionsEnabled": boolean, "transcriptEnabled": boolean },
  "camera": { "enabled": boolean },
  "summary": "One sentence explaining what you turned on and why."
}
```

**Todo List:**
1. Create `src/shared/onboarding.ts` — export `hasCompletedOnboarding(): Promise<boolean>` using `chrome.storage.local`; export `markOnboardingComplete()` 
2. In the background service worker `onInstalled` handler, set `onboardingComplete: false` in `chrome.storage.local`
3. Create `src/popup/Onboarding.tsx` — Carbon-styled screen with:
   - Four `Checkbox` components: "I have vision difficulties", "I have hearing difficulties", "I have limited mobility", "I have cognitive/reading difficulties"
   - A `TextArea` for free-text ("Anything else you'd like to tell us?")
   - A `Button` to submit; a "Skip and configure manually" link
4. Create `src/shared/watsonxRecommend.ts` — `getRecommendation(input: string): Promise<UserPreferences & { summary: string }>` that calls the watsonx.ai `/ml/v1/text/generation` endpoint with the prompt above; parses the JSON response; falls back to `DEFAULT_PREFERENCES` on error
5. Create `src/popup/Recommendation.tsx` — result screen showing the `summary` sentence and a list of recommended settings as Carbon `Toggle` components (each pre-checked per AI output); "Save my settings" button calls `setPreferences` and `markOnboardingComplete`
6. Update `src/popup/main.tsx` (or the popup entry point) — on mount, check `hasCompletedOnboarding()`; if false, render `<Onboarding />`; after save, render `<Popup />`
7. Add "Redo setup" button in `src/options/Options.tsx` that calls `chrome.storage.local.remove('onboardingComplete')` and opens the popup

**Relevant Context:**
- watsonx.ai text generation endpoint: `POST https://us-south.ml.cloud.ibm.com/ml/v1/text/generation?version=2023-05-29`
- Required headers: `Authorization: Bearer {IAM_token}`, `Content-Type: application/json`
- The IAM token is obtained by exchanging the API key at `https://iam.cloud.ibm.com/identity/token`
- Store the watsonx API key in `chrome.storage.local` (set via Options page) — never hardcode it
- If the JSON parse fails, log the error and fall back to mapping checkbox selections to `DEFAULT_PREFERENCES` manually (vision → tts + high contrast; hearing → captions; motor → voice commands; cognitive → simplify + larger font)
- The onboarding screen should also work for users who cannot type — the checkboxes alone are sufficient to generate a recommendation


---

### Sub-Task 3 — Cloud Profile API & Trusted-Helper Web Page

**Status:** `[ ] pending`

**Intent:**
Build a minimal Node/Express API that stores a user's preferences by a shareable profile token, and a simple web page where a trusted helper (parent, disability services staff) can read and edit the preferences without installing the extension.

**Expected Outcomes:**
- `POST /profile` creates a profile and returns a token
- `GET /profile/:token` returns the current preferences JSON
- `PUT /profile/:token` updates preferences and returns the updated object
- The extension popup has an "Import from profile" and "Share profile link" button
- The trusted-helper web page loads a profile by token and shows the same controls as the extension popup

**Todo List:**
1. Create `server/` directory with `index.ts`, using Express + TypeScript
2. Add in-memory or simple file-based store (can migrate to a DB later); define routes as above
3. Add CORS headers so the extension and the helper web page can call the API
4. Build a `helper-page/index.html` + bundled React app that takes a `?token=` query param and renders the preferences UI
5. In the extension popup, add "Share" (generates a link) and "Import" (fetches profile by token) actions that call `setPreferences`
6. Document how to run the server locally (`npm run server`) and how to deploy to a free host (e.g. Railway, Render)

**Relevant Context:**
- For the challenge demo, running the server locally on `localhost:3001` is sufficient
- Use the same `UserPreferences` type from `src/shared/preferences.ts` in the server via a shared `types/` package or simple copy

---

### Sub-Task 4 — Reading & Display Features

**Status:** `[x] done`

**Intent:**
Implement the content-script side of all reading and display options: text-to-speech, font control, contrast toggle, text size scaling, page simplification, and watsonx-powered summarization.

**Expected Outcomes:**
- Toggling TTS in the popup reads selected text aloud (or the full page if nothing is selected)
- Font family, font size, line spacing, and color contrast are applied as CSS custom properties injected into the page
- "Simplify page" hides ads, navigation, and sidebars, leaving only the main content
- "Summarize page" sends the page's main text to watsonx and shows a summary in a sidebar overlay
- All settings persist via the preferences store

**Todo List:**
1. Create `src/content/reading/tts.ts` — wrap the Web Speech API `SpeechSynthesisUtterance`; expose `speak(text)`, `pause()`, `stop()`; fall back to watsonx TTS if the browser voice is unavailable
2. Create `src/content/reading/display.ts` — inject a `<style>` tag with CSS variables for font family, size, contrast; update variables when preferences change
3. Add a font picker, size slider, contrast toggle, and line-height slider to the popup Reading tab
4. Create `src/content/reading/simplify.ts` — use the page's `<main>` or `<article>` element and hide everything else; include an undo button
5. Create `src/content/reading/summarize.ts` — extract the visible text, call the watsonx summarization endpoint, display the result in an injected sidebar `<div>`
6. Wire up the watsonx API key via a secure options page field (stored in `chrome.storage.local`, not sync, to keep it off other devices)

**Relevant Context:**
- CSS custom property injection via a `<style id="accesscuny-styles">` tag is the cleanest approach; the content script can update `innerHTML` of that tag on preference changes
- For watsonx summarization, use the `text` input of the `POST /v1/generate` endpoint with a prompt like `Summarize the following for a student: {text}`
- Keep the TTS toolbar (play/pause/stop + speed slider) in a floating bar injected by the content script

---

### Sub-Task 5 — Voice Navigation & Dictation

**Status:** `[x] done` — uses Chrome's built-in speech recognition (Web Speech API); watsonx STT not added. Files: `src/content/voice/` (recognition, commands, dictation, micIndicator, index) and `src/popup/tabs/VoiceTab.tsx`. The mic badge is plain DOM instead of a React island so it loads instantly.

**Intent:**
Let users speak commands to scroll, click links and buttons, open URLs, and dictate text into any input field — using the Web Speech API for recognition and watsonx Speech-to-Text as an optional higher-accuracy alternative.

**Expected Outcomes:**
- Saying "scroll down", "scroll up", "go back", "go to [URL]" executes the corresponding browser action
- Saying "click [link text]" or "press [button label]" finds and activates the matching element
- When focus is on an input field and voice dictation is enabled, spoken words are inserted as text
- A floating microphone indicator shows listening / processing / idle states
- Commands and dictation mode are toggleable independently from the popup

**Todo List:**
1. Create `src/content/voice/recognition.ts` — wrap `SpeechRecognition` (continuous mode); emit a `command` event with the transcript; optionally route audio to watsonx STT for higher accuracy
2. Create `src/content/voice/commands.ts` — define a command map (`scroll down`, `scroll up`, `go back`, `click *`, `press *`, `go to *`); match transcript against commands using simple string matching or a small NLP pattern
3. Create `src/content/voice/dictation.ts` — when an `<input>` or `<textarea>` is focused and dictation mode is on, insert the transcript into the field value
4. Inject `src/content/voice/MicIndicator.tsx` — a small floating badge (React island rendered via `ReactDOM.createRoot`) showing mic state
5. Add Voice tab to the popup with toggles for "Voice commands" and "Dictation mode" and a command cheat-sheet
6. Test on CUNY Blackboard and CUNYfirst navigation patterns

**Relevant Context:**
- `SpeechRecognition` requires the `microphone` permission declared in `manifest.json`; Chrome grants it without an extra prompt if the site already has mic access
- For watsonx STT, stream audio via `MediaRecorder` and POST to the Watson Speech-to-Text WebSocket endpoint; use as a progressive enhancement only

---

### Sub-Task 6 — Video Accessibility

**Status:** `[ ] pending`

**Intent:**
Detect video elements on the page, enable or switch caption tracks, show a transcript panel, and surface an ASL-interpreted version of a video when one is available.

**Expected Outcomes:**
- For any `<video>` with `<track kind="captions">` elements, the user can switch caption language from the extension popup
- Transcript panel opens and shows time-stamped captions for any captioned video
- For YouTube embeds, the YouTube IFrame API is used to toggle captions and fetch the auto-generated transcript
- If a video has an `aria-label` or `data-asl-url` attribute pointing to an ASL version, a "Watch ASL version" button appears above the video
- Settings (captions on/off, language preference) persist across pages

**Todo List:**
1. Create `src/content/video/detector.ts` — scan the DOM for `<video>` and YouTube iframe elements on `DOMContentLoaded` and on `MutationObserver` changes
2. Create `src/content/video/captions.ts` — for native `<video>`, enumerate `textTracks`, activate the user's preferred language; inject a caption toggle button overlay on the video
3. Create `src/content/video/transcript.ts` — read the active `TextTrack` cues and render them in a collapsible panel injected beside the video
4. Create `src/content/video/youtube.ts` — load the YouTube IFrame API if an embed is detected; call `setOption('captions', 'track', {languageCode})` and fetch the auto-caption track via the YouTube Data API
5. Create `src/content/video/asl.ts` — look for `data-asl-url` or a known ASL metadata pattern; inject a button that swaps the `src` or opens the ASL video in a pip overlay
6. Add Video tab to the popup with caption language selector, transcript toggle, and ASL toggle

**Relevant Context:**
- YouTube IFrame API requires injecting `https://www.youtube.com/iframe_api` as a script; this needs to be listed in `content_scripts` host permissions or done via `chrome.scripting.executeScript`
- YouTube Data API requires an API key (store in options alongside the watsonx key)
- For non-YouTube videos, the `TextTrack` API is fully available in content scripts

---

### Sub-Task 6.5 — Pointer Assist ("Magnetic Cursor")

**Status:** `[x] done` — `src/content/motor/pointerAssist.ts`, popup `src/popup/tabs/HandsFreeTab.tsx`, settings in `UserPreferences.pointer`.

**Intent:** Built-in head/eye pointers (Apple, Windows, ChromeOS) move a cursor but don't know where buttons are. AccessiBob runs inside the page, so it highlights the nearest button/link, turns clicks near a target into clicks on it (bigger effective targets), and can click by dwelling. Works with a mouse, trackpad, or any OS head/eye pointer today; the camera pointer (Sub-Task 7) will feed the same engine through `movePointer(x, y)` and `clickAtPointer()`. Voice command "click" clicks whatever the pointer is on.

---

### Sub-Task 7 — Hands-Free Camera Controls

**Status:** `[~] built, needs testing with a real webcam` — camera window `src/camera/` (MediaPipe Face Landmarker, runs in an extension page so camera permission is asked once), on-page cursor `src/content/motor/cameraCursor.ts`, feeds `pointerAssist.ts`. Head turn moves the cursor (nose position relative to eyes, calibrated on start), chosen gesture (open mouth / smile / raise eyebrows) clicks, top/bottom screen edge scrolls, eyes closed 2 s pauses. Setup: `npm install` runs `scripts/setup-camera.mjs`, which copies MediaPipe WASM and downloads the face model into `public/mediapipe/`. On-screen keyboard not built.

**Intent:**
Use the device camera and MediaPipe FaceMesh to let users control a virtual cursor via head movement, trigger clicks via blink, and open an on-screen keyboard via mouth-open gesture.

**Expected Outcomes:**
- Enabling camera mode shows a small webcam preview thumbnail and starts the FaceMesh model
- Moving the head moves a custom circular cursor overlay across the page
- Closing both eyes (blink) for a configurable dwell time triggers a click at the cursor position
- Opening the mouth toggles the on-screen keyboard
- The on-screen keyboard injects key presses into the focused field; it supports dwell-time key selection
- Camera mode is toggled from the popup and stores its state in preferences

**Todo List:**
1. Add MediaPipe FaceMesh dependencies: `@mediapipe/face_mesh`, `@mediapipe/camera_utils`, `@mediapipe/drawing_utils`
2. Create `src/content/camera/facemesh.ts` — initialise FaceMesh with `maxNumFaces: 1`; start the camera utility; emit landmark frames
3. Create `src/content/camera/headPointer.ts` — map nose-tip landmark (index 1) movement to screen coordinates; move a `<div id="accesscuny-cursor">` absolutely positioned overlay
4. Create `src/content/camera/blinkDetect.ts` — compute eye-aspect ratio from upper/lower eyelid landmarks; fire a synthetic `click` on the element under the cursor after a configurable dwell threshold
5. Create `src/content/camera/mouthDetect.ts` — compute mouth-open ratio from lip landmarks; toggle the on-screen keyboard overlay on threshold cross
6. Create `src/content/camera/OnScreenKeyboard.tsx` — React component with a QWERTY layout; each key is activated by hovering the cursor over it for a dwell time; fires `KeyboardEvent` dispatches
7. Create `src/content/camera/CameraPreview.tsx` — small corner thumbnail showing the live feed so the user can see themselves; includes an on/off button
8. Add Camera tab to the popup with sliders for blink dwell time, cursor sensitivity, and mouth-open threshold
9. Request camera permission via `navigator.mediaDevices.getUserMedia` at the moment the user enables camera mode (not on extension install)

**Relevant Context:**
- MediaPipe FaceMesh landmark indices: nose tip = 1; left eye upper/lower = 159/145; right eye upper/lower = 386/374; upper lip = 13; lower lip = 14
- Eye-aspect ratio = vertical distance / horizontal distance of eye landmarks; blink threshold is typically ≤ 0.2
- The cursor overlay must be `pointer-events: none` so it does not intercept the click it generates
- The synthetic click should use `document.elementFromPoint(x, y)` then `element.dispatchEvent(new MouseEvent('click', {bubbles: true}))`

---

### Sub-Task 8 — Popup & Options UI Polish

**Status:** `[ ] pending`

**Intent:**
Bring together all four feature tabs into a polished, accessible popup and a full options page. The UI itself must meet WCAG 2.1 AA — it would be ironic for an accessibility extension to have an inaccessible interface.

**Expected Outcomes:**
- Popup has four tabs: Reading, Voice, Video, Camera — each rendering the controls for that pillar
- All controls are keyboard-navigable with visible focus rings
- Color contrast of the popup UI meets WCAG AA (4.5:1 for normal text)
- An Options page (opened from popup footer) contains API key fields, profile share/import, and advanced settings
- The popup renders in under 300 ms (lazy-load the MediaPipe and watsonx modules into the content script only when enabled)

**Todo List:**
1. Build `src/popup/tabs/ReadingTab.tsx`, `VoiceTab.tsx`, `VideoTab.tsx`, `CameraTab.tsx` using `usePreferences`
2. Style with a design system that uses CUNY brand colors while meeting AA contrast; use CSS modules or Tailwind
3. Add keyboard navigation: `Tab` between tabs, `Enter`/`Space` on toggles, `Arrow` keys on sliders
4. Add `aria-label`, `role`, and `aria-checked` / `aria-valuenow` attributes to all interactive controls
5. Build `src/options/Options.tsx` — API keys (watsonx, YouTube), profile token management, and a "Reset to defaults" button
6. Add a footer link in the popup to open the options page via `chrome.runtime.openOptionsPage()`
7. Run an automated accessibility audit on the popup HTML using `axe-core` as part of the build or as a test

**Relevant Context:**
- CUNY brand colors: primary blue `#003B71`, secondary yellow `#FFC72C` — verify contrast ratios before use
- Popup max dimensions in Chrome: 800×600 px; design for 360×500 as the default
- `chrome.runtime.openOptionsPage()` opens `options.html` as defined in `manifest.json`

---

### Sub-Task 9 — Integration Testing & Demo Polish

**Status:** `[ ] pending`

**Intent:**
Verify the full extension works end-to-end on real CUNY websites, fix integration issues, and prepare a clean demo build for the challenge submission.

**Expected Outcomes:**
- All four feature pillars work on `cuny.edu`, `blackboard.com` (CUNY Blackboard), and `cunyfirst.cuny.edu`
- No console errors on load
- The extension passes Chrome Web Store manifest validation (`npm run build` produces a valid zip)
- A README is updated with setup instructions, API key requirements, and a demo video link

**Todo List:**
1. Test each feature on the three CUNY target sites; log issues and fix them
2. Check that the content security policy of each target site does not block MediaPipe WASM or watsonx API calls; add appropriate headers if needed
3. Add `web_accessible_resources` entries in `manifest.json` for any assets the content script injects (MediaPipe WASM files, font files)
4. Run `axe-core` on the popup and fix any violations
5. Write a production build script that zips `dist/` for Chrome Web Store upload
6. Update `README.md` with: prerequisites, `npm install` + `npm run build`, how to load unpacked, API key setup, link to demo video

**Relevant Context:**
- CUNYfirst uses Oracle PeopleSoft; its CSP may block inline scripts — use `chrome.scripting.executeScript` with files rather than inline eval
- MediaPipe WASM files must be listed in `web_accessible_resources` with `matches: ["<all_urls>"]`

---

### Sub-Task 10 — Privacy & Security Hardening

**Status:** `[ ] pending`

**Intent:**
Ensure the extension never leaks private student data — not from form fields, not from API keys, not from the cloud profile token. This sub-task defines rules that must be followed throughout every other sub-task, and adds final checks before the demo build.

**The three threat areas and mitigations:**

| Threat | Mitigation |
|--------|-----------|
| Content script can read the full DOM including passwords and SSNs | Content script never reads `<input>`, `<textarea>`, or `<form>` content. It only writes into fields (dictation) and reads from `<main>`/`<article>` (summarize). |
| API keys sent to wrong server or synced to Google | Keys stored in `chrome.storage.local` only — never `sync`. Options page labels this clearly. Network calls only go to declared `host_permissions` hosts. |
| Cloud profile token could expose settings to wrong person | Token is a cryptographically random 32-char string. Profile payload is schema-validated server-side — only `UserPreferences` fields accepted, nothing else stored. |

**Expected Outcomes:**
- No `<input>` or `<textarea>` field values are ever read by the content script (only written to during dictation)
- Text sent to watsonx summarization never contains content from form fields
- API keys are stored in `chrome.storage.local` only, with a UI label confirming this
- The cloud profile API rejects any payload field not in the `UserPreferences` schema
- Profile tokens are generated with `crypto.randomBytes(32).toString('hex')` (Node) — not sequential IDs
- `manifest.json` `host_permissions` lists only the exact API hosts the extension calls — no wildcards
- A privacy notice is shown the first time the extension is installed (via `chrome.runtime.onInstalled`)

**Todo List:**
1. Audit every `src/content/` file and confirm no code reads from `<input>`, `<textarea>`, or `<form>` elements (dictation writes only)
2. Audit `src/content/reading/summarize.ts` — confirm it only reads from `<main>`, `<article>`, or `document.body` after stripping form elements
3. In `src/options/Options.tsx`, add a label under each API key field: *"Stored only on this device — never uploaded"*
4. In `manifest.json`, set `host_permissions` to the exact watsonx and profile server URLs — no `*://*/*`
5. In `server/index.ts`, add a Zod or JSON schema validator that strips any field not present in `UserPreferences` before storing a profile
6. Replace any `Math.random()`-based token generation with `crypto.randomBytes(32).toString('hex')`
7. In the background service worker `onInstalled` handler, show a one-time privacy notice: what data the extension accesses, what it sends to IBM, and that no browsing history is ever stored
8. Add a `"content_security_policy"` entry to `manifest.json` for the extension pages locking down script sources
