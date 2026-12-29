import React, { useDeferredValue, useMemo, useState } from 'react'
import { parseISO } from 'date-fns'
import { SunIcon, SparklesIcon, CheckCheckIcon, CalendarIcon } from '../components/icons'
import { TaskList } from '../components/tasks/TaskList'
import { QuickAddForm } from '../components/tasks/QuickAddForm'
import { CreatorFilterTabs } from '../components/common/CreatorFilterTabs'
import { CollapsingHeader } from '../components/layout/CollapsingHeader'
import { useTaskStore } from '../stores/taskStore'
import { useNoteStore } from '../stores/noteStore'
import { useAuthStore } from '../stores/authStore'
import { useToday } from '../hooks/useToday'
import { isOverdue } from '../lib/dates'
import {
  getBucketListFolderId,
  isBucketTask,
  isInTodayView,
  sortByCompletedAt,
  sortTasks,
} from '../lib/taskQueries'

export const TodayPage: React.FC = () => {
  const tasks = useTaskStore((s) => s.tasks)
  const addTask = useTaskStore((s) => s.addTask)
  const updateTask = useTaskStore((s) => s.updateTask)
  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)
  const bucketListFolderId = useNoteStore((s) => getBucketListFolderId(s.folders))
  const today = useToday()

  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the lists follow as soon as they are ready
  const listCreator = useDeferredValue(creatorFilter)

  const { pending, completed, overdue, suggested, hasTasksToday } = useMemo(() => {
    const topLevel = sortTasks(
      tasks.filter((t) => !t.parent_task_id && t.deleted_at === null),
      'position',
      'asc'
    )
    const byCreator = topLevel.filter((t) => {
      if (listCreator === 'mine') return t.created_by === authorizedUser?.id
      if (listCreator === 'partner') return t.created_by === partnerUser?.id
      return true
    })
    const inToday = byCreator.filter((t) => isInTodayView(t, today))

    return {
      // Of both people: the box with the progress must not come and go above the tabs while switching
      hasTasksToday: topLevel.some((t) => isInTodayView(t, today)),
      pending: inToday.filter((t) => !t.is_completed),
      completed: sortByCompletedAt(inToday.filter((t) => t.is_completed)),
      overdue: byCreator.filter((t) => isOverdue(t, today) && !isInTodayView(t, today)),
      // Backlog ideas for today, without bucket list dreams
      suggested: byCreator
        .filter(
          (t) =>
            !t.is_completed &&
            !isInTodayView(t, today) &&
            !isOverdue(t, today) &&
            !isBucketTask(t, bucketListFolderId)
        )
        .slice(0, 3),
    }
  }, [tasks, today, listCreator, authorizedUser, partnerUser, bucketListFolderId])

  const total = pending.length + completed.length
  const completionPercent = total > 0 ? Math.round((completed.length / total) * 100) : 0

  const handleAdd = async (title: string, priority: number) => {
    // Among the other person's tasks the new one would not show up
    if (creatorFilter === 'partner') setCreatorFilter('all')
    return (await addTask({ title, priority, is_my_day_date: today, due_date: today })) !== null
  }

  const currentDateFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(parseISO(today))

  return (
    <div className="flex flex-col max-w-4xl mx-auto pb-32 sm:pb-16">
      {/* Mobile Collapsing Large-Title Header (<768px) */}
      <CollapsingHeader title="Today" />

      {/* Main Page Content */}
      <div className="flex flex-col gap-2.5 sm:gap-4 px-3.5 sm:px-0 pt-1 sm:pt-0">
        {/* Header Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3">
          <div>
            <div className="hidden sm:flex items-center gap-2 text-lavender-accent font-bold text-xs uppercase tracking-wider mb-1">
              <SunIcon size={16} />
              <span>Daily Focus</span>
            </div>
            <h1 className="hidden md:block text-xl sm:text-3xl font-extrabold text-ink tracking-tight">Today</h1>
            <p className="text-xs text-ink-muted">{currentDateFormatted}</p>
          </div>

          {/* Daily Progress Gauge */}
          {hasTasksToday && (
            <div className="flex items-center gap-3 glass-panel-subtle p-2.5 sm:p-3 rounded-2xl border border-glass-border self-start sm:self-auto">
              <div className="flex flex-col text-right">
                <div className="flex items-center justify-between text-xs font-bold text-ink mb-1">
                  <span>Daily Completion</span>
                  <span className="text-lavender-accent ml-2">{completionPercent}%</span>
                </div>
                <div className="w-32 sm:w-36 h-2 rounded-full bg-surface overflow-hidden border border-glass-border-subtle">
                  <div
                    className="h-full bg-gradient-to-r from-lavender-accent to-skyblue-accent transition-all duration-500 rounded-full"
                    style={{ width: `${completionPercent}%` }}
                  />
                </div>
              </div>
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-lavender-accent/15 flex items-center justify-center text-lavender-accent flex-shrink-0">
                <SparklesIcon size={16} />
              </div>
            </div>
          )}
        </div>

        <QuickAddForm placeholder="What do you want to accomplish?" onAdd={handleAdd}>
          <div className="ml-auto text-[11px] font-semibold text-ink-muted flex items-center gap-1.5">
            <SunIcon size={12} className="text-lavender-accent" />
            <span>Scheduled for today</span>
          </div>
        </QuickAddForm>

        {/* Filter Tabs with Nicknames & Mascot Avatars */}
        <CreatorFilterTabs
          value={creatorFilter}
          onChange={setCreatorFilter}
          allLabel="All Tasks"
        />

        {/* Overdue Section */}
        {overdue.length > 0 && (
          <section className="flex flex-col gap-2.5">
            <h2 className="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400">
              <CalendarIcon size={16} />
              <span>Overdue ({overdue.length})</span>
            </h2>
            <TaskList tasks={overdue} pageSize={10} view={listCreator} />
          </section>
        )}

        {/* Pending Tasks Section */}
        <TaskList
          tasks={pending}
          view={listCreator}
          sortable
          emptyMessage={overdue.length > 0 ? 'Nothing else planned for today' : 'You have a clear day ahead!'}
          emptySubtext="Add tasks above to organize your day, or pick suggestions below."
        />

        {/* Suggested from Backlog */}
        {suggested.length > 0 && pending.length < 4 && (
          <div className="mt-2 p-4 rounded-3xl glass-panel-subtle flex flex-col gap-3 border border-glass-border">
            <div className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
              <SparklesIcon size={14} className="text-lavender-accent" />
              <span>Suggestions from Backlog</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-2">
              {suggested.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between p-2.5 rounded-2xl bg-surface border border-glass-border text-xs"
                >
                  <span className="font-semibold text-ink truncate pr-2">{t.title}</span>
                  <button
                    type="button"
                    onClick={() => void updateTask(t.id, { is_my_day_date: today })}
                    aria-label={`Add "${t.title}" to today`}
                    className="px-2 py-0.5 rounded-lg bg-lavender-accent/15 hover:bg-lavender-accent text-lavender-accent hover:text-white font-bold transition-colors flex-shrink-0"
                  >
                    + Today
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Completed Section */}
        {completed.length > 0 && (
          <div className="mt-4 pt-4 border-t border-glass-border-subtle flex flex-col gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCheckIcon size={16} />
              <span>Completed Today ({completed.length})</span>
            </div>
            <TaskList tasks={completed} pageSize={30} view={listCreator} />
          </div>
        )}
      </div>
    </div>
  )
}
