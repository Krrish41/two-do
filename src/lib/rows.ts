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

/** The saved rows of an update. A save that matches no row is not an error for Supabase, but here it is one:
 *  the row was deleted or the login has expired, and nothing was stored. */
export function getSavedRows<T>({ data, error }: { data: T[] | null; error: unknown }): T[] {
  if (error) throw error
  if (!data || data.length === 0) throw new Error('No row was saved')
  return data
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
    const isCurrent = mine.updated_at !== undefined && mine.updated_at === row.updated_at
    return [isCurrent || isOlder(row, mine) ? mine : row]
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
  getPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const { data, error } = await getPage(rows.length, rows.length + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

/** Ids travel in the request URL, so long lists are sent in parts. */
export function inBatches<T>(items: T[], size = 100): T[][] {
  const batches: T[][] = []
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size))
  return batches
}
