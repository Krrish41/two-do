import { addDays, addMonths, addWeeks, parseISO } from 'date-fns'
import type { Task } from './database.types'
import { toDateString } from './dates'

const STEP: Record<string, (date: Date, amount: number) => Date> = {
  DAILY: addDays,
  WEEKLY: addWeeks,
  MONTHLY: addMonths,
}

/**
 * First date after `today` that lies on the task's schedule. Missed dates are skipped, so a
 * daily task that is a week late moves to tomorrow. Returns null for an unknown rule.
 */
export function getNextDueDate(rule: string, dueDate: string | null, today: string): string | null {
  const step = STEP[rule.toUpperCase()]
  if (!step) return null

  const start = parseISO(dueDate ?? today)
  // Always step from the start date: adding one month at a time would turn the 31st into the 28th.
  for (let n = 1; ; n++) {
    const next = toDateString(step(start, n))
    if (next > today) return next
  }
}

/** The next copy of a repeating task followed by unchecked copies of its subtasks. Empty if it does not repeat. */
export function buildNextOccurrence(task: Task, subtasks: Task[], today: string): Task[] {
  if (!task.recurrence_rule) return []
  const dueDate = getNextDueDate(task.recurrence_rule, task.due_date, today)
  if (!dueDate) return []

  const now = new Date().toISOString()
  const fresh = {
    is_completed: false,
    completed_at: null,
    deleted_at: null,
    is_my_day_date: null,
    created_at: now,
    updated_at: now,
  }
  const next: Task = { ...task, ...fresh, id: crypto.randomUUID(), due_date: dueDate }

  return [
    next,
    ...subtasks.map((s) => ({ ...s, ...fresh, id: crypto.randomUUID(), parent_task_id: next.id, due_date: null })),
  ]
}
