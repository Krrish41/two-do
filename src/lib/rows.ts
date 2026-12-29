import { getData, isReferenceMissing, type Answer } from './answers'

interface Row {
  id: string
  /** Set by a database trigger. Folders and tags do not have it. */
  updated_at?: string
}

function isOlder(a: Row, b: Row): boolean {
  return Boolean(a.updated_at && b.updated_at) && Date.parse(a.updated_at!) < Date.parse(b.updated_at!)
}

/**
 * Take over the server's time stamps after a save. Realtime also sends back this person's own saves,
 * a little late, and only with server times on both sides can such an old copy be recognised.
 */
export function withServerTimes<T extends Row>(rows: T[], saved: { id: string; updated_at: string }[]): T[] {
  const times = new Map(saved.map((row) => [row.id, row.updated_at]))
  return rows.map((row) => (times.has(row.id) ? { ...row, updated_at: times.get(row.id) } : row))
}

/** Undo a failed optimistic update, field by field. A field that was changed again since then keeps its new value. */
export function revertFields<T extends Row>(current: T, before: T, updates: Partial<T>): T {
  const reverted = { ...current }
  for (const key of Object.keys(updates) as (keyof T)[]) {
    if (current[key] === updates[key]) reverted[key] = before[key]
  }
  return reverted
}

/**
 * After an own save only the saved fields and the time are known here. The other person may have changed another
 * field just before, so the same time alone does not mean the same row.
 */
function isSameRow<T extends Row>(a: T, b: T): boolean {
  return a.updated_at === b.updated_at && (Object.keys(b) as (keyof T)[]).every((key) => a[key] === b[key])
}

/**
 * Combine a fresh server list with what is on screen. Rows with a write on the way keep their local
 * version, and so do rows that were saved, added or removed after this list was read. Unchanged rows keep
 * their object identity, so memoised components do not render again.
 *
 * `before` is the local list at the moment loading started.
 */
export function reconcileRows<T extends Row>(
  server: T[],
  local: T[],
  before: T[],
  isPending: (id: string) => boolean
): T[] {
  const localById = new Map(local.map((row) => [row.id, row]))
  const idsBefore = new Set(before.map((row) => row.id))
  const serverIds = new Set(server.map((row) => row.id))

  const merged = server.flatMap((row) => {
    const mine = localById.get(row.id)
    if (!mine) return isPending(row.id) || idsBefore.has(row.id) ? [] : [row]
    if (isPending(row.id)) return [mine]
    return [isSameRow(mine, row) || isOlder(row, mine) ? mine : row]
  })
  const addedHere = local.filter((row) => !serverIds.has(row.id) && (isPending(row.id) || !idsBefore.has(row.id)))
  return [...addedHere, ...merged]
}

export type RealtimeEvent<T> = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  new: T | null
  old: { id: string } | null
}

/** Apply one realtime change. Large unchanged columns can be missing from an UPDATE, so it is merged, not swapped in. */
export function applyRealtimeEvent<T extends Row>(
  rows: T[],
  event: RealtimeEvent<T>,
  isPending: (id: string) => boolean
): T[] {
  if (event.eventType === 'DELETE') {
    const id = event.old?.id
    return id ? rows.filter((row) => row.id !== id) : rows
  }

  const incoming = event.new
  if (!incoming || isPending(incoming.id)) return rows

  const mine = rows.find((row) => row.id === incoming.id)
  if (!mine) return [incoming, ...rows]
  if (isOlder(incoming, mine)) return rows

  const known = Object.fromEntries(
    Object.entries(incoming).filter(([, value]) => value !== undefined)
  ) as Partial<T>
  return rows.map((row) => (row === mine ? { ...row, ...known } : row))
}

/**
 * Live changes to a row with a write on the way have to wait, or an older copy would replace what was just
 * changed here. They are applied when the write has finished. `waitForWrites` gets the id of the row.
 */
export function createReceiver<T extends Row>(
  apply: (event: RealtimeEvent<T>) => void,
  isPending: (id: string) => boolean,
  waitForWrites: (id: string) => Promise<void>
) {
  const held = new Map<string, T>()

  const applyLater = async (id: string) => {
    await waitForWrites(id)
    const row = held.get(id)
    held.delete(id)
    if (row) apply({ eventType: 'UPDATE', new: row, old: null })
  }

  return (event: RealtimeEvent<T>) => {
    const { new: incoming, old } = event
    if (event.eventType === 'DELETE' && old) held.delete(old.id)
    if (!incoming || !isPending(incoming.id)) {
      apply(event)
      return
    }
    const known = Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined))
    held.set(incoming.id, { ...(held.get(incoming.id) ?? incoming), ...known })
    void applyLater(incoming.id)
  }
}

const PAGE_SIZE = 1000

/**
 * Loads a whole table. Supabase returns at most 1000 rows per request and leaves out the rest
 * without an error. The query needs a fixed order, otherwise rows can slip between two pages.
 */
export async function fetchAllRows<T>(
  getPage: (from: number, to: number) => PromiseLike<Answer<T[] | null>>
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const page = getData(await getPage(rows.length, rows.length + PAGE_SIZE - 1))
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

/**
 * Calls that arrive while a load is running share its result. A `fresh` one does not: the running load may have
 * read the tables too early, so it waits for the end and loads again.
 */
export function shareRunning(load: () => Promise<void>): (fresh?: boolean) => Promise<void> {
  let running: Promise<void> | null = null
  return async (fresh = false) => {
    if (fresh && running) await running
    running ??= load().finally(() => {
      running = null
    })
    await running
  }
}

/**
 * Stores new rows with `insert`. The other person may have deleted their folder while they waited for a
 * connection. Then they are stored without a folder, because refusing them would lose what was written.
 */
export async function insertInFolder<T extends { folder_id: string | null }, TSaved>(
  rows: T[],
  insert: (rows: T[]) => Promise<TSaved>
): Promise<TSaved> {
  try {
    return await insert(rows)
  } catch (error) {
    if (!isReferenceMissing(error) || rows.every((row) => !row.folder_id)) throw error
    return insert(rows.map((row) => ({ ...row, folder_id: null })))
  }
}

/** Ids travel in the request URL, so long lists are sent in parts. */
export function inBatches<T>(items: T[], size = 100): T[][] {
  const batches: T[][] = []
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size))
  return batches
}

/**
 * The list without changes that the server has not confirmed. Those are in the outbox, and are made again on top
 * of the row as it was in the copy.
 */
export function getConfirmed<T>(rows: T[], stored: T[], getKey: (row: T) => string, isPending: (row: T) => boolean): T[] {
  if (!rows.some(isPending) && !stored.some(isPending)) return rows
  const pendingBefore = new Map(stored.filter(isPending).map((row) => [getKey(row), row]))
  const confirmed = rows.flatMap((row) => {
    if (!isPending(row)) return [row]
    const before = pendingBefore.get(getKey(row))
    pendingBefore.delete(getKey(row))
    return before ? [before] : []
  })
  return [...confirmed, ...pendingBefore.values()] // the rest is being deleted
}
