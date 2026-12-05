// Pure math for the head pointer — no browser or MediaPipe APIs, so it can be
// tested on its own.
//
// Head direction is measured as where the nose tip sits relative to the eyes,
// divided by the distance between the eyes. That makes it about the same whether
// you sit close to or far from the camera, and it responds to turning your head
// (like Apple's head pointer) rather than sliding your whole body.

export interface Landmark { x: number; y: number }
export interface HeadPose { dx: number; dy: number }
export interface BlendshapeCategory { categoryName: string; score: number }

// MediaPipe Face Mesh landmark indices. Using several points (not just 3)
// cuts jitter: nose = tip and the bridge just above it, centre = 4 eye corners,
// scale + tilt = the two outer eye corners (widest, steadiest baseline).
// (Points BELOW the nose tip are left out: they move with the upper lip,
// so opening your mouth used to move the cursor.)
const NOSE_PTS = [1, 4, 5, 195]
const EYE_PTS = [33, 133, 362, 263]
const LEFT_EYE_OUTER = 33
const RIGHT_EYE_OUTER = 263

function average(landmarks: Landmark[], ids: number[]): Landmark | null {
  let x = 0
  let y = 0
  for (const i of ids) {
    const p = landmarks[i]
    if (!p) return null
    x += p.x
    y += p.y
  }
  return { x: x / ids.length, y: y / ids.length }
}

/**
 * @param aspect video width / height — landmark x and y are normalised
 *   separately, so x is scaled to make distances and angles correct.
 */
export function headPose(landmarks: Landmark[], aspect = 4 / 3): HeadPose | null {
  const nose = average(landmarks, NOSE_PTS)
  const center = average(landmarks, EYE_PTS)
  const l = landmarks[LEFT_EYE_OUTER]
  const r = landmarks[RIGHT_EYE_OUTER]
  if (!nose || !center || !l || !r) return null
  const ex = (r.x - l.x) * aspect
  const ey = r.y - l.y
  const eyeDist = Math.hypot(ex, ey)
  if (eyeDist < 1e-4) return null
  // Nose relative to the centre of the eyes…
  const nx = (nose.x - center.x) * aspect
  const ny = nose.y - center.y
  // …rotated into the eyes' own frame, so tilting your head sideways
  // doesn't move the cursor (or send it the wrong way).
  const roll = Math.atan2(ey, ex)
  const cos = Math.cos(-roll)
  const sin = Math.sin(-roll)
  return {
    dx: (nx * cos - ny * sin) / eyeDist,
    dy: (nx * sin + ny * cos) / eyeDist,
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * One Euro filter (Casiez et al., 2012) — the standard smoother for head/hand
 * tracking. Heavy smoothing when still (no jitter), light when moving fast
 * (no lag), and no dead zone, so small movements aren't swallowed.
 */
class OneEuro {
  private x: number | null = null
  private dx = 0
  private t = 0
  constructor(readonly minCutoff: number, private beta: number, private dCutoff = 1) {}

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dt)
  }

  filter(value: number, tMs: number): number {
    if (this.x === null) {
      this.x = value
      this.t = tMs
      return value
    }
    const dt = Math.max((tMs - this.t) / 1000, 1 / 120)
    this.t = tMs
    const rawDx = (value - this.x) / dt
    this.dx += (rawDx - this.dx) * OneEuro.alpha(this.dCutoff, dt)
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx)
    this.x += (value - this.x) * OneEuro.alpha(cutoff, dt)
    return this.x
  }

  reset(): void {
    this.x = null
    this.dx = 0
  }
}

/** Smoothing presets: [minCutoff, beta]. Lower = steadier but slightly slower. */
const STEADINESS: Record<number, [number, number]> = { 1: [0.6, 1.5], 2: [0.3, 1], 3: [0.15, 0.7] }

/**
 * Turns head poses into a smooth on-screen position (0–1 on each axis).
 * Calibrates "looking straight at the screen" as the centre.
 */
