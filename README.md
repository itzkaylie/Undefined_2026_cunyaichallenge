<p align="center">
  <img src="public/ui/bob-large.png" alt="Bob, the AccessiBob mascot: a puppy in a propeller cap" width="200" />
</p>

<h1 align="center">AccessiBob</h1>

<p align="center"><strong>Use any website without your hands.</strong><br />
A free Chrome extension for students with motor disabilities.<br />
Team Undefined · CUNY AI Innovation Challenge 2026</p>

---

## What it does 

For students with tremors, limited hand use, paralysis and similar conditions, every click on CUNYfirst, Brightspace or a course page costs time and energy. AccessiBob lets you browse with your head and voice instead of your hands:

| Feature | How it works |
|---|---|
| **Head control** | Turn your head to move the cursor (Bob). Raise your eyebrows to click. Look at the top or bottom edge of the screen to scroll. |
| **Magnetic cursor** | When the cursor gets close to a button or link, it snaps onto it, so you don't need precise aim. |
| **Voice commands** | Say things naturally: "scroll down a little", "go back", "open Grades", "read this". Bob says out loud what he did. |
| **Ask Bob** | "Hey Bob, when is this due?" Bob reads the page, answers out loud, and offers to open the right link. He waits for your "yes" (or an eyebrow raise) before clicking. |
| **Reading tools** | Read aloud, larger text, high contrast and a simplified page view. |
| **AI setup** | Describe your needs in your own words and AccessiBob turns on the right tools. |

### Privacy and safety
- **The camera never leaves your computer.** Face tracking runs on your device. No video is recorded or uploaded, and only head direction and expressions are measured.
- **The AI only suggests.** Bob never clicks without your "yes", and he never clicks risky buttons (log out, submit, pay, delete, drop). You do those yourself.
- **Typed text stays private.** Passwords and form fields are never sent anywhere. The page is only read when you ask Bob a question.

---

## Install (for testing)

