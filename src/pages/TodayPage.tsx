import React, { useDeferredValue, useMemo, useState } from 'react'
import { parseISO } from 'date-fns'
import { SparklesIcon, CheckCheckIcon, CalendarIcon } from '../components/icons'
import { TaskList } from '../components/tasks/TaskList'
import { QuickAddForm } from '../components/tasks/QuickAddForm'
import { CreatorFilterTabs } from '../components/common/CreatorFilterTabs'
import { Fold } from '../components/common/Fold'
import { NotLoaded } from '../components/common/NotLoaded'
import { PageLayout } from '../components/layout/PageLayout'
import { useTaskStore } from '../stores/taskStore'
import { useAuthStore } from '../stores/authStore'
import { useBucketList } from '../hooks/useBucketList'
import { useIsAnimated } from '../hooks/useIsAnimated'
import { useToday } from '../hooks/useToday'
import { getLoadState } from '../lib/loadState'
import { isBucketTask, isInTodayView, isOnTodayPage, sortByCompletedAt, sortTasks } from '../lib/taskQueries'
import type { Task } from '../lib/database.types'
import { cn, orUntitled } from '../lib/utils'

export const TodayPage: React.FC = () => {
  const tasks = useTaskStore((s) => s.tasks)
  const loadState = useTaskStore(getLoadState)
  const addTask = useTaskStore((s) => s.addTask)
  const updateTask = useTaskStore((s) => s.updateTask)
  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)
  const bucketList = useBucketList()
  const today = useToday()

  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the lists follow as soon as they are ready
  const listCreator = useDeferredValue(creatorFilter)
  const isAnimated = useIsAnimated(listCreator)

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
    const onPage = byCreator.filter((t) => isOnTodayPage(t, today))
    const open = onPage.filter((t) => !t.is_completed)
    const isIdea = (t: Task) =>
      !t.is_completed && !isOnTodayPage(t, today) && !isBucketTask(t, bucketList.folderId)

    return {
      // Of both people: the box with the progress must not come and go above the tabs while switching
      hasTasksToday: topLevel.some((t) => isOnTodayPage(t, today)),
      pending: open.filter((t) => isInTodayView(t, today)),
      overdue: open.filter((t) => !isInTodayView(t, today)),
      completed: sortByCompletedAt(onPage.filter((t) => t.is_completed)),
      // Backlog ideas for today, without bucket list dreams. So not before it is known which tasks those are.
      suggested: bucketList.state === 'loaded' ? byCreator.filter(isIdea).slice(0, 3) : [],
    }
  }, [tasks, today, listCreator, authorizedUser, partnerUser, bucketList.folderId, bucketList.state])

  const total = pending.length + overdue.length + completed.length
  const completionPercent = total > 0 ? Math.round((completed.length / total) * 100) : 0

  const handleAdd = async (title: string, priority: number) => {
    // Among the other person's tasks the new one would not show up
    if (creatorFilter === 'partner') setCreatorFilter('all')
    return (await addTask({ title, priority, is_my_day_date: today, due_date: today })) !== null
  }

  const getEmptyMessage = () => {
    if (overdue.length > 0) return 'Nothing else planned for today'
    if (completed.length > 0) return 'All done for today!'
    // Of both people together there is something, only not of the chosen one
    return hasTasksToday ? 'No tasks for today on this tab' : 'You have a clear day ahead!'
  }

  const progress = hasTasksToday && (
    <div className="h-[42px] w-full lg:w-auto flex items-center gap-3 px-3.5 rounded-2xl bg-surface border border-glass-border text-[13px] font-bold tabular-nums whitespace-nowrap">
      <span className="text-ink">
        {completed.length} of {total} done
      </span>
      <div
        role="progressbar"
        aria-label="Done today"
        aria-valuenow={completionPercent}
        className="flex-1 lg:flex-none lg:w-36 h-2 rounded-full bg-ink/10 overflow-hidden"
      >
        <div
          className="h-full w-full origin-left bg-gradient-to-r from-lavender-accent to-skyblue-accent transition-transform duration-500"
          style={{ transform: `scaleX(${completionPercent / 100})` }}
        />
      </div>
      <span className="w-9 text-right text-lavender-accent">{completionPercent}%</span>
    </div>
  )

  return (
    <PageLayout
      title="Today"
      subtitle={parseISO(today).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
      hasSubtitleOnPhones
      actions={progress}
    >
      <QuickAddForm
        placeholder="Add a task for today..."
        draftKey={`${authorizedUser?.id} today`}
        onAdd={handleAdd}
      />

      {/* Filter Tabs with Nicknames & Mascot Avatars */}
      <CreatorFilterTabs value={creatorFilter} onChange={setCreatorFilter} />

      <NotLoaded state={loadState} name="tasks" className="flex flex-col gap-2.5" placeholderClassName="h-[62px]" />

      {/* Overdue Section */}
      <section className="-mt-[--gap] flex flex-col">
        <Fold isAnimated={isAnimated} className="pt-[--gap] pb-2.5">
          {overdue.length > 0 && (
            <h2 className="flex items-center gap-2 text-xs font-bold text-ink-muted">
              <CalendarIcon size={16} className="text-rose-500" />
              <span>Overdue ({overdue.length})</span>
            </h2>
          )}
        </Fold>
        <TaskList tasks={overdue} pageSize={10} view={listCreator} />
      </section>

      {/* Pending Tasks Section */}
      <TaskList
        tasks={pending}
        view={listCreator}
        sortable
        emptyMessage={getEmptyMessage()}
        emptySubtext={
          suggested.length > 0 ? 'Add a task above, or pick one of the suggestions below.' : 'Add a task above to plan your day.'
        }
      />

      {/* Suggested from Backlog */}
      <Fold isAnimated={isAnimated} className="-mt-[--gap] pt-[--gap]">
        {suggested.length > 0 && pending.length < 4 && (
          <div className="mt-2 p-4 rounded-2xl glass-panel-subtle flex flex-col gap-3">
            <div className="text-xs font-bold text-ink-muted flex items-center gap-2">
              <SparklesIcon size={16} className="text-lavender-accent" />
              <span>Suggestions from All Tasks</span>
            </div>

            {/* Phones have one idea per line. With fewer of them the box gets lower as fast as the new row slides open. */}
            <div
              className={cn(
                'grid grid-cols-1 lg:grid-cols-3 gap-2 content-start overflow-hidden h-[calc(var(--ideas)*3.25rem-0.5rem)] lg:h-11',
                isAnimated && 'transition-[height] duration-200 ease-out'
              )}
              style={{ '--ideas': suggested.length } as React.CSSProperties}
            >
              {suggested.map((t) => (
                <div
                  key={t.id}
                  className="h-11 flex items-center justify-between gap-2 pl-3.5 pr-2 rounded-xl bg-surface border border-glass-border text-xs"
                >
                  <span className="font-semibold text-ink truncate">{orUntitled(t.title)}</span>
                  <button
                    type="button"
                    onClick={() => void updateTask(t.id, { is_my_day_date: today })}
                    aria-label={`Add "${orUntitled(t.title)}" to today`}
                    className="relative h-7 px-2.5 rounded-lg bg-lavender-accent/15 hover:bg-accent text-lavender-accent hover:text-white font-bold transition-colors flex-shrink-0 cursor-pointer after:absolute after:-inset-2 after:content-['']"
                  >
                    + Today
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </Fold>

      {/* Completed Section */}
      <div className="-mt-[--gap] flex flex-col">
        <Fold isAnimated={isAnimated} className="pt-[--gap] pb-3">
          {completed.length > 0 && (
            <div className="mt-4 pt-4 border-t border-glass-border-subtle flex items-center gap-2 text-xs font-bold text-ink-muted">
              <CheckCheckIcon size={16} className="text-emerald-500" />
              <span>Completed today ({completed.length})</span>
            </div>
          )}
        </Fold>
        <TaskList tasks={completed} pageSize={30} view={listCreator} />
      </div>
    </PageLayout>
  )
}
