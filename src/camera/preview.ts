// Camera preview inside the on-page panel.
//
// The camera runs in AccessiBob's hidden page (see camera.ts, "OFFSCREEN"), which
// sends a small picture of your face about 15 times a second, plus the tracked
// face outline. This page draws them, mirrored like a mirror.
// It's an extension page in an iframe, so the website can't read the picture.

import { drawFaceOutline } from './headMath'

const canvas = document.getElementById('c') as HTMLCanvasElement
const ctx = canvas.getContext('2d')
let face: Record<string, number[]> | null = null
let busy = false

interface PreviewMessage { type: 'preview'; jpeg: string; face?: Record<string, number[]> | null }

function draw(img: HTMLImageElement): void {
  if (!ctx) return
  if (canvas.width !== img.naturalWidth || canvas.height !== img.naturalHeight) {
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
  }
  ctx.save()
  ctx.translate(canvas.width, 0)
  ctx.scale(-1, 1) // mirror, so moving right moves right
  ctx.drawImage(img, 0, 0)
  ctx.restore()
  if (face) {
    ctx.globalAlpha = 0.6 // a light outline on top: shows tracking is working
    drawFaceOutline(ctx, face, canvas.width, canvas.height, { mirror: true, lineWidth: 1.5 })
    ctx.globalAlpha = 1
  }
}

function connect(): void {
  let port: chrome.runtime.Port
  try {
    port = chrome.runtime.connect({ name: 'accessibob-preview' })
  } catch {
    return
  }
  port.onMessage.addListener((m: PreviewMessage) => {
    if (m?.type !== 'preview' || busy) return // still drawing the last one: skip this one
    if (m.face !== undefined) face = m.face
    busy = true
    const img = new Image()
    img.onload = () => { draw(img); busy = false }
    img.onerror = () => { busy = false }
    img.src = m.jpeg
  })
  // The camera page may be starting or restarting: try again shortly
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError
    window.setTimeout(connect, 1000)
  })
}

connect()
