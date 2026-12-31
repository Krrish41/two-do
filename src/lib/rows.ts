import { getData, isReferenceMissing, type Answer } from './answers'
import { isDeletedHere } from './deletedRows'

interface Row {
  id: string
  /** Set by a database trigger. Folders and tags do not have it. */
  updated_at?: string
}

function isOlder(a: Row, b: Row): boolean {
  return Boolean(a.updated_at && b.updated_at) && Date.parse(a.updated_at!) < Date.parse(b.updated_at!)
}

interface SavedRow {
  id: string
  /** Only of a new row */
  created_at?: string
  updated_at: string
}

/**
 * Take over the server's time stamps after a save. Realtime also sends back this person's own saves,
 * a little late, and only with server times on both sides can such an old copy be recognised.
 */
export function withServerTimes<T extends Row>(rows: T[], saved: SavedRow[]): T[] {
  const times = new Map(
    saved.map(({ id, created_at, updated_at }) => [id, created_at ? { created_at, updated_at } : { updated_at }])
  )
  return rows.map((row) => (times.has(row.id) ? { ...row, ...times.get(row.id) } : row))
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

/** True for the very same rows in the same order. Equal copies of them do not count. */
export const isSameList = (a: unknown, b: unknown): boolean =>
  a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((row, i) => row === b[i]))

/** A list that has not changed stays the same object, so the page is not drawn again for it. */
export const keepIfSame = <T>(rows: T[], here: T[]): T[] => (isSameList(rows, here) ? here : rows)

/** The rows that are here when a list is asked for, by id. True if a write to the row was on its way at that time. */
type RowsBefore = ReadonlyMap<string, boolean>

export const rememberRows = (rows: Row[], isPending: (id: string) => boolean): RowsBefore =>
  new Map(rows.map(({ id }) => [id, isPending(id)]))

/**
 * Combine a fresh server list with what is on screen. Rows with a write on the way keep their local
 * version, and so do rows that were saved, added or removed after this list was read. Unchanged rows keep
 * their object identity, so memoised components do not render again.
 */
export function reconcileRows<T extends Row>(
  server: T[],
  local: T[],
  before: RowsBefore,
  isPending: (id: string) => boolean
): T[] {
  const localById = new Map(local.map((row) => [row.id, row]))
  const serverIds = new Set(server.map((row) => row.id))

  const merged = server.flatMap((row) => {
    const mine = localById.get(row.id)
    if (!mine) return isDeletedHere(row.id) || isPending(row.id) || before.has(row.id) ? [] : [row]
    if (isPending(row.id)) return [mine]
    return [isSameRow(mine, row) || isOlder(row, mine) ? mine : row]
  })
  // A row that is missing in the list is gone only if nothing about it was on its way when the list was asked for.
  // Otherwise it can be a new one that was stored right after the list was read.
  const isGone = (id: string) => !isPending(id) && before.get(id) === false
  const addedHere = local.filter((row) => !serverIds.has(row.id) && !isGone(row.id))
  return keepIfSame([...addedHere, ...merged], local)
}

export type RealtimeEvent<T> = {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE'
  new: T | null
  old: { id: string } | null
}

/**
 * Applies live changes, hundreds as fast as one. Large unchanged columns can be missing from an UPDATE, so it is
 * merged, not swapped in.
 */
export function applyRealtimeEvents<T extends Row>(
  rows: T[],
  events: RealtimeEvent<T>[],
  isPending: (id: string) => boolean
): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]))
  let isChanged = false

  for (const { eventType, new: incoming, old } of events) {
    if (eventType === 'DELETE') {
      if (old && byId.delete(old.id)) isChanged = true
      continue
    }
    if (!incoming || isDeletedHere(incoming.id) || isPending(incoming.id)) continue
    const mine = byId.get(incoming.id)
    if (mine && isOlder(incoming, mine)) continue
    const known = Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined))
    const row = mine ? { ...mine, ...known } : incoming
    if (mine && isSameRow(mine, row)) continue // an own save that comes back
    byId.set(row.id, row)
    isChanged = true
  }
  if (!isChanged) return rows

  const idsBefore = new Set(rows.map((row) => row.id))
  const added = [...byId.values()].filter((row) => !idsBefore.has(row.id)).reverse()
  return [...added, ...rows.flatMap((row) => byId.get(row.id) ?? [])]
}

/**
 * Own changes to rows without a time stamp, such as folders and tags. Such a row from the server cannot tell
 * whether it was read before an own change or after it. So own changes are remembered until they come back, and are
 * laid over every row until then. What the other person changed in the same row is kept.
 */