export class HeadPointer {
  private center: HeadPose | null = null
  private calib: HeadPose[] = []
  private readonly calibFrames: number
  private fx = new OneEuro(0.3, 1) // tuned: steady when still, ~0.1 s for big moves
  private fy = new OneEuro(0.3, 1)

  /** 1 = quick, 2 = balanced (default), 3 = steady. */
  setSteadiness(level: number): void {
    const [minCutoff, beta] = STEADINESS[level] ?? STEADINESS[2]
    if (this.fx.minCutoff === minCutoff) return
    this.fx = new OneEuro(minCutoff, beta)
    this.fy = new OneEuro(minCutoff, beta)
  }
  x = 0.5
  y = 0.5

  constructor(calibFrames = 15) {
    this.calibFrames = calibFrames
  }

  get calibrated(): boolean {
    return this.center !== null
  }

  /** Start calibrating again: the next few frames become the new centre. */
  recenter(): void {
    this.center = null
    this.calib = []
    this.fx.reset()
    this.fy.reset()
    this.x = 0.5
    this.y = 0.5
  }

  /**
   * @param sensitivity 0.4–2.0 (1 = turning your head about 20° reaches the screen edge)
   * @param tMs frame time in milliseconds
   * @returns the new position, or null while still calibrating
   */
  update(pose: HeadPose, sensitivity: number, tMs: number): { x: number; y: number } | null {
    if (!this.center) {
      this.calib.push(pose)
      if (this.calib.length < this.calibFrames) return null
      const n = this.calib.length
      this.center = {
        dx: this.calib.reduce((s, p) => s + p.dx, 0) / n,
        dy: this.calib.reduce((s, p) => s + p.dy, 0) / n,
      }
    }
    const gain = 2.5 * sensitivity
    // Camera image is not mirrored: turning your head to YOUR right moves the
    // nose toward the image's left, so x is flipped. Up/down range is smaller
    // than left/right, so it gets extra gain.
    const targetX = clamp(0.5 - (pose.dx - this.center.dx) * gain, 0, 1)
    const targetY = clamp(0.5 + (pose.dy - this.center.dy) * gain * 1.6, 0, 1)
    this.x = clamp(this.fx.filter(targetX, tMs), 0, 1)
    this.y = clamp(this.fy.filter(targetY, tMs), 0, 1)
    return { x: this.x, y: this.y }
  }
}

/** Strength (0–1) of a named facial gesture from MediaPipe blendshapes. */
export function gestureScore(
  categories: BlendshapeCategory[],
  gesture: 'mouth' | 'smile' | 'brows' | 'eyesClosed'
): number {
  const get = (name: string) => categories.find((c) => c.categoryName === name)?.score ?? 0
  switch (gesture) {
    case 'mouth':
      return get('jawOpen')
    case 'smile':
      return (get('mouthSmileLeft') + get('mouthSmileRight')) / 2
    case 'brows':
      return Math.max(get('browInnerUp'), (get('browOuterUpLeft') + get('browOuterUpRight')) / 2)
    case 'eyesClosed':
      return (get('eyeBlinkLeft') + get('eyeBlinkRight')) / 2
  }
}

/**
 * Turns a gesture strength into one clean "fire" event:
 * - must stay above the threshold for `holdMs` (ignores twitches),
 * - fires once per gesture (you have to relax before it can fire again),
 * - then waits `cooldownMs` before the next one.
 */
export class GestureTrigger {
  private aboveSince: number | null = null
  private fired = false
  private lastFire = -Infinity

  /** When the current gesture began (score first rose above 60% of the threshold). */
  onsetTime: number | null = null

  constructor(private holdMs = 150, private cooldownMs = 700) {}

  update(score: number, threshold: number, now: number): boolean {
    if (score < threshold * 0.6) {
      // Relaxed (with a margin, so hovering near the threshold doesn't flicker)
      this.aboveSince = null
      this.fired = false
      this.onsetTime = null
      return false
    }
    this.onsetTime ??= now
    if (score < threshold) return false
    if (this.aboveSince === null) this.aboveSince = now
    if (!this.fired && now - this.aboveSince >= this.holdMs && now - this.lastFire >= this.cooldownMs) {
      this.fired = true
      this.lastFire = now
      return true
    }
    return false
  }
}

