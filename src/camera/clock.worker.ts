// A steady clock for the head tracker.
//
// Chrome slows down timers in windows it considers hidden (for example, the
// camera window when the main browser window covers it) to about once per
// second, which made the cursor choppy. Timers inside a worker keep running
// at full speed, so the camera window uses this to drive its tracking loop.

const ctx = self as unknown as {
  postMessage(message: unknown): void
  onmessage: ((event: MessageEvent<number>) => void) | null
}

let timer: ReturnType<typeof setInterval> | undefined

// Send an interval in ms to start ticking, or 0 to stop.
ctx.onmessage = (event) => {
  if (timer !== undefined) clearInterval(timer)
  timer = undefined
  if (event.data > 0) {
    timer = setInterval(() => ctx.postMessage('tick'), event.data)
  }
}
