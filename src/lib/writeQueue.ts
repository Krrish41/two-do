import { setServerReachable, useConnectionStore } from '../stores/connectionStore'
import { showToast } from '../stores/toastStore'
import { isTemporary } from './answers'

/** Pauses before a write is sent again. The last one is used from then on. */
const RETRY_AFTER_MS = [1500, 4000, 10_000, 30_000]

/**
 * Runs writes to the same row one after another.
 *
 * Without this, an edit made while the row's INSERT is still on its way reaches the database first,
 * matches no row and is lost without an error. It also tells the realtime code which rows still have
 * local changes on the way, so an older server copy does not overwrite them.
 */
let tails = new Map<string, Promise<void>>()

/** Writes that wait for a connection, by the function that sends them at once. */
const waiting = new Set<() => void>()

/** True if the connection came back before the end of the pause. */
function waitForConnection(attempt: number): Promise<boolean> {
  return new Promise((resolve) => {
    const goOn = (isBack: boolean) => {
      clearTimeout(timer)
      waiting.delete(sendNow)
      useConnectionStore.setState({ waitingWrites: waiting.size })
      resolve(isBack)
    }
    const sendNow = () => goOn(true)
    const timer = setTimeout(() => goOn(false), RETRY_AFTER_MS[Math.min(attempt, RETRY_AFTER_MS.length - 1)])
    waiting.add(sendNow)
    useConnectionStore.setState({ waitingWrites: waiting.size })
  })
}

let hasToldAboutWaiting = false

function tellAboutWaiting(attempt: number) {
  // One lost request is not worth a message
  if (attempt === 0 && navigator.onLine) return
  setServerReachable(false)
  if (hasToldAboutWaiting) return
  hasToldAboutWaiting = true
  showToast({ message: 'No connection. Your changes are kept and sent later.' })
}

/** A write that gets no answer is not given up: it waits for the connection. It has to be safe to repeat. */
async function sendUntilAnswered<T>(write: () => Promise<T>, queue: typeof tails): Promise<T> {
  for (let attempt = 0; queue === tails; attempt++) {
    try {
      const result = await write()
      setServerReachable(true)
      if (waiting.size === 0) hasToldAboutWaiting = false
      return result
    } catch (error) {
      if (!isTemporary(error)) throw error
      tellAboutWaiting(attempt)
      // The first request after the return often fails as well. The next one must not wait for a long pause then.
      if (await waitForConnection(attempt)) attempt = -1
    }
  }
  // Signed out in the meantime. Nobody may take this for saved or for refused.
  return new Promise<never>(() => {})
}

/** `after` names rows that have to be in the database first, without making them wait for this write. */
export function enqueueWrite<T>(keys: string[], write: () => Promise<T>, after: string[] = []): Promise<T> {
  const queue = tails
  const earlier = Promise.all([...keys, ...after].map((key) => queue.get(key)))
  const result = earlier.then(() => sendUntilAnswered(write, queue))

  const tail = result.then(
    () => undefined,
    () => undefined
  )
  keys.forEach((key) => queue.set(key, tail))
  void tail.then(() => {
    keys.forEach((key) => {
      if (queue.get(key) === tail) queue.delete(key)
    })
  })

  return result
}

export const hasPendingWrite = (key: string) => tails.has(key)
export const hasPendingWrites = () => tails.size > 0

/** Resolves when no write to this row is on the way any more. */
export async function waitForWrites(key: string): Promise<void> {
  while (tails.has(key)) await tails.get(key)
}

export async function waitForAllWrites(): Promise<void> {
  while (tails.size > 0) await Promise.all(tails.values())
}

/** The connection is back: do not wait for the end of the pause. */
export const retryWrites = () => [...waiting].forEach((sendNow) => sendNow())

/** Forgets everything that is not sent yet. */
export function clearWrites() {
  tails = new Map()
  hasToldAboutWaiting = false
  retryWrites()
}
