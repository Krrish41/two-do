import React, { useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { CheckIcon, CalendarIcon, SunIcon, ListIcon, HeartIcon } from '../icons'
import type { Task } from '../../lib/database.types'
import { useTaskStore } from '../../stores/taskStore'
import { useNoteStore } from '../../stores/noteStore'
import { useAuthStore } from '../../stores/authStore'
import { PriorityFlag } from './PriorityFlag'
import { RecurrenceIcon } from './RecurrenceIcon'
import { CoupleAvatar } from '../common/CoupleAvatar'
import { addWaitingText, removeWaitingText } from '../../lib/unsavedText'
import { cn } from '../../lib/utils'
import { formatDate, isOverdue, isToday } from '../../lib/dates'
import { getBucketListFolderId, getSubtaskProgress, isBucketTask } from '../../lib/taskQueries'

/** Time to see the tick, or to take it back with a second click, before the row leaves the list. */
const COMPLETE_DELAY_MS = 400

export interface TaskItemProps {
  task: Task
  today: string
  dragHandle?: React.ReactNode
}

export const TaskItem: React.FC<TaskItemProps> = React.memo(({ task, today, dragHandle }) => {
  const toggleComplete = useTaskStore((s) => s.toggleComplete)
  const setSelectedTaskId = useTaskStore((s) => s.setSelectedTaskId)
  // Plain numbers and strings from the stores: a row renders again only when its own values change
  const subtaskCount = useTaskStore((s) => getSubtaskProgress(s.tasks).get(task.id)?.total ?? 0)
  const subtasksDone = useTaskStore((s) => getSubtaskProgress(s.tasks).get(task.id)?.done ?? 0)
  const bucketListFolderId = useNoteStore((s) => getBucketListFolderId(s.folders))
  const creatorName = useAuthStore((s) => s.allUsers.find((u) => u.id === task.created_by)?.display_name)

  const [isPendingComplete, setIsPendingComplete] = useState(false)
  const takeTickBack = useRef(() => {})

  const isBucketItem = isBucketTask(task, bucketListFolderId)
  const isInMyDay = isToday(task.is_my_day_date, today)
  const isLate = isOverdue(task, today)
  const isChecked = task.is_completed || isPendingComplete

  const handleCheckboxClick = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (task.is_completed) {
      void toggleComplete(task.id)
    } else if (isPendingComplete) {
      takeTickBack.current()
    } else {
      setIsPendingComplete(true)
      const complete = async () => {
        takeTickBack.current()
        // The other person may have ticked it in this moment, and toggling would untick it again
        const isOpen = useTaskStore.getState().tasks.some((t) => t.id === task.id && !t.is_completed)
        if (isOpen) await toggleComplete(task.id)
      }
      const timer = window.setTimeout(complete, COMPLETE_DELAY_MS)
      takeTickBack.current = () => {
        window.clearTimeout(timer)
        removeWaitingText(complete)
        setIsPendingComplete(false)
      }
      // A tick right before the app is closed counts too
      addWaitingText(complete)
    }
  }

  const chip =
    'inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-muted bg-surface/70 border border-glass-border px-1.5 py-0.5 rounded-md'
  const hasChips =
    isInMyDay || isBucketItem || task.due_date || task.recurrence_rule || subtaskCount > 0 || creatorName

  return (
    <div
      onClick={() => setSelectedTaskId(task.id)}
      data-task-item="true"
      className={cn(
        'group relative flex items-center gap-3 p-3 sm:p-3.5 rounded-2xl transition-colors duration-200 cursor-pointer select-none border',
        isChecked
          ? 'opacity-60 bg-surface-subtle/50 border-glass-border-subtle'
          : 'bg-white/[0.7] dark:bg-white/[0.04] hover:bg-white/[0.9] dark:hover:bg-white/[0.07] border-white/80 dark:border-white/[0.08] hover:border-lavender-accent/40 shadow-[0_2px_8px_rgba(0,0,0,0.02)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.2)]'
      )}
    >
      {dragHandle}

      {/* Custom Apple Glass Checkbox */}
      <button
        type="button"
        onClick={handleCheckboxClick}
        className={cn(
          'relative flex-shrink-0 w-5 h-5 rounded-full flex items-center justify-center transition-all duration-200 focus:outline-none border-2',
          "after:absolute after:-inset-2.5 after:content-['']",
          isChecked
            ? 'bg-lavender-accent border-lavender-accent text-white shadow-sm'
            : 'border-[#683CB8]/40 dark:border-white/30 hover:border-lavender-accent hover:scale-105 bg-transparent'
        )}
        aria-label={isChecked ? 'Mark as incomplete' : 'Mark as complete'}
      >
        <AnimatePresence initial={false}>
          {isChecked && (
            <motion.div
              initial={{ scale: 0, rotate: -45 }}
              animate={{ scale: 1, rotate: 0 }}
              exit={{ scale: 0 }}
              transition={{ type: 'spring', stiffness: 450, damping: 25 }}
            >
              <CheckIcon size={11} className="stroke-[3]" />
            </motion.div>
          )}
        </AnimatePresence>
      </button>

      {/* Task Title & Details */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          {/* A real button, so the task can be opened with the keyboard. The click reaches the row. */}
          <button
            type="button"
            className={cn(
              'min-w-0 text-left font-medium text-sm sm:text-[15px] text-ink break-words transition-colors duration-200 leading-snug rounded focus:outline-none',
              isChecked && 'line-through text-ink-muted font-normal'
            )}
          >
            {task.title || 'Untitled'}
          </button>
          <PriorityFlag priority={task.priority} />
        </div>

        {/* Subtext and Meta Chips */}
        {hasChips && (
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            {isInMyDay && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-700 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 rounded-md">
                <SunIcon size={11} className="text-amber-500" />
                <span>Today</span>
              </span>
            )}

            {isBucketItem && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 rounded-md">
                <HeartIcon size={11} className="text-rose-500 fill-rose-500/40" />
                <span>Bucket List</span>
              </span>
            )}

            {task.due_date && (
              <span
                className={cn(
                  chip,
                  isLate && 'font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/30'
                )}
                title={isLate ? 'Overdue' : 'Due date'}
              >
                <CalendarIcon size={11} className={isLate ? 'text-rose-500' : 'text-ink-subtle'} />
                <span>{formatDate(task.due_date)}</span>
              </span>
            )}

            <RecurrenceIcon rule={task.recurrence_rule} />

            {subtaskCount > 0 && (
              <span className={chip}>
                <ListIcon size={11} className="text-ink-subtle" />
                <span>
                  {subtasksDone}/{subtaskCount}
                </span>
              </span>
            )}

            {/* Couple Mascot Avatar attribution */}
            {creatorName && (
              <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-ink-muted/80 bg-surface/50 px-1.5 py-0.5 rounded-full border border-glass-border-subtle">
                <CoupleAvatar userId={task.created_by} displayName={creatorName} size={13} />
                <span className="truncate max-w-[80px]">{creatorName}</span>
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
})
TaskItem.displayName = 'TaskItem'