// ─── Eyes ───────────────────────────────────────────────────────────────────

const pct = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length * q)]
}

function eyeAspect(lm: Landmark[], ids: number[], aspect: number): number {
  const d = (a: number, b: number) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y)
  const [p1, p2, p3, p4, p5, p6] = ids
  if (!lm[p1] || !lm[p4]) return 0
  const width = d(p1, p4)
  return width > 1e-5 ? (d(p2, p6) + d(p3, p5)) / (2 * width) : 0
}
const EYE_L = [33, 160, 158, 133, 153, 144]
const EYE_R = [362, 385, 387, 263, 373, 380]

/**
 * How closed the eyes are, from TWO signals, each measured against the user's
 * own open eyes (learned over the last ~3 seconds):
 *  1. MediaPipe's blink score — on laptop cameras often 0.3–0.4 even with eyes
 *     open, because people look down at the screen.
 *  2. Eyelid geometry ("eye aspect ratio"): eye height ÷ eye width.
 * Result: 0 = this person's normal open eyes, 1 = fully closed.
 * A blink shows up if EITHER signal sees it.
 */
export class EyeCloser {
  private blend: number[] = []
  private ear: number[] = []

  update(landmarks: Landmark[], categories: BlendshapeCategory[], aspect = 4 / 3): number {
    const blend = gestureScore(categories, 'eyesClosed')
    const ear = (eyeAspect(landmarks, EYE_L, aspect) + eyeAspect(landmarks, EYE_R, aspect)) / 2
    this.blend.push(blend)
    this.ear.push(ear)
    if (this.blend.length > 180) {
      this.blend.shift()
      this.ear.shift()
    }
    if (this.blend.length < 20) return 0 // still learning
    const blendBase = pct(this.blend, 0.3) // eyes are open most of the time
    const earBase = pct(this.ear, 0.7) // (open = larger aspect ratio)
    const fromBlend = (blend - blendBase) / 0.35 // tuned from a real recording
    const fromEar = earBase > 0 ? (1 - ear / earBase) / 0.45 : 0
    return clamp(Math.max(fromBlend, fromEar), 0, 1)
  }
}

/** Blink speed presets: [longest blink ms, longest gap between blinks ms]. */
export const BLINK_PACE: Record<number, { name: string; maxBlink: number; maxGap: number }> = {
  1: { name: 'Quick', maxBlink: 500, maxGap: 600 },
  2: { name: 'Normal', maxBlink: 800, maxGap: 1000 },
  3: { name: 'Relaxed', maxBlink: 1200, maxGap: 1500 },
}

/**
 * Double / triple blink → click, on the EyeCloser score (0 open … 1 closed).
 * - Each blink must be shorter than maxBlink and follow the previous one within
 *   maxGap (set by "Blink speed"). Single blinks never click.
 * - Closing your eyes longer resets the count (2 s closed is the pause gesture).
 * - Fires as the eyes open on the last blink, so the user sees where it clicked.
 * - `event` says what just happened, for on-screen feedback.
 */
export class MultiBlinkTrigger {
  private closedSince: number | null = null
  private lastFire = -Infinity
  private ignoreUntilOpen = false
  private maxBlink = 800
  private maxGap = 1000
  blinks: { start: number; end: number }[] = []
  event: 'blink' | 'slow' | null = null

  /** When the first blink of the sequence that just fired began (for click positioning). */
  onsetTime: number | null = null

  constructor(public count = 2, private cooldownMs = 800) {}

  setCount(count: number): void {
    if (count !== this.count) {
      this.count = count
      this.blinks = []
    }
  }

  setPace(level: number): void {
    const pace = BLINK_PACE[level] ?? BLINK_PACE[2]
    this.maxBlink = pace.maxBlink
    this.maxGap = pace.maxGap
  }

