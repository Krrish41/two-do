import { describe, expect, it } from 'vitest'
import {
  getDeletedTasks,
  getNewTaskPosition,
  getReorderedPositions,
  getSubtaskProgress,
  getTaskCounts,
  isOnTodayPage,
  matchesDueDateFilter,
  sortTasks,
} from './taskQueries'
import { makeTask } from './testData'

const TODAY = '2026-03-10'
const BUCKET = 'bucket'

describe('getTaskCounts', () => {
  it('counts open top-level tasks, each under the page that shows it', () => {
    const counts = getTaskCounts(
      [
        makeTask({ id: 'due', due_date: TODAY }),
        makeTask({ id: 'late', due_date: '2026-03-01', priority: 3 }),
        makeTask({ id: 'work', folder_id: 'work', priority: 2 }),
        makeTask({ id: 'dream', folder_id: BUCKET }),
        makeTask({ id: 'named', title: 'Buy a bucket' }),
        makeTask({ id: 'done', is_completed: true, due_date: TODAY }),
        makeTask({ id: 'binned', deleted_at: '2026-03-09T00:00:00Z' }),
        makeTask({ id: 'sub', parent_task_id: 'due', due_date: TODAY, priority: 3 }),
      ],
      BUCKET,
      TODAY
    )
    expect(counts).toEqual({
      today: 2,
      all: 4,
      important: 2,
      bucketList: 1,
      completed: 1,
      byFolder: { work: 1, [BUCKET]: 1 },
    })
  })
})

describe('isOnTodayPage', () => {
  const [lateYesterday, earlyToday] = [new Date(2026, 2, 9, 23, 55), new Date(2026, 2, 10, 0, 5)].map((d) => d.toISOString())
  it.each([
    ['due today and done long ago', { due_date: TODAY, is_completed: true, completed_at: '2026-01-01T10:00:00Z' }, true],
    ['overdue', { due_date: '2026-03-09' }, true],
    ['overdue until it was done today', { due_date: '2026-03-01', is_completed: true, completed_at: earlyToday }, true],
    ['overdue until it was done yesterday', { due_date: '2026-03-01', is_completed: true, completed_at: lateYesterday }, false],
    ['done today, but never due', { is_completed: true, completed_at: earlyToday }, false],
    ['done today, but due tomorrow', { due_date: '2026-03-11', is_completed: true, completed_at: earlyToday }, false],
    ['done at a time that cannot be read', { due_date: '2026-03-01', is_completed: true, completed_at: 'someday' }, false],
    ['without a date', {}, false],
  ])('%s', (_name, fields, expected) => {
    expect(isOnTodayPage(makeTask({ id: 'a', ...fields }), TODAY)).toBe(expected)
  })
})

describe('getSubtaskProgress', () => {
  it('ignores subtasks in the bin', () => {
    const progress = getSubtaskProgress([
      makeTask({ id: 'p' }),
      makeTask({ id: '1', parent_task_id: 'p', is_completed: true }),
      makeTask({ id: '2', parent_task_id: 'p' }),
      makeTask({ id: '3', parent_task_id: 'p', deleted_at: '2026-03-09T00:00:00Z' }),
    ])
    expect(progress.get('p')).toEqual({ done: 1, total: 2 })
  })
})

describe('getDeletedTasks', () => {
  it('lists a subtask on its own only while its parent is not in the bin', () => {
    const deleted = getDeletedTasks([
      makeTask({ id: 'open' }),
      makeTask({ id: 'lonely', parent_task_id: 'open', deleted_at: '2026-03-01T00:00:00Z' }),
      makeTask({ id: 'gone', deleted_at: '2026-03-02T00:00:00Z' }),
      makeTask({ id: 'with-parent', parent_task_id: 'gone', deleted_at: '2026-03-02T00:00:00Z' }),
    ])
    expect(deleted.map((t) => t.id)).toEqual(['gone', 'lonely'])
  })
})

describe('matchesDueDateFilter', () => {
  const task = makeTask({ id: 'a', due_date: '2026-03-12' })
  it.each([
    ['all', true],
    ['today', false],
    ['upcoming', true],
    ['overdue', false],
    ['no-date', false],
  ] as const)('%s', (filter, expected) => {
    expect(matchesDueDateFilter(task, filter, TODAY)).toBe(expected)
  })
})

describe('manual order', () => {
  const siblings = ['a', 'b', 'c', 'd'].map((id, i) => makeTask({ id, position: (i + 1) * 100 }))

  /** Order after the calculated positions have been stored. */
  const orderAfter = (tasks: typeof siblings, activeId: string, overId: string) => {
    const positions = getReorderedPositions(tasks, activeId, overId)
    const moved = tasks.map((t) => ({ ...t, position: positions.get(t.id) ?? t.position }))
    return sortTasks(moved, 'position', 'asc').map((t) => t.id).join('')
  }

  it('moves up, down and to both ends', () => {
    expect(orderAfter(siblings, 'a', 'b')).toBe('bacd')
    expect(orderAfter(siblings, 'a', 'd')).toBe('bcda')
    expect(orderAfter(siblings, 'd', 'a')).toBe('dabc')
    expect(orderAfter(siblings, 'c', 'b')).toBe('acbd')
  })

  it('writes one row when there is room', () => {
    expect([...getReorderedPositions(siblings, 'a', 'c').keys()]).toEqual(['a'])
  })

  it('makes room when several tasks share a position, and leaves the others alone', () => {
    const same = [...['a', 'b', 'c', 'd'].map((id) => makeTask({ id, position: 100 })), makeTask({ id: 'e', position: 200 })]
    expect(orderAfter(same, 'a', 'b')).toBe('bacde')
    expect(orderAfter(same, 'd', 'b')).toBe('adbce')
    expect(orderAfter(same, 'e', 'c')).toBe('abecd')
    expect([...getReorderedPositions(same, 'a', 'c').keys()]).toEqual(['a', 'd'])
    const close = [...same.slice(0, 2), makeTask({ id: 'c', position: 100.5 }), makeTask({ id: 'd', position: 101 })]
    expect([...getReorderedPositions(close, 'd', 'b').keys()]).toEqual(['d', 'b'])
  })

  it('still finds the right place after many moves into the same gap', () => {
    let tasks = siblings
    for (let i = 0; i < 200; i++) {
      const [, second, third] = sortTasks(tasks, 'position', 'asc')
      const positions = getReorderedPositions(tasks, third.id, second.id)
      tasks = tasks.map((t) => ({ ...t, position: positions.get(t.id) ?? t.position }))
      expect(sortTasks(tasks, 'position', 'asc')[1].id).toBe(third.id)
    }
  })

  it('is the same for both people when they added tasks at the same moment', () => {
    const [mine, theirs] = ['a', 'b'].map((id) => makeTask({ id, position: 100 }))
    for (const direction of ['asc', 'desc'] as const) {
      expect(sortTasks([mine, theirs], 'position', direction)).toEqual(sortTasks([theirs, mine], 'position', direction))
    }
  })

  it('puts new tasks first and new subtasks last', () => {
    expect(getNewTaskPosition(siblings, null)).toBe(0)
    expect(getNewTaskPosition([makeTask({ id: 's', parent_task_id: 'a', position: 300 })], 'a')).toBe(400)
    expect(getNewTaskPosition([], null)).toBe(100)
  })
})
