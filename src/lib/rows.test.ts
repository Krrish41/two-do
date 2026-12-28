import { describe, expect, it, vi } from 'vitest'
import { applyRealtimeEvent, fetchAllRows, getSavedRows, reconcileRows, revertFields, withServerTimes } from './rows'
import { makeTask } from './testData'
import { enqueueWrite, hasPendingWrite } from './writeQueue'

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
      [same, old],
      never
    )
    expect(first).toBe(same)
    expect(second.title).toBe('Changed')
  })

  it('drops rows that are gone, but not those still being saved', () => {
    const local = [makeTask({ id: 'gone' }), makeTask({ id: 'new' })]
    expect(reconcileRows([], local, local, (id) => id === 'new').map((t) => t.id)).toEqual(['new'])
  })

  it('does not go back to a list that was read before the last save', () => {
    const mine = makeTask({ id: 'a', title: 'Saved', updated_at: LATE })
    expect(reconcileRows([{ ...mine, title: 'Before', updated_at: EARLY }], [mine], [mine], never)).toEqual([mine])
  })

  it('keeps what was added or deleted here while the list was loading', () => {
    const [kept, deleted, added] = ['kept', 'deleted', 'added'].map((id) => makeTask({ id }))
    const result = reconcileRows([kept, deleted], [added, kept], [kept, deleted], never)
    expect(result.map((t) => t.id)).toEqual(['added', 'kept'])
  })
})

describe('applyRealtimeEvent', () => {
  const task = makeTask({ id: 'a', title: 'Mine', notes: 'long text', updated_at: LATE })
  const update = (fields: object) => ({ eventType: 'UPDATE' as const, new: { ...task, ...fields }, old: null })

  it('merges a change and keeps columns the event leaves out', () => {
    const [merged] = applyRealtimeEvent([task], update({ title: 'Theirs', notes: undefined }), never)
    expect(merged).toMatchObject({ title: 'Theirs', notes: 'long text' })
  })

  it('ignores the late echo of an older save', () => {
    expect(applyRealtimeEvent([task], update({ title: 'Before', updated_at: EARLY }), never)).toEqual([task])
  })

  it('ignores events for a row that is being saved', () => {
    expect(applyRealtimeEvent([task], update({ title: 'Theirs' }), always)).toEqual([task])
  })

  it('adds and removes rows', () => {
    const added = makeTask({ id: 'b' })
    expect(applyRealtimeEvent([task], { eventType: 'INSERT', new: added, old: null }, never)).toHaveLength(2)
    expect(applyRealtimeEvent([task], { eventType: 'DELETE', new: null, old: { id: 'a' } }, never)).toEqual([])
  })
})

describe('withServerTimes', () => {
  it('changes only the saved rows', () => {
    const [a, b] = [makeTask({ id: 'a' }), makeTask({ id: 'b' })]
    const result = withServerTimes([a, b], [{ id: 'a', updated_at: LATE }])
    expect(result[0].updated_at).toBe(LATE)
    expect(result[1]).toBe(b)
  })
})

describe('getSavedRows', () => {
  it('does not take "no row matched" for a success', () => {
    expect(getSavedRows({ data: [{ id: 'a' }], error: null })).toEqual([{ id: 'a' }])
    expect(() => getSavedRows({ data: [], error: null })).toThrow('No row was saved')
  })
})

describe('fetchAllRows', () => {
  it('asks again until a page is not full', async () => {
    const table = Array.from({ length: 2300 }, (_, id) => ({ id }))
    const getPage = vi.fn(async (from: number, to: number) => ({ data: table.slice(from, to + 1), error: null }))
    expect(await fetchAllRows(getPage)).toEqual(table)
    expect(getPage).toHaveBeenCalledTimes(3)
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
