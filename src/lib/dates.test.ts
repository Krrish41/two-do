import { describe, expect, it } from 'vitest'
import { formatDate, formatFullDate, formatMoment, formatMonth, isOverdue, isToday, toDateString } from './dates'
import { buildNextOccurrence, getNextRepeat } from './recurrence'
import { makeTask } from './testData'

const TODAY = '2026-03-10'

describe('dates', () => {
  it('uses the local calendar day, not the UTC one', () => {
    expect(toDateString(new Date(2026, 2, 10, 0, 5))).toBe('2026-03-10')
    expect(toDateString(new Date(2026, 2, 10, 23, 55))).toBe('2026-03-10')
    expect(toDateString(new Date(2026, 10, 9))).toBe('2026-11-09')
  })

  it('names months and days with the year', () => {
    const day = new Date(2026, 11, 28)
    for (const text of [formatMonth(day), formatFullDate(day)]) expect(text).toContain('2026')
    expect(formatFullDate(day)).toContain('28')
  })

  it('shows a damaged date as it is, and nothing for a damaged moment', () => {
    expect(formatDate('someday')).toBe('someday')
    expect(formatMoment('someday')).toBe('')
  })

  it('recognises today in dates and timestamps', () => {
    expect(isToday('2026-03-10', TODAY)).toBe(true)
    expect(isToday('2026-03-09', TODAY)).toBe(false)
    expect(isToday(null, TODAY)).toBe(false)
  })

  it('counts a task as overdue only after its day and only while it is open', () => {
    expect(isOverdue({ due_date: '2026-03-09', is_completed: false }, TODAY)).toBe(true)
    expect(isOverdue({ due_date: '2026-03-10', is_completed: false }, TODAY)).toBe(false)
    expect(isOverdue({ due_date: '2026-03-09', is_completed: true }, TODAY)).toBe(false)
    expect(isOverdue({ due_date: null, is_completed: false }, TODAY)).toBe(false)
  })

  it('shows the year only for a day that is far away', () => {
    const now = new Date(2026, 11, 29)
    expect(formatDate('2027-01-05', now)).not.toContain('2027')
    expect(formatDate('2026-08-01', now)).not.toContain('2026')
    expect(formatDate('2027-12-29', now)).toContain('2027')
    expect(formatDate('2025-12-29T10:00:00Z', now)).toContain('2025')
  })
})

const getNextDueDate = (...args: Parameters<typeof getNextRepeat>) => getNextRepeat(...args)?.due_date ?? null

describe('getNextRepeat', () => {
  it('moves one step ahead', () => {
    expect(getNextDueDate('DAILY', TODAY, TODAY)).toBe('2026-03-11')
    expect(getNextDueDate('WEEKLY', TODAY, TODAY)).toBe('2026-03-17')
    expect(getNextDueDate('MONTHLY', TODAY, TODAY)).toBe('2026-04-10')
  })

  it('skips missed dates and keeps the weekday', () => {
    expect(getNextDueDate('DAILY', '2026-03-01', TODAY)).toBe('2026-03-11')
    expect(getNextDueDate('WEEKLY', '2026-02-16', TODAY)).toBe('2026-03-16')
  })

  it('does not return the same date when a task is done early', () => {
    expect(getNextDueDate('WEEKLY', '2026-03-12', TODAY)).toBe('2026-03-19')
  })

  it('goes back to the 31st after a short month', () => {
    expect(getNextDueDate('MONTHLY', '2026-01-31', '2026-02-10')).toBe('2026-02-28')
    expect(getNextDueDate('MONTHLY', '2026-01-31', '2026-03-01')).toBe('2026-03-31')

    let task = { due_date: '2027-12-31', recurrence_rule: 'MONTHLY' }
    const dates: string[] = []
    for (let i = 0; i < 5; i++) {
      task = getNextRepeat(task.recurrence_rule, task.due_date, task.due_date)!
      dates.push(`${task.due_date} ${task.recurrence_rule}`)
    }
    expect(dates).toEqual([
      '2028-01-31 MONTHLY',
      '2028-02-29 MONTHLY:31',
      '2028-03-31 MONTHLY',
      '2028-04-30 MONTHLY:31',
      '2028-05-31 MONTHLY',
    ])
  })

  it('counts from today without a due date, and ignores unknown rules', () => {
    expect(getNextDueDate('DAILY', null, TODAY)).toBe('2026-03-11')
    expect(getNextDueDate('HOURLY', TODAY, TODAY)).toBeNull()
  })
})

describe('buildNextOccurrence', () => {
  it('copies the task with open subtasks', () => {
    const task = makeTask({ id: 'a', recurrence_rule: 'WEEKLY', due_date: TODAY, is_my_day_date: TODAY, priority: 2 })
    const subtask = makeTask({ id: 'b', parent_task_id: 'a', is_completed: true, completed_at: 'x' })
    const [next, nextSubtask] = buildNextOccurrence(task, [subtask], TODAY)

    expect(next).toMatchObject({ due_date: '2026-03-17', is_my_day_date: null, priority: 2, recurrence_rule: 'WEEKLY' })
    expect(next.id).not.toBe('a')
    expect(nextSubtask).toMatchObject({ parent_task_id: next.id, is_completed: false, completed_at: null })
  })

  it('returns nothing for a task that does not repeat', () => {
    expect(buildNextOccurrence(makeTask({ id: 'a' }), [], TODAY)).toEqual([])
  })
})
