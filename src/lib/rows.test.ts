import { describe, expect, it, vi } from 'vitest'
import { getData, getSavedRows, isTemporary } from './answers'
import { markDeleted, unmarkDeleted } from './deletedRows'
import {
  PAGE_SIZE,
  applyRealtimeEvents,
  createOwnChanges,
  fetchAllRows,
  getConfirmed,
  reconcileRows,
  rememberRows,
  revertFields,
  withServerTimes,
} from './rows'
import { makeTask } from './testData'
import { enqueueWrite, hasPendingWrite, retryWrites } from './writeQueue'

const EARLY = '2026-03-10T10:00:00.000Z'
const LATE = '2026-03-10T10:00:05.000Z'
const never = () => false
const always = () => true

describe('revertFields', () => {
  it('undoes the failed fields but keeps what was changed since', () => {
    const before = makeTask({ id: 'a', title: 'Old', priority: 0 })
    const current = { ...before, title: 'Newer', priority: 3 }
    expect(revertFields(current, before, { title: 'New', priority: 3 })).toMatchObject({ title: 'Newer', priority: 0 })
  })
})

describe('reconcileRows', () => {
  it('keeps the identity of unchanged rows and takes over newer ones', () => {
    const same = makeTask({ id: 'same', updated_at: EARLY })
    const old = makeTask({ id: 'changed', updated_at: EARLY })
    const [first, second] = reconcileRows(
      [{ ...same }, { ...old, title: 'Changed', updated_at: LATE }],
      [same, old],
      rememberRows([same, old], never),
      never
    )
    expect(first).toBe(same)
    expect(second.title).toBe('Changed')
  })

  it('returns the list that is here when the server has nothing new', () => {
    const local = [makeTask({ id: 'a' }), makeTask({ id: 'b' })]
    const load = (server: typeof local) => reconcileRows(server, local, rememberRows(local, never), never)
    expect(load(local.map((row) => ({ ...row })))).toBe(local)
    expect(load([local[0]])).toEqual([local[0]])
    expect(load([...local].reverse())).toEqual([local[1], local[0]])
  })

  it('drops rows that are gone, but not those that were still being saved when the list was asked for', () => {
    const local = [makeTask({ id: 'gone' }), makeTask({ id: 'new' })]
    const isNew = (id: string) => id === 'new'
    const before = rememberRows(local, isNew)
    expect(reconcileRows([], local, before, isNew).map((t) => t.id)).toEqual(['new'])
    expect(reconcileRows([], local, before, never).map((t) => t.id)).toEqual(['new']) // saved by now
    expect(reconcileRows([], local, rememberRows(local, never), never)).toEqual([])
  })

  it('brings nothing back that was deleted for good here', () => {
    const row = makeTask({ id: 'deleted-here' })
    const load = () => reconcileRows([row], [], rememberRows([], never), never)
    const receive = () => applyRealtimeEvents([], [{ eventType: 'UPDATE' as const, new: row, old: null }], never)
    markDeleted([row.id])
    expect([...load(), ...receive()]).toEqual([])
    unmarkDeleted([row.id])
    expect([...load(), ...receive()]).toEqual([row, row])
  })

  it('does not go back to a list that was read before the last save', () => {
    const mine = makeTask({ id: 'a', title: 'Saved', updated_at: LATE })
    const before = rememberRows([mine], never)
    expect(reconcileRows([{ ...mine, title: 'Before', updated_at: EARLY }], [mine], before, never)).toEqual([mine])
  })

  it('keeps what was added or deleted here while the list was loading', () => {
    const [kept, deleted, added] = ['kept', 'deleted', 'added'].map((id) => makeTask({ id }))
    const result = reconcileRows([kept, deleted], [added, kept], rememberRows([kept, deleted], never), never)
    expect(result.map((t) => t.id)).toEqual(['added', 'kept'])
  })
})

describe('getConfirmed', () => {
  const getIds = (rows: { id: string }[]) => rows.map((row) => row.id)
  const confirm = (rows: { id: string; title: string }[], stored: typeof rows, pending: string[]) =>
    getConfirmed(rows, stored, (row) => row.id, (row) => pending.includes(row.id))
  const [old, changed] = [{ id: 'a', title: 'Old' }, { id: 'a', title: 'Changed' }]

  it('keeps a row as it was before a change that is on its way', () => {
    expect(confirm([changed], [old], ['a'])).toEqual([old])
    expect(confirm([changed], [old], [])).toEqual([changed])
  })

  it('leaves out a new row until it is saved, and keeps a deleted one until it is gone', () => {
    const added = { id: 'b', title: 'New' }
    expect(getIds(confirm([added, old], [old], ['b']))).toEqual(['a'])
    expect(getIds(confirm([added], [old], ['a']))).toEqual(['b', 'a'])
    expect(getIds(confirm([added], [old], []))).toEqual(['b'])
  })
})