You need [Node.js](https://nodejs.org) 18 or newer and Google Chrome.

```bash
git clone https://github.com/itzkaylie/Undefined_2026_cunyaichallenge.git
cd Undefined_2026_cunyaichallenge
npm install        # also downloads the face-tracking model (scripts/setup-camera.mjs)
npm run build      # creates the dist/ folder
```

Then in Chrome:
1. Go to `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose the `dist` folder.
3. Pin AccessiBob, click Bob's icon and press **Start**. Allow the camera and microphone when Chrome asks.

**To turn on Ask Bob:** open the extension's settings page (right-click the icon → **Options**) and paste a Google Gemini API key. The key is saved only in your own browser (`chrome.storage.local`). **Never put an API key in the code or commit it to GitHub.**

After changing code, run `npm run build` again, click the reload ↻ button on `chrome://extensions`, and refresh the page you're testing on.

---

## How the code works

### Tech stack
| Tool | Used for |
|---|---|
| **TypeScript + React** | All of the extension's code and its screens |
| **Vite + @crxjs/vite-plugin** | Building a Chrome extension (Manifest V3) from the source |
| **Google MediaPipe Face Landmarker** | Face tracking that runs on the device (478 face points + expressions) |
| **Google Gemini** | Answers for "Ask Bob" and the AI setup |
| **Web Speech API + chrome.tts** | Listening to voice commands and talking back |
| **IBM Carbon** | Design system for the settings screens |
| **IBM Bob** | AI coding assistant used to plan and write the first version |

### The big picture

A Chrome extension is made of several pieces that run in different places and talk to each other with messages:

```
 ┌────────────────────┐   head position, clicks   ┌─────────────────────────────┐
 │ Camera page        │ ────────────────────────▶ │ Content script              │
 │ (hidden, offscreen)│                           │ (runs inside every website) │
 │ MediaPipe + math   │                           │ cursor, voice, scrolling    │
 └────────▲───────────┘                           └──────────────┬──────────────┘
          │ start/stop camera                          ask Gemini │ speak out loud
 ┌────────┴──────────────────────────────────────────────────────▼──────────────┐
 │ Background service worker: settings, Gemini calls, speech (chrome.tts)       │
 └────────▲─────────────────────────────────────────────────────────────────────┘
          │ Start / Stop / settings
 ┌────────┴───────────┐
 │ Popup (Bob's menu) │
 └────────────────────┘
```

### Folder guide

```
src/
├── background/index.ts      The "brain" that is always running
├── camera/                  Face tracking (runs in a hidden page)
│   ├── camera.ts            Reads camera frames, runs MediaPipe, detects gestures
│   ├── headMath.ts          Turns head angles into a smooth cursor position
│   ├── preview.ts/.html     The small live camera preview in the panel
│   └── clock.worker.ts      Keeps tracking on time even when the tab is in the background
├── content/                 Code that runs inside each website
│   ├── index.ts             Starts everything on the page
│   ├── motor/
│   │   ├── cameraCursor.ts  Draws Bob as the cursor, clicks, scroll zones, the camera panel
│   │   ├── cameraPanel.ts   Connects the page to the camera
│   │   └── pointerAssist.ts The yellow "magnetic" ring that snaps to buttons
│   ├── voice/
│   │   ├── index.ts         Wake words ("Hey Bob"), routes what you said
│   │   ├── commands.ts      Understands commands like "scroll down a little"
│   │   ├── assistant.ts     Ask Bob: reads the page, asks Gemini, safety rules
│   │   ├── speech.ts        Talk-back (through the background's chrome.tts)
│   │   └── micIndicator.ts  Bob's speech bubble and the Yes/No buttons
│   ├── scroll.ts            Finds the part of the page that should scroll
│   └── reading/             Read aloud, text size, contrast, simplified view
├── popup/                   Bob's menu: Start/Stop, setup screens, settings
├── options/                 Settings page (Gemini API key)
└── shared/                  Settings and prompts used everywhere
public/ui/                   The team's hand-drawn art (Bob, frames, buttons)
website/index.html           The project website (one self-contained file)
```

### Key parts explained

**1. Face tracking without lag (`src/camera/camera.ts`)**
The camera runs in a hidden **offscreen document**, so it keeps working when you switch pages and doesn't have to restart every time. Frames are read with `MediaStreamTrackProcessor` and only the newest frame is kept, so tracking never falls behind. MediaPipe gives back 478 face points and expression scores (blendshapes) for every frame. Head positions go to the page over a direct port connection, which is much faster than ordinary Chrome messages.

**2. A cursor that's smooth but still responsive (`src/camera/headMath.ts`)**
Raw head positions shake a little all the time. AccessiBob uses:
- a **One Euro filter**: heavy smoothing when your head is still (no jitter), light smoothing when you move fast (no lag);
- a **dead zone**: tiny movements are ignored, so the cursor stays put while you read;
- **extra reach looking down**, because people can tilt their heads up more easily than down;
- a small **lead** while moving fast, so the cursor keeps up with your head.

**3. Clicking with your eyebrows (`BrowRaiser` in `headMath.ts`)**
Everyone's resting face is different, so Bob **learns your normal eyebrow position** over the first few seconds and only counts a raise that's clearly above it. It combines MediaPipe's eyebrow score with the measured gap between your eyebrow and eyelid. To avoid clicks you didn't mean:
- quick twitches are ignored;
- the cursor freezes while your eyebrows go up, so it doesn't slide off the button;
- if your head was moving just before (for example, looking up to scroll), there's no click, and Bob says "Hold still, then raise your eyebrows".

Other click gestures (mouth open, smile, double or triple blink) can be chosen in settings.

**4. Magnetic cursor (`src/content/motor/pointerAssist.ts`)**
It looks for the nearest clickable element (link, button, form field) around the cursor and pulls the cursor onto it, with a yellow ring around the target. Big targets are easy even with a tremor.

**5. Scrolling that works on real websites (`src/content/scroll.ts`)**
Many sites (Google Docs, Brightspace) don't scroll the page itself but a box inside it. AccessiBob collects every element that could scroll, prefers large ones, and **test-scrolls** each to find the one that actually moves. Head scrolling (resting at the top or bottom edge) and voice scrolling both use this.

**6. Voice that understands normal speech (`src/content/voice/`)**
- `commands.ts` strips filler words ("can you", "please", "a little") and matches what's left, so "could you scroll down a bit" and "down" both work.
- Wake words ("Hey Bob", "Hello") start an Ask Bob question; plain commands don't need them.
- `speech.ts` talks back through `chrome.tts` in the background, because Chrome blocks websites from speaking until you click. While Bob is talking, the mic ignores his own voice, except for "yes" and "no".

**7. Ask Bob (`src/content/voice/assistant.ts` + `src/background/index.ts`)**
1. The content script takes a **snapshot** of the visible text and links. Password and form fields are never included.
2. The background sends the question and snapshot to **Gemini**, which must answer in a fixed JSON format: the spoken answer plus an optional link to open.
3. Bob reads the answer out loud and asks "Want me to open it?". You answer **"yes"** out loud, press Yes, or raise your eyebrows.
4. **Safety rules** in the code (not just in the prompt) block risky buttons like log out, submit, pay, delete or drop, whatever the AI suggests.

**8. Settings everywhere (`src/shared/preferences.ts`)**
All settings (cursor sensitivity, steadiness, click gesture, voice options) live in `chrome.storage`, so the popup, the page and the camera always agree. The hidden camera page can't read storage itself, so the background passes settings to it.

---

## Who it helps

Students with tremors, limited hand use, paralysis and spinal cord injury, cerebral palsy, ALS, muscular dystrophy, arthritis, repetitive strain injury or a temporary injury like a broken wrist. The [website](website/index.html) explains how Bob helps with each one, with links to NIH, CDC and NHS sources.

## Known limits
- Works in Google Chrome only (Mac, Windows, Chromebook). Other browsers and phones are on the roadmap.
- Head control needs decent lighting and a camera that can see your face.
- Clicking links inside the Google Docs editor isn't supported yet.
- Bob is for browsing, reading and clicking. For long typing, pair him with your computer's voice typing.

## Team Undefined
Casey · Claudia · Yuxin, CUNY students building the tool we wish existed.
