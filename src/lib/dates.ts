import { format, parseISO } from 'date-fns'

/** Local calendar date as 'YYYY-MM-DD'. Never use toISOString() for this: it returns the UTC date. */
export function toDateString(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function getTodayDateString(): string {
  return toDateString(new Date())
}

export function isToday(dateString: string | null | undefined, today = getTodayDateString()): boolean {
  return Boolean(dateString) && dateString!.slice(0, 10) === today
}

export function isOverdue(
  task: { due_date: string | null; is_completed: boolean },
  today = getTodayDateString()
): boolean {
  return Boolean(task.due_date) && !task.is_completed && task.due_date!.slice(0, 10) < today
}

/** 'Dec 28' in the user's locale. parseISO reads a date-only string as local time, so the day never shifts. */
export function formatDate(dateString: string | null | undefined): string {
  if (!dateString) return ''
  const date = parseISO(dateString)
  if (Number.isNaN(date.getTime())) return dateString
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