  /** The longest blink currently allowed (ms). */
  get longestBlink(): number {
    return this.maxBlink
  }

  /** Ignore the current eye closure (e.g. it was the 2-second pause gesture). */
  suppress(): void {
    this.closedSince = null
    this.blinks = []
    this.ignoreUntilOpen = true
  }

  update(eyes: number, now: number, closedT = 0.5, openT = 0.3): boolean {
    this.event = null
    if (this.ignoreUntilOpen) {
      if (eyes < openT) this.ignoreUntilOpen = false
      return false
    }
    const last = this.blinks[this.blinks.length - 1]
    if (last && this.closedSince === null && now - last.end > this.maxGap) this.blinks = []

    if (this.closedSince === null) {
      if (eyes > closedT) this.closedSince = now // eyes just closed
      return false
    }
    if (eyes > openT) {
      if (now - this.closedSince > this.maxBlink) this.blinks = [] // too long to be a blink
      return false
    }

    // Eyes opened: was that a blink?
    const blink = { start: this.closedSince, end: now }
    this.closedSince = null
    const duration = blink.end - blink.start
    if (duration < 50) return false // flicker
    if (duration > this.maxBlink) {
      this.blinks = []
      this.event = 'slow'
      return false
    }
    if (last && blink.start - last.end > this.maxGap) this.blinks = []
    this.blinks.push(blink)
    this.event = 'blink'

    if (this.blinks.length >= this.count) {
      const first = this.blinks[0]
      this.blinks = []
      if (now - this.lastFire >= this.cooldownMs) {
        this.lastFire = now
        this.onsetTime = first.start
        return true
      }
    }
    return false
  }
}

// ─── Face outline (for the on-page preview) ─────────────────────────────────
// A small set of MediaPipe landmark indices, in drawing order. Sending ~100
// points instead of video means websites never see the camera image.

export const FACE_PARTS: Record<string, { idx: number[]; closed: boolean }> = {
  oval: {
    idx: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377,
      152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
    closed: true,
  },
  leftEye: { idx: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], closed: true },
  rightEye: { idx: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], closed: true },
  lips: { idx: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], closed: true },
  leftBrow: { idx: [336, 296, 334, 293, 300], closed: false },
  rightBrow: { idx: [107, 66, 105, 63, 70], closed: false },
  nose: { idx: [1], closed: false },
}

/** Face outline as { part: [x0, y0, x1, y1, …] } with 3-decimal precision (small message). */
export function faceOutline(landmarks: Landmark[]): Record<string, number[]> {
  const out: Record<string, number[]> = {}
  for (const [name, part] of Object.entries(FACE_PARTS)) {
    const pts: number[] = []
    for (const i of part.idx) {
      const p = landmarks[i]
      if (p) pts.push(Math.round(p.x * 1000) / 1000, Math.round(p.y * 1000) / 1000)
    }
    out[name] = pts
  }
  return out
}

/** Draw a face outline onto a canvas. `mirror` flips it so it moves like a mirror. */
export function drawFaceOutline(
  ctx: CanvasRenderingContext2D,
  face: Record<string, number[]>,
  w: number,
  h: number,
  opts: { mirror?: boolean; color?: string; accent?: string; lineWidth?: number } = {}
): void {
  const { mirror = true, color = '#ffffff', accent = '#FFC72C', lineWidth = 2 } = opts
  const X = (x: number) => (mirror ? 1 - x : x) * w
  ctx.lineWidth = lineWidth
  ctx.lineJoin = 'round'
  for (const [name, pts] of Object.entries(face)) {
    if (!pts.length) continue
    if (name === 'nose') {
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(X(pts[0]), pts[1] * h, lineWidth * 2.5, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.strokeStyle = name === 'lips' || name.endsWith('Eye') ? accent : color
    ctx.beginPath()
    ctx.moveTo(X(pts[0]), pts[1] * h)
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(X(pts[i]), pts[i + 1] * h)
    if (FACE_PARTS[name]?.closed) ctx.closePath()
    ctx.stroke()
  }
}
