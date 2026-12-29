import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { CheckIcon, GripIcon, TrashIcon } from '../icons'
import { useAutosavedText } from '../../hooks/useAutosave'
import { useTaskStore } from '../../stores/taskStore'
import type { Task } from '../../lib/database.types'
import { cn } from '../../lib/utils'

export interface SubtaskItemProps {
  subtask: Task
  onDelete: (id: string) => void
}

export const SubtaskItem: React.FC<SubtaskItemProps> = ({ subtask, onDelete }) => {
  const toggleComplete = useTaskStore((s) => s.toggleComplete)
  const updateTask = useTaskStore((s) => s.updateTask)
  const title = useAutosavedText(subtask.title, async (text) =>
    text.trim() ? updateTask(subtask.id, { title: text }) : true
  )

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: subtask.id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'group flex items-center gap-2 p-2 rounded-xl bg-surface hover:bg-surface-elevated transition-colors text-xs border border-glass-border',
        isDragging && 'relative z-50 shadow-lg ring-1 ring-lavender-accent'
      )}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label="Drag subtask to reorder"
        className="touch-none p-0.5 text-ink-subtle hover:text-ink cursor-grab active:cursor-grabbing"
      >
        <GripIcon size={16} />
      </button>

      <button
        type="button"
        onClick={() => void toggleComplete(subtask.id)}
        aria-label={subtask.is_completed ? 'Mark subtask as incomplete' : 'Mark subtask as complete'}
        className={cn(
          'relative w-5 h-5 rounded-full flex items-center justify-center transition-all flex-shrink-0 checkbox-glass',
          "after:absolute after:-inset-2 after:content-['']",
          subtask.is_completed
            ? 'bg-lavender-accent border-lavender-accent text-white'
            : 'bg-surface hover:border-lavender-accent'
        )}
      >
        {subtask.is_completed && <CheckIcon size={12} className="stroke-[3]" />}
      </button>

      <input
        type="text"
        aria-label="Subtask title"
        value={title.text}
        onChange={(e) => title.change(e.target.value)}
        className={cn(
          'flex-1 min-w-0 bg-transparent text-ink outline-none font-semibold',
          subtask.is_completed && 'line-through text-ink-muted'
        )}
      />

      <button
        type="button"
        onClick={() => onDelete(subtask.id)}
        aria-label="Delete subtask"
        className="reveal-on-hover p-1.5 -my-1 text-ink-muted hover:text-rose-500"
      >
        <TrashIcon size={18} />
      </button>
    </div>
  )
}
