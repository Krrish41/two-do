/**
 * Runs a single call at once, and calls that follow closely together. Without this, a folder with hundreds of tasks
 * deleted by the other person would draw the page hundreds of times. The same function runs once in each group.
 */
export function createBursts(pauseMs = 250) {
  let waiting = new Set<() => void>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const runWaiting = () => {
    timer = undefined
    if (waiting.size === 0) return
    const calls = waiting
    waiting = new Set()
    timer = setTimeout(runWaiting, pauseMs)
    calls.forEach((call) => call())
  }

  return {
    add(call: () => void) {
      waiting.add(call)
      if (!timer) runWaiting()
    },
    stop() {
      clearTimeout(timer)
      waiting.clear()
    },
  }
}