export function createOwnChanges<T extends { id: string }>(keepForMs = 10_000) {
  interface OwnChange {
    fields: Partial<T>
    savedAt: number
  }
  const changes = new Map<string, OwnChange[]>()
  /** When the last live change to a row came */
  const heardAt = new Map<string, number>()

  const cover = (row: T, own: OwnChange[]): T => (own.length > 0 ? Object.assign({}, row, ...own.map(({ fields }) => fields)) : row)
  const keep = (id: string, left: OwnChange[]) => {
    if (left.length > 0) changes.set(id, left)
    else changes.delete(id)
  }
  const forget = (id: string, change: OwnChange) => keep(id, (changes.get(id) ?? []).filter((other) => other !== change))

  return {
    /** Call it before the change is sent, and the returned function with the answer. */
    add(id: string, fields: Partial<T>): (isSaved: boolean) => void {
      const change = { fields, savedAt: Infinity }
      changes.set(id, [...(changes.get(id) ?? []), change])
      return (isSaved) => {
        if (!isSaved) return forget(id, change)
        change.savedAt = performance.now()
        // A change that is saved normally comes back within a second. If it does not, it must not hide others forever.
        setTimeout(() => forget(id, change), keepForMs)
      }
    },
    /** A row of a live change, with the own changes that come after it */
    onLive(row: T): T {
      heardAt.set(row.id, performance.now())
      const own = changes.get(row.id) ?? []
      const arrived = own.findIndex(({ fields }) => (Object.keys(fields) as (keyof T)[]).every((key) => row[key] === fields[key]))
      const open = own.slice(arrived + 1)
      keep(row.id, open)
      return cover(row, open)
    },
    /** A row of a list that was asked for at `readAt`. `mine` is the same row as it is here now. */
    onLoad(row: T, readAt: number, mine: T | undefined): T {
      // What came live since then is newer than the list, or as new. If something newer is in the list, it comes live, too.
      if (mine && (heardAt.get(row.id) ?? -Infinity) >= readAt) return mine
      // A list that was asked for after an own change was saved has it, or what the other person put in its place
      const open = (changes.get(row.id) ?? []).filter(({ savedAt }) => savedAt >= readAt)
      keep(row.id, open)
      return cover(row, open)
    },
    clear() {
      changes.clear()
      heardAt.clear()
    },
  }
}

/**
 * Live changes to a row with a write on the way have to wait, or an older copy would replace what was just
 * changed here. They are applied when the write has finished. `waitForWrites` gets the id of the row.
 */
export function createReceiver<T extends Row>(
  apply: (events: RealtimeEvent<T>[]) => void,
  isPending: (id: string) => boolean,
  waitForWrites: (id: string) => Promise<void>
) {
  const held = new Map<string, T>()

  const applyLater = async (id: string) => {
    await waitForWrites(id)
    const row = held.get(id)
    held.delete(id)
    if (row) apply([{ eventType: 'UPDATE', new: row, old: null }])
  }

  const holdBack = (incoming: T) => {
    const known = Object.fromEntries(Object.entries(incoming).filter(([, value]) => value !== undefined))
    held.set(incoming.id, { ...(held.get(incoming.id) ?? incoming), ...known })
    void applyLater(incoming.id)
  }

  return (...events: RealtimeEvent<T>[]) => {
    const due = events.filter(({ eventType, new: incoming, old }) => {
      if (eventType === 'DELETE' && old) held.delete(old.id)
      if (!incoming || !isPending(incoming.id)) return true
      holdBack(incoming)
      return false
    })
    if (due.length > 0) apply(due)
  }
}

/** Supabase returns at most this many rows per request, and leaves out the rest without an error. */
export const PAGE_SIZE = 1000
/** Comes before every id */
export const FIRST_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Loads a whole table page by page. A page has to start after `last`, the last row of the one before, and not at a
 * number: a row that is added or deleted between two pages moves all others, and one would be missing or there twice.
 */
export async function fetchAllRows<T>(getPage: (last: T | undefined) => PromiseLike<Answer<T[] | null>>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const page = getData(await getPage(rows[rows.length - 1]))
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
 * Deletes rows for good and notes in `gone` which ones the server has deleted. If a later part is refused, the
 * earlier ones are gone all the same. Returns the rows that are still there, because `send` did not match them.
 */
export async function deleteForGood<T>(
  ids: string[],
  gone: Set<string>,
  send: (ids: string[]) => PromiseLike<Answer<{ id: string }[] | null>>,
  load: (ids: string[]) => PromiseLike<Answer<T[] | null>>
): Promise<T[]> {
  for (const batch of inBatches(ids)) getData(await send(batch)).forEach(({ id }) => gone.add(id))
  const kept: T[] = []
  for (const batch of inBatches(ids.filter((id) => !gone.has(id)))) kept.push(...getData(await load(batch)))
  return kept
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
