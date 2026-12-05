// Copies MediaPipe's WebAssembly files into public/mediapipe/wasm and downloads
// the face landmark model into public/mediapipe. Runs automatically after
// `npm install`; you can also run it with `npm run setup:camera`.
//
// Chrome extensions (Manifest V3) can't load code from the internet, so these
// files have to ship inside the extension. Vite copies public/ into dist/.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outDir = join(root, 'public', 'mediapipe')
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const modelPath = join(outDir, 'face_landmarker.task')
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

mkdirSync(outDir, { recursive: true })

if (existsSync(wasmSrc)) {
  cpSync(wasmSrc, join(outDir, 'wasm'), { recursive: true })
  console.log('AccessiBob: copied MediaPipe WASM files')
} else {
  console.warn('AccessiBob: @mediapipe/tasks-vision not installed yet — run `npm install`')
}

if (existsSync(modelPath)) {
  console.log('AccessiBob: face model already present')
} else {
  try {
    const res = await fetch(MODEL_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    writeFileSync(modelPath, Buffer.from(await res.arrayBuffer()))
    console.log('AccessiBob: downloaded face model')
  } catch (err) {
    // Don't fail `npm install` — just explain how to fix it.
    console.warn(`AccessiBob: could not download the face model (${err.message}).`)
    console.warn(`Download it manually from:\n  ${MODEL_URL}\nand save it as public/mediapipe/face_landmarker.task`)
  }
}