describe('applyRealtimeEvents', () => {
  const task = makeTask({ id: 'a', title: 'Mine', notes: 'long text', updated_at: LATE })
  const update = (fields: object) => ({ eventType: 'UPDATE' as const, new: { ...task, ...fields }, old: null })

  it('merges a change and keeps columns the event leaves out', () => {
    const [merged] = applyRealtimeEvents([task], [update({ title: 'Theirs', notes: undefined })], never)
    expect(merged).toMatchObject({ title: 'Theirs', notes: 'long text' })
  })

  it('ignores the late echo of an older save', () => {
    expect(applyRealtimeEvents([task], [update({ title: 'Before', updated_at: EARLY })], never)).toEqual([task])
  })

  it('returns the same list when an own save comes back', () => {
    const rows = [task, makeTask({ id: 'b' })]
    expect(applyRealtimeEvents(rows, [update({ notes: undefined })], never)).toBe(rows)
    expect(applyRealtimeEvents(rows, [update({ priority: 2 })], never)).toEqual([{ ...task, priority: 2 }, rows[1]])
  })

  it('ignores events for a row that is being saved', () => {
    expect(applyRealtimeEvents([task], [update({ title: 'Theirs' })], always)).toEqual([task])
  })

  it('takes many changes at once as if they came one after the other', () => {
    const [b, c] = [makeTask({ id: 'b' }), makeTask({ id: 'c' })]
    const insert = (row: typeof task) => ({ eventType: 'INSERT' as const, new: row, old: null })
    const events = [insert(b), update({ title: 'One' }), insert(c), update({ title: 'Two' }), { eventType: 'DELETE' as const, new: null, old: { id: 'b' } }]
    const oneByOne = events.reduce((rows, event) => applyRealtimeEvents(rows, [event], never), [task])
    expect(applyRealtimeEvents([task], events, never)).toEqual(oneByOne)
    expect(oneByOne.map((t) => [t.id, t.title])).toEqual([['c', c.title], ['a', 'Two']])
  })

  it('adds and removes rows', () => {
    const added = makeTask({ id: 'b' })
    expect(applyRealtimeEvents([task], [{ eventType: 'INSERT', new: added, old: null }], never)).toHaveLength(2)
    expect(applyRealtimeEvents([task], [{ eventType: 'DELETE', new: null, old: { id: 'a' } }], never)).toEqual([])
  })
})

describe('createOwnChanges', () => {
  type FolderRow = { id: string; name: string; color: string }
  const row = { id: 'a', name: 'Old', color: 'red' }
  const start = () => createOwnChanges<FolderRow>(20)

  it('lays an own change over rows that were read before it, and keeps what the other person changed', () => {
    const own = start()
    own.add('a', { color: 'blue' })
    expect(own.onLive(row)).toEqual({ ...row, color: 'blue' })
    expect(own.onLive({ ...row, name: 'Theirs' })).toEqual({ id: 'a', name: 'Theirs', color: 'blue' })
    expect(own.onLive({ ...row, id: 'b' })).toEqual({ ...row, id: 'b' })
    expect(own.onLoad({ ...row, id: 'c' }, performance.now(), undefined)).toEqual({ ...row, id: 'c' })
  })

  it('lets go of a change as soon as a row has it', () => {
    const own = start()
    own.add('a', { color: 'blue' })
    own.add('a', { color: 'green' })
    expect(own.onLive({ ...row, color: 'blue' }).color).toBe('green') // the echo of the first one
    expect(own.onLive({ ...row, color: 'green' }).color).toBe('green')
    expect(own.onLive({ ...row, color: 'theirs' }).color).toBe('theirs')
  })

  it('forgets a refused change at once, and a saved one after a while', async () => {
    const own = start()
    own.add('a', { color: 'blue' })(false)
    expect(own.onLive(row)).toBe(row)
    own.add('a', { color: 'blue' })(true)
    expect(own.onLive(row).color).toBe('blue')
    await vi.waitFor(() => expect(own.onLive(row)).toBe(row))
  })

  it('believes a list that was asked for after the change was saved', async () => {
    const own = start()
    const settle = own.add('a', { color: 'blue' })
    const before = performance.now()
    await new Promise((resolve) => setTimeout(resolve, 2))
    settle(true)
    expect(own.onLoad(row, before, row).color).toBe('blue')
    await new Promise((resolve) => setTimeout(resolve, 2))
    expect(own.onLoad({ ...row, color: 'theirs' }, performance.now(), row).color).toBe('theirs')
  })

  it('keeps what came live after a list was asked for, also when it comes from the other person', async () => {
    const own = start()
    const before = performance.now()
    own.add('a', { color: 'blue' })(true)
    const mine = own.onLive({ ...row, color: 'blue' }) // the change came back before the list did
    expect(own.onLoad(row, before, mine)).toBe(mine)
    const theirs = own.onLive({ ...row, color: 'blue', name: 'Theirs' })
    expect(own.onLoad(row, before, theirs)).toBe(theirs)

    await new Promise((resolve) => setTimeout(resolve, 2))
    const later = { ...row, name: 'Changed while there was no connection' }
    expect(own.onLoad(later, performance.now(), theirs)).toBe(later)
  })
})

