import type { Folder, Task } from './database.types'
import type { DueDateFilter, SortDirection, SortField } from '../stores/filterSortStore'
import { isOverdue, isToday, toDateString } from './dates'
import { IMPORTANT_FROM } from './priorities'
import { orUntitled, sortByName } from './utils'

const POSITION_GAP = 100
const MIN_STEP = 1e-6

// ---------------------------------------------------------------- Folders

const isBucketListFolder = (f: Folder) => f.slug === 'bucket-list' || (f.is_system && f.name === 'Bucket List')

export function getBucketListFolderId(folders: Folder[]): string | null {
  return folders.find(isBucketListFolder)?.id ?? null
}

/** Folders a person can file things in, by name. The Bucket List has its own button, so it is left out. */
export function getCustomFolders(folders: Folder[]): Folder[] {
  return sortByName(folders.filter((f) => !f.is_system && f.slug !== 'bucket-list'))
}

export function isBucketTask(task: Task, bucketListFolderId: string | null): boolean {
  return bucketListFolderId !== null && task.folder_id === bucketListFolderId
}

/** What the Recycle Bin lists. A subtask is listed on its own only while its parent is not in the bin. */
export function getDeletedTasks(tasks: Task[]): Task[] {
  const deleted = tasks.filter((t) => t.deleted_at !== null)
  const deletedIds = new Set(deleted.map((t) => t.id))
  return deleted
    .filter((t) => !t.parent_task_id || !deletedIds.has(t.parent_task_id))
    .sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!))
}

// ---------------------------------------------------------------- Counts
export interface SubtaskProgress {
  done: number
  total: number
}

const progressCache = new WeakMap<Task[], Map<string, SubtaskProgress>>()

/** Subtask totals per parent id. Computed once per tasks array and shared by every row. */
export function getSubtaskProgress(tasks: Task[]): Map<string, SubtaskProgress> {
  const cached = progressCache.get(tasks)
  if (cached) return cached

  const progress = new Map<string, SubtaskProgress>()
  for (const t of tasks) {
    if (!t.parent_task_id || t.deleted_at !== null) continue
    const entry = progress.get(t.parent_task_id) ?? { done: 0, total: 0 }
    entry.total += 1
    if (t.is_completed) entry.done += 1
    progress.set(t.parent_task_id, entry)
  }
  progressCache.set(tasks, progress)
  return progress
}

export interface TaskCounts {
  today: number
  all: number
  important: number
  bucketList: number
  completed: number
  byFolder: Record<string, number>
}

/** Badge numbers. Each one uses the same rule as the page it links to: top-level tasks only. */
export function getTaskCounts(tasks: Task[], bucketListFolderId: string | null, today: string): TaskCounts {
  const counts: TaskCounts = { today: 0, all: 0, important: 0, bucketList: 0, completed: 0, byFolder: {} }
  for (const t of tasks) {
    if (t.parent_task_id || t.deleted_at !== null) continue
    if (t.is_completed) {
      counts.completed += 1
      continue
    }
    if (isOnTodayPage(t, today)) counts.today += 1
    if (t.priority >= IMPORTANT_FROM) counts.important += 1
    if (isBucketTask(t, bucketListFolderId)) counts.bucketList += 1
    else counts.all += 1
    if (t.folder_id) counts.byFolder[t.folder_id] = (counts.byFolder[t.folder_id] ?? 0) + 1
  }
  return counts
}

// ---------------------------------------------------------------- Filters and sorting

/** Planned for today or due today */
export function isInTodayView(task: Task, today: string): boolean {
  return isToday(task.is_my_day_date, today) || isToday(task.due_date, today)
}

/** Overdue tasks are on the Today page, too. One that is ticked stays there until the day is over, like all others. */
export function isOnTodayPage(task: Task, today: string): boolean {
  if (isInTodayView(task, today) || isOverdue(task, today)) return true
  if (!task.completed_at || !isOverdue({ ...task, is_completed: false }, today)) return false
  return toDateString(new Date(task.completed_at)) === today
}

export function matchesDueDateFilter(
  task: Pick<Task, 'due_date' | 'is_completed'>,
  filter: DueDateFilter,
  today: string
): boolean {
  switch (filter) {
    case 'today':
      return isToday(task.due_date, today)
    case 'no-date':
      return task.due_date === null
    case 'overdue':
      return isOverdue(task, today)
    case 'upcoming':
      return task.due_date !== null && task.due_date > today
    default:
      return true
  }
}

export function sortTasks(tasks: Task[], field: SortField, direction: SortDirection): Task[] {
  const compare = (a: Task, b: Task) => {
    switch (field) {
      case 'title':
        return orUntitled(a.title).localeCompare(orUntitled(b.title))
      case 'created_at':
        return Date.parse(a.created_at) - Date.parse(b.created_at)
      default:
        return a.position - b.position
    }
  }
  const sign = direction === 'asc' ? 1 : -1
  // Tasks that both people add at the same moment get the same position. The id decides then, so that both see
  // the same order, also after loading again.
  return [...tasks].sort((a, b) => sign * compare(a, b) || (a.id < b.id ? -1 : 1))
}

export function sortByCompletedAt(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''))
}

// ---------------------------------------------------------------- Manual order

/** New top-level tasks go to the top of the list, new subtasks to the bottom of the checklist. */
export function getNewTaskPosition(tasks: Task[], parentId: string | null): number {
  const siblings = tasks.filter((t) => t.parent_task_id === parentId).map((t) => t.position)
  if (siblings.length === 0) return POSITION_GAP
  return parentId ? Math.max(...siblings) + POSITION_GAP : Math.min(...siblings) - POSITION_GAP
}

/**
 * Positions to store after dropping `activeId` onto `overId`. Normally that is one row, placed
 * halfway between its new neighbours. If those share a position, because both people added a task at the same
 * moment, they are spread out. No other row is touched, because each one is a request of its own.
 */
export function getReorderedPositions(siblings: Task[], activeId: string, overId: string): Map<string, number> {
  const ordered = sortTasks(siblings, 'position', 'asc')
  const from = ordered.findIndex((t) => t.id === activeId)
  const to = ordered.findIndex((t) => t.id === overId)
  if (from === -1 || to === -1 || from === to) return new Map()

  const [moved] = ordered.splice(from, 1)
  ordered.splice(to, 0, moved)

  const before = ordered[to - 1]?.position
  const after = ordered[to + 1]?.position
  const position =
    before === undefined ? after! - POSITION_GAP : after === undefined ? before + POSITION_GAP : (before + after) / 2

  const fits = (before === undefined || position > before) && (after === undefined || position < after)
  if (fits) return new Map([[activeId, position]])

  // From the moved one down to the first task that is far enough away, spread evenly over that space
  for (let end = to + 1; ; end++) {
    const parts = end - to + 1
    const next = ordered[end]?.position ?? before! + parts * POSITION_GAP
    const step = (next - before!) / parts
    if (step > MIN_STEP) return new Map(ordered.slice(to, end).map((t, i) => [t.id, before! + (i + 1) * step]))
  }
}
