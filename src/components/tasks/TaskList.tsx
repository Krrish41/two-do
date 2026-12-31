import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, usePresence, usePresenceData, useReducedMotion } from 'framer-motion'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { Task } from '../../lib/database.types'
import { TaskItem } from './TaskItem'
import { SortableTaskItem } from './SortableTaskItem'
import { useTaskStore } from '../../stores/taskStore'
import { useDrawnCount } from '../../hooks/useDrawnCount'
import { useToday } from '../../hooks/useToday'
import { BrokenEntry } from '../common/BrokenEntry'
import { EmptyState } from '../common/EmptyState'
import { ErrorBoundary } from '../common/ErrorBoundary'
import { CheckCircleIcon } from '../icons'

export interface TaskListProps {
  tasks: Task[]
  /** Allow drag and drop. Only useful while the list is shown in manual order. */
  sortable?: boolean
  /** Rows in the list at first. The rest comes with "Show more". */
  pageSize?: number
  /** Starts below the screen, so nothing of it has to be drawn at first */
  isFarDown?: boolean
  /**
   * Names the filters and the order the tasks were picked with. When it changes, the whole list is swapped in
   * one step. Only tasks that come and go within the same view slide in and out.
   */
  view?: string
  emptyMessage?: string
  emptySubtext?: string
}

// Both the same, so that everything below stays where it is when a ticked task moves from one list to the other
const ROW_MOVE: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' }
/** Of a row that is not drawn yet, with the gap below it */
const ROW_HEIGHT_PX = 84

/** Renders again only when its own task changes, not with every change in the list. */
const AnimatedRow: React.FC<{ task: Task; today: string; sortable: boolean }> = React.memo(({ task, today, sortable }) => {
  const Row = sortable ? SortableTaskItem : TaskItem
  const rowRef = useRef<HTMLDivElement>(null)
  const [isPresent, remove] = usePresence()
  // A row that slides out gets nothing new from the list. The tick that sends it away would disappear again.
  const leavingTask = useTaskStore((s) => (isPresent ? undefined : s.tasks.find((t) => t.id === task.id)))
  const shownTask = leavingTask ?? task
  const isAnimated: boolean = usePresenceData()
  const isSkipped = !isPresent && !isAnimated

  useLayoutEffect(() => {
    const row = rowRef.current
    if (!isAnimated || !row) return
    const coming = row.animate(
      [{ height: '0px', paddingBottom: '0px', opacity: 0 }, { height: `${row.offsetHeight}px` }],
      ROW_MOVE
    )
    row.style.overflow = 'hidden'
    coming.onfinish = () => {
      // Unless the row is on its way out again
      if (row.getAnimations().length === 0) row.style.overflow = ''
    }
    // Only when the row appears
  }, [])

  useLayoutEffect(() => {
    if (isPresent || isSkipped) return
    const row = rowRef.current
    if (!row) return

    const leaving = row.animate(
      [{ height: `${row.offsetHeight}px` }, { height: '0px', paddingBottom: '0px', opacity: 0 }],
      { ...ROW_MOVE, fill: 'forwards' }
    )
    row.style.overflow = 'hidden'
    // The next click is meant for the row that comes up in its place
    row.inert = true
    leaving.onfinish = () => remove()
    // The task is back before the row was gone, or the view changed in the meantime
    return () => {
      leaving.cancel()
      row.style.overflow = ''
      row.inert = false
    }
    // `remove` is a new function with every change in the list. That must not start the animation again.
  }, [isPresent, isSkipped])

  // Not in a layout effect: the list notes who is leaving only after those have run
  useEffect(() => {
    if (isSkipped) remove()
  }, [isSkipped])

  if (isSkipped) return null

  return (
    <div ref={rowRef} className="pb-2.5">
      <ErrorBoundary resetKey={shownTask} fallback={<BrokenEntry name="task" className="h-[62px]" />}>
        <Row task={shownTask} today={today} />
      </ErrorBoundary>
    </div>
  )
})
AnimatedRow.displayName = 'AnimatedRow'

export const TaskList: React.FC<TaskListProps> = React.memo(
  ({
    tasks,
    sortable = false,
    pageSize = 100,
    isFarDown,
    view = '',
    emptyMessage = 'No tasks yet',
    emptySubtext = 'Add a task above or take a well-deserved break.',
  }) => {
    const reorderTasks = useTaskStore((s) => s.reorderTasks)
    const hasLoaded = useTaskStore((s) => s.hasLoaded)
    const today = useToday()
    const prefersReducedMotion = useReducedMotion()
    const [activeTaskId, setActiveTaskId] = useState<string | null>(null)
    const [limit, setLimit] = useState(pageSize)
    const count = Math.min(tasks.length, limit)
    const { drawn, restRef } = useDrawnCount(count, isFarDown)

    const sensors = useSensors(
      useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
      useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    )

    // Null until the first load, so that the tasks do not slide in one by one when the app starts
    const shownView = useRef<string | null>(null)
    const currentView = `${view}|${limit}|${drawn}`
    // Not while a task is dragged: the places to drop it are measured when the list changes, and rows that are
    // still growing would put them all in the wrong place
    const isAnimated = shownView.current === currentView && !prefersReducedMotion && activeTaskId === null
    useEffect(() => {
      shownView.current = hasLoaded ? currentView : null
    })

    const visibleTasks = useMemo(() => tasks.slice(0, Math.min(limit, drawn)), [tasks, limit, drawn])
    const visibleIds = useMemo(() => visibleTasks.map((t) => t.id), [visibleTasks])

    const handleDragEnd = ({ active, over }: DragEndEvent) => {
      setActiveTaskId(null)
      if (over && active.id !== over.id) void reorderTasks(String(active.id), String(over.id))
    }

    if (tasks.length === 0) {
      // Until then the page shows that the list is missing
      if (!hasLoaded) return null
      return <EmptyState icon={<CheckCircleIcon size={32} />} title={emptyMessage} text={emptySubtext} />
    }

    const rows = (
      <div className="flex flex-col">
        <AnimatePresence custom={isAnimated} presenceAffectsLayout={false}>
          {visibleTasks.map((task) => (
            <AnimatedRow key={task.id} task={task} today={today} sortable={sortable} />
          ))}
        </AnimatePresence>
        {count > visibleTasks.length && (
          <div ref={restRef} style={{ height: (count - visibleTasks.length) * ROW_HEIGHT_PX }} />
        )}
        {tasks.length > count && (
          <button
            type="button"
            onClick={() => setLimit(limit + 100)}
            className="self-center px-4 py-2 rounded-xl text-xs font-bold text-lavender-accent hover:bg-lavender-accent/15 transition-colors"
          >
            Show more ({tasks.length - count})
          </button>
        )}
      </div>
    )

    if (!sortable) return rows

    const activeTask = activeTaskId ? visibleTasks.find((t) => t.id === activeTaskId) : undefined
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => setActiveTaskId(String(active.id))}
        onDragEnd={handleDragEnd}
        onDragCancel={() => setActiveTaskId(null)}
      >
        <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
          {rows}
        </SortableContext>

        {/* Floating DragOverlay */}
        <DragOverlay dropAnimation={{ duration: 200, easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)' }}>
          {activeTask ? (
            <div className="shadow-2xl ring-2 ring-lavender-accent rounded-2xl glass-panel-elevated opacity-95">
              <TaskItem task={activeTask} today={today} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
    )
  }
)
TaskList.displayName = 'TaskList'
