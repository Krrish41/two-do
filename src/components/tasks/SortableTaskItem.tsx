import React, { useMemo } from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripIcon } from '../icons'
import type { Task } from '../../lib/database.types'
import { cn } from '../../lib/utils'
import { TaskItem } from './TaskItem'

export interface SortableTaskItemProps {
  task: Task
  today: string
}

export const SortableTaskItem: React.FC<SortableTaskItemProps> = ({ task, today }) => {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  })

  // Kept stable so the row itself does not render again on every pointer move of a drag
  const dragHandle = useMemo(
    () => (
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        onClick={(e) => e.stopPropagation()}
        // Taller than it looks, but not wider: next to it starts the part of the row that scrolls the page
        className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] touch-none text-ink-subtle/50 hover:text-ink transition-colors p-0.5 -ml-1 rounded cursor-grab active:cursor-grabbing focus:outline-none opacity-40 group-hover:opacity-100 focus-visible:opacity-100"
        aria-label="Drag task to reorder"
      >
        <GripIcon size={16} />
      </button>
    ),
    [attributes, listeners, setActivatorNodeRef]
  )

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // While dragging, the row's own place turns into the outline that shows where it will land
      className={cn(isDragging && 'dnd-drop-placeholder')}
    >
      <div className={cn(isDragging && 'opacity-0')}>
        <TaskItem task={task} today={today} dragHandle={dragHandle} />
      </div>
    </div>
  )
}