describe('withServerTimes', () => {
  it('changes only the saved rows', () => {
    const [a, b] = [makeTask({ id: 'a' }), makeTask({ id: 'b' })]
    const result = withServerTimes([a, b], [{ id: 'a', updated_at: LATE }])
    expect(result[0].updated_at).toBe(LATE)
    expect(result[1]).toBe(b)
  })

  it('gives a new row both times of the server, so that a later change shows', () => {
    const [row] = withServerTimes([makeTask({ id: 'new' })], [{ id: 'new', created_at: LATE, updated_at: LATE }])
    expect(row).toMatchObject({ created_at: LATE, updated_at: LATE })
  })
})

describe('getData', () => {
  it('tells a refusal from a request that can be sent again', () => {
    const getError = (status?: number) => {
      try {
        return getData({ data: null, error: { message: 'failed' }, status })
      } catch (error) {
        return error
      }
    }
    for (const status of [0, 401, 408, 429, 500, 503]) expect(isTemporary(getError(status))).toBe(true)
    for (const status of [400, 403, 404, 409, undefined]) expect(isTemporary(getError(status))).toBe(false)
  })
})

describe('getSavedRows', () => {
  it('does not take "no row matched" for a success', () => {
    expect(getSavedRows({ data: [{ id: 'a' }], error: null })).toEqual([{ id: 'a' }])
    expect(() => getSavedRows({ data: [], error: null })).toThrow('No row was saved')
  })
})

describe('fetchAllRows', () => {
  it('asks again until a page is not full, each time for what comes after the last row', async () => {
    const table = Array.from({ length: 2300 }, (_, id) => ({ id }))
    const getPage = vi.fn(async (last?: { id: number }) => {
      const from = last ? last.id + 1 : 0
      return { data: table.slice(from, from + PAGE_SIZE), error: null }
    })
    expect(await fetchAllRows(getPage)).toEqual(table)
    expect(getPage.mock.calls).toEqual([[undefined], [{ id: 999 }], [{ id: 1999 }]])
  })

  it('throws instead of returning half a table', async () => {
    await expect(fetchAllRows(async () => ({ data: null, error: new Error('offline') }))).rejects.toThrow('offline')
  })
})

describe('enqueueWrite', () => {
  it('runs writes to one row in order, also after a failure', async () => {
    const order: string[] = []
    const slow = enqueueWrite(['row'], async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push('insert')
      throw new Error('failed')
    })
    const next = enqueueWrite(['row'], async () => {
      order.push('update')
    })
    expect(hasPendingWrite('row')).toBe(true)

    await expect(slow).rejects.toThrow('failed')
    await next
    expect(order).toEqual(['insert', 'update'])
    await vi.waitFor(() => expect(hasPendingWrite('row')).toBe(false))
  })

  it('sends a write again that got no answer, and only then the next one', async () => {
    const order: string[] = []
    let isOffline = true
    const send = (name: string) => async () => {
      order.push(name)
      getData({ data: null, error: isOffline ? { message: 'Failed to fetch' } : null, status: isOffline ? 0 : 200 })
    }
    const both = Promise.all([enqueueWrite(['row'], send('first')), enqueueWrite(['row'], send('second'))])
    await vi.waitFor(() => expect(order).toEqual(['first']))
    isOffline = false
    await vi.waitFor(() => {
      retryWrites()
      expect(order).toEqual(['first', 'first', 'second'])
    })
    await both
  })

  it('starts again with the short pause when the connection is back but the first request still fails', async () => {
    vi.useFakeTimers()
    let tries = 0
    let isOffline = true
    const sent = enqueueWrite(['row'], async () => {
      tries++
      getData({ data: null, error: isOffline ? { message: 'Failed to fetch' } : null, status: isOffline ? 0 : 200 })
    })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(tries).toBe(4) // the next pause is 30 seconds
    retryWrites()
    await vi.advanceTimersByTimeAsync(0)
    expect(tries).toBe(5)
    isOffline = false
    await vi.advanceTimersByTimeAsync(1500)
    expect(tries).toBe(6)
    await sent
    vi.useRealTimers()
  })

  it('does not make other rows wait', async () => {
    const order: string[] = []
    const slow = enqueueWrite(['one'], async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      order.push('one')
    })
    await enqueueWrite(['two'], async () => {
      order.push('two')
    })
    await slow
    expect(order).toEqual(['two', 'one'])
  })
})
