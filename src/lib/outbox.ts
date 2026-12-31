import { getStorageKeys, readStorage, removeFromStorage, writeStorage } from './storage'

/**
 * Changes that the server has not confirmed yet, written down on this device. If the app is closed before they
 * are sent, they are made again at the next start. Local storage is used because it is written at once, so a
 * change is safe even if the phone closes the app right after it.
 */
const PREFIX = 'two_do_unsent:'

interface Entry {
  userId: string | null
  tab: string
  action: string
  args: unknown[]
}

type Action = (...args: never[]) => Promise<unknown>

const actions = new Map<string, Action>()
const TAB_LOCK = 'two-do-tab:'
const MAX_START_MS = 100
/** This tab. It holds a lock with this name while it is open, so other tabs leave its changes to it. */
const tab = Math.random().toString(36).slice(2)
let owner: string | null = null
let counter = 0

const nextKey = () => `${PREFIX}${Date.now()}-${String(counter++).padStart(6, '0')}-${Math.random().toString(36).slice(2, 6)}`

/** If the storage is full or switched off, the change is still sent, as long as the app stays open. */
const write = (key: string, action: string, args: unknown[]) =>
  writeStorage(key, JSON.stringify({ userId: owner, tab, action, args } satisfies Entry))

/** How to make a change again that was written down under this name. */
export function onReplay(action: string, run: Action) {
  actions.set(action, run)
}

/**
 * Makes a store action survive the end of the app. Its arguments have to say everything about the change, with
 * ids and times already chosen, and making it twice has to have the same result as making it once.
 */
export function durable<TArgs extends unknown[], TResult>(action: string, run: (...args: TArgs) => Promise<TResult>) {
  // justified: the arguments come back from storage as they were written down for this action
  onReplay(action, run as unknown as Action)
  return async (...args: TArgs): Promise<TResult> => {
    if (!owner) return run(...args)
    const key = nextKey()
    write(key, action, args)
    try {
      return await run(...args)
    } finally {
      removeFromStorage(key)
    }
  }
}

/** For text that changes while it waits: a later version takes the place of the one before. */
export function keepUnsent(slot: string, action: string, args: unknown[]) {
  if (owner) write(`${PREFIX}~${slot}`, action, args)
}

export function dropUnsent(slot: string) {
  if (owner) removeFromStorage(`${PREFIX}~${slot}`)
}

/** Runs `repeat` as soon as the tab that wrote the changes down is closed. Until then it sends them itself. */
async function whenClosed(writer: string, repeat: () => Promise<unknown>) {
  if (writer === tab || !navigator.locks) await repeat()
  else await navigator.locks.request(TAB_LOCK + writer, repeat)
}

async function repeat(key: string, writer: string) {
  const entry = readEntry(key)
  // Another tab may have taken it over while this one waited
  if (!entry || entry.userId !== owner || entry.tab !== writer) return
  // It belongs to this tab now, like everything that is changed on top of it. If the app is closed again before it is
  // sent, the next start finds all of that together and keeps the order: first the new note, then its text.
  write(key, entry.action, entry.args)
  const run = actions.get(entry.action)
  try {
    await run?.(...(entry.args as never[]))
    // A text is dropped by its draft once it is saved
    if (!run || !key.startsWith(`${PREFIX}~`)) removeFromStorage(key)
  } catch (error) {
    console.error('Could not repeat a change:', error)
  }
}

let isTabLocked = false
let unlockTab = () => {}

function lockTab() {
  navigator.locks
    .request(TAB_LOCK + tab, () => new Promise<void>((resolve) => (unlockTab = resolve)))
    .catch(() => {}) // refused together with the storage, and then there is nothing to share with other tabs
}

function holdTabLock() {
  if (isTabLocked || typeof window === 'undefined' || !navigator.locks) return
  isTabLocked = true
  lockTab()
  // After leaving for another website the browser keeps the page frozen for some minutes, together with its lock
  window.addEventListener('pagehide', () => unlockTab())
  window.addEventListener('pageshow', (event) => event.persisted && lockTab())
}

let close = () => {}

/**
 * Starts writing changes down for this person. Returns a function that makes the ones left over from last time.
 * It resolves as soon as they can be seen, not when they are saved.
 */
export function openOutbox(userId: string): () => Promise<void> {
  owner = userId
  holdTabLock()
  const closed = new Promise<void>((resolve) => {
    close = resolve
  })

  const leftovers = new Map<string, string[]>()
  getStorageKeys()
    .filter((key) => key.startsWith(PREFIX))
    .sort() // in the order they were made, texts last
    .forEach((key) => {
      const writer = readEntry(key)?.tab ?? ''
      leftovers.set(writer, [...(leftovers.get(writer) ?? []), key])
    })

  return async () => {
    const started = [...leftovers].map(
      ([writer, keys]) =>
        new Promise<void>((resolve) => {
          void whenClosed(writer, () => {
            const repeating = Promise.all(keys.map((key) => repeat(key, writer)))
            resolve()
            return Promise.race([closed, repeating])
          })
        })
    )
    // Another tab can stay open for a long time
    await Promise.race([Promise.all(started), new Promise((resolve) => setTimeout(resolve, MAX_START_MS))])
  }
}

function readEntry(key: string): Entry | null {
  try {
    return JSON.parse(readStorage(key) ?? 'null') as Entry | null
  } catch {
    return null
  }
}

/** From here on nothing is written down. What is there stays for the next time this person signs in. */
export const closeOutbox = () => {
  owner = null
  close()
}

export function clearOutbox() {
  closeOutbox()
  getStorageKeys()
    .filter((key) => key.startsWith(PREFIX))
    .forEach(removeFromStorage)
}
