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

// MediaPipe Face Mesh landmark indices
const NOSE_TIP = 1
const LEFT_EYE_OUTER = 33
const RIGHT_EYE_OUTER = 263

export function headPose(landmarks: Landmark[]): HeadPose | null {
  const nose = landmarks[NOSE_TIP]
  const l = landmarks[LEFT_EYE_OUTER]
  const r = landmarks[RIGHT_EYE_OUTER]
  if (!nose || !l || !r) return null
  const eyeDist = Math.hypot(r.x - l.x, r.y - l.y)
  if (eyeDist < 1e-4) return null
  return {
    dx: (nose.x - (l.x + r.x) / 2) / eyeDist,
    dy: (nose.y - (l.y + r.y) / 2) / eyeDist,
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/**
 * Turns head poses into a smooth on-screen position (0–1 on each axis).
 * - Calibrates "looking straight at the screen" as the centre.
 * - Smooths jitter when still, but stays responsive when moving fast.
 */
export class HeadPointer {
  private center: HeadPose | null = null
  private calib: HeadPose[] = []
  private readonly calibFrames: number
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
    this.x = 0.5
    this.y = 0.5
  }

  /**
   * @param sensitivity 0.1–2.0 (1 = turning your head about 20° reaches the screen edge)
   * @returns the new position, or null while still calibrating
   */
  update(pose: HeadPose, sensitivity: number): { x: number; y: number } | null {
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

    // Adaptive smoothing: heavy when barely moving (kills jitter), light when
    // moving quickly (no lag).
    const dist = Math.hypot(targetX - this.x, targetY - this.y)
    if (dist < 0.004) return { x: this.x, y: this.y } // dead zone
    const alpha = clamp(0.05 + dist * 5, 0.05, 0.7)
    this.x += (targetX - this.x) * alpha
    this.y += (targetY - this.y) * alpha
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
      return Math.min(get('eyeBlinkLeft'), get('eyeBlinkRight'))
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

  constructor(private holdMs = 150, private cooldownMs = 700) {}

  /** True while the gesture is starting — used to freeze the cursor so it doesn't drift during a click. */
  starting = false

  update(score: number, threshold: number, now: number): boolean {
    this.starting = score > threshold * 0.6
    if (score < threshold * 0.6) {
      // Relaxed (with a margin, so hovering near the threshold doesn't flicker)
      this.aboveSince = null
      this.fired = false
      return false
    }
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
