import React, { useState } from 'react'
import { PlusIcon } from '../icons'
import { cn } from '../../lib/utils'

const PRIORITIES = [
  { value: 0, label: 'P0', name: 'No priority' },
  { value: 1, label: 'P1', name: 'Low priority' },
  { value: 2, label: 'P2', name: 'Medium priority' },
  { value: 3, label: 'P3', name: 'Urgent' },
]

export interface QuickAddFormProps {
  placeholder: string
  defaultPriority?: number
  /** Resolves to false when the task could not be added. The text then goes back into the field. */
  onAdd: (title: string, priority: number) => Promise<boolean>
  /** Extra options, shown after the priority buttons. */
  children?: React.ReactNode
}

/** Holds the typed text itself, so typing does not render the page and its task list again. */
export const QuickAddForm: React.FC<QuickAddFormProps> = ({ placeholder, defaultPriority = 0, onAdd, children }) => {
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState(defaultPriority)
  const canSubmit = title.trim().length > 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    const submitted = title.trim()
    // Clear at once instead of after the server reply, so the next task can be typed straight away
    setTitle('')
    setPriority(defaultPriority)
    if (!(await onAdd(submitted, priority))) setTitle((current) => current || submitted)
  }

  return (
    <div className="relative z-20 p-3 sm:p-4 rounded-2xl bg-white/[0.7] dark:bg-[#181226]/75 border border-white/80 dark:border-white/[0.08] shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_24px_rgba(0,0,0,0.25)]">
      <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-full border-2 border-dashed border-lavender-accent/60 flex items-center justify-center flex-shrink-0 text-lavender-accent">
            <PlusIcon size={13} className="stroke-[2.5]" />
          </div>
          <input
            type="text"
            data-shortcut="new"
            aria-label={placeholder}
            placeholder={placeholder}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink placeholder:text-ink-muted/50 outline-none"
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className={cn(
              'px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all duration-200 select-none flex-shrink-0 cursor-pointer shadow-sm',
              canSubmit
                ? 'bg-lavender-accent text-white hover:opacity-95 active:scale-95 shadow-lavender-accent/25'
                : 'bg-surface text-ink-muted/40 border border-glass-border cursor-not-allowed opacity-50'
            )}
          >
            Add
          </button>
        </div>

        {/* Quick Options */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-glass-border-subtle select-none">
          <div
            role="group"
            aria-label="Priority"
            className="flex items-center gap-0.5 p-0.5 rounded-lg bg-surface/80 border border-glass-border flex-shrink-0"
          >
            {PRIORITIES.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPriority(p.value)}
                aria-pressed={priority === p.value}
                title={p.name}
                className={cn(
                  'h-7 sm:h-6 px-2.5 sm:px-2 rounded-md font-bold text-[11px] transition-colors cursor-pointer',
                  priority === p.value
                    ? 'bg-lavender-accent text-white shadow-sm'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          {children}
        </div>
      </form>
    </div>
  )
}
