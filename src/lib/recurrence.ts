import { addDays, addMonths, addWeeks, getDaysInMonth, parseISO, setDate, startOfMonth } from 'date-fns'
import type { Task } from './database.types'
import { toDateString } from './dates'

type Step = (start: Date, amount: number, day: number) => Date

const STEP: Record<string, Step> = {
  DAILY: (start, amount) => addDays(start, amount),
  WEEKLY: (start, amount) => addWeeks(start, amount),
  MONTHLY: (start, amount, day) => {
    const month = addMonths(startOfMonth(start), amount)
    return setDate(month, Math.min(day, getDaysInMonth(month)))
  },
}

/** 'DAILY', 'WEEKLY' or 'MONTHLY', also for a rule that carries a day such as 'MONTHLY:31'. */
export function getRepeatName(rule: string): string {
  return rule.toUpperCase().split(':')[0]
}

/**
 * The first date after `today` that lies on the task's schedule, and the rule for the copy due then.
 * Missed dates are skipped, so a daily task that is a week late moves to tomorrow. A task for the 31st
 * is due on the 28th in February. Its rule then becomes 'MONTHLY:31', so that March has the 31st again.
 * Returns null for an unknown rule.
 */
export function getNextRepeat(
  rule: string,
  dueDate: string | null,
  today: string
): { due_date: string; recurrence_rule: string } | null {
  const name = getRepeatName(rule)
  const step = STEP[name]
  if (!step) return null

  const start = parseISO(dueDate ?? today)
  const day = Number(rule.split(':')[1]) || start.getDate()
  for (let n = 1; ; n++) {
    const next = step(start, n, day)
    const due_date = toDateString(next)
    if (due_date <= today) continue
    const isShortMonth = name === 'MONTHLY' && next.getDate() < day
    return { due_date, recurrence_rule: isShortMonth ? `${name}:${day}` : name }
  }
}

/** The next copy of a repeating task followed by unchecked copies of its subtasks. Empty if it does not repeat. */
export function buildNextOccurrence(task: Task, subtasks: Task[], today: string): Task[] {
  if (!task.recurrence_rule) return []
  const repeat = getNextRepeat(task.recurrence_rule, task.due_date, today)
  if (!repeat) return []

  const now = new Date().toISOString()
  const fresh = {
    is_completed: false,
    completed_at: null,
    deleted_at: null,
    is_my_day_date: null,
    created_at: now,
    updated_at: now,
  }
  const next: Task = { ...task, ...fresh, ...repeat, id: crypto.randomUUID() }

  return [
    next,
    ...subtasks.map((s) => ({ ...s, ...fresh, id: crypto.randomUUID(), parent_task_id: next.id, due_date: null })),
  ]
}
