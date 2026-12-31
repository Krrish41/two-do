import React, { useEffect, useState } from 'react'
import { FlagIcon, PlusIcon } from '../icons'
import { PRIORITIES } from '../../lib/priorities'
import { cn } from '../../lib/utils'

export interface QuickAddFormProps {
  placeholder: string
  defaultPriority?: number
  /** Lower ones are not offered, for lists that do not show them. */
  lowestPriority?: number
  /** False while there is no place for a new task yet. What is typed stays in the field. */
  canAdd?: boolean
  /** Resolves to false when the task could not be added. The text then goes back into the field. */
  onAdd: (title: string, priority: number) => Promise<boolean>
  /**
   * Called when the text goes back into the field, to put the extra options back, too. It is the function from the
   * moment the task was sent, so it still knows what was chosen then.
   */
  onPutBack?: () => void
  /** Names the list. What was typed and not added is still there when the page is opened again. */
  draftKey: string
  /** Extra options, shown after the priority buttons. */
  children?: React.ReactNode
}

/** Typed and not added, by list */
const drafts = new Map<string, string>()

/** Holds the typed text itself, so typing does not render the page and its task list again. */
export const QuickAddForm: React.FC<QuickAddFormProps> = ({
  placeholder,
  defaultPriority = 0,
  lowestPriority = 0,
  canAdd = true,
  onAdd,
  onPutBack,
  draftKey,
  children,
}) => {
  const [title, setTitle] = useState(drafts.get(draftKey) ?? '')
  useEffect(() => {
    drafts.set(draftKey, title)
  }, [draftKey, title])
  const [priority, setPriority] = useState(defaultPriority)
  const canSubmit = canAdd && title.trim().length > 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return
    const submitted = title.trim()
    // Clear at once instead of after the server reply, so the next task can be typed straight away
    setTitle('')
    setPriority(defaultPriority)
    if (await onAdd(submitted, priority)) return
    // Back into the field, unless the next task is being typed already
    if (drafts.get(draftKey)) return
    drafts.set(draftKey, submitted) // for when another page is open by now
    setTitle(submitted)
    setPriority(priority)
    onPutBack?.()
  }

  return (
    <div className="relative z-20 p-3 sm:p-4 rounded-2xl bg-white/[0.7] dark:bg-[#181226]/75 border border-glass-border shadow-[0_4px_20px_rgba(0,0,0,0.03)] dark:shadow-[0_4px_24px_rgba(0,0,0,0.25)]">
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
            className="w-full bg-transparent text-sm sm:text-base font-semibold text-ink outline-none"
          />
          <button
            type="submit"
            disabled={!canSubmit}
            className={cn(
              'h-8 px-3.5 rounded-xl font-bold text-xs border transition-colors select-none flex-shrink-0 cursor-pointer',
              canSubmit
                ? 'bg-accent text-white border-transparent hover:brightness-110'
                : 'bg-surface text-ink-muted border-glass-border cursor-not-allowed opacity-60'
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
            title="Priority"
            className="h-8 flex items-center gap-0.5 p-[3px] pl-2 rounded-xl bg-surface border border-glass-border flex-shrink-0"
          >
            <FlagIcon size={14} className="mr-0.5 text-ink-muted flex-shrink-0" />
            {PRIORITIES.filter((p) => p.value >= lowestPriority).map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPriority(p.value)}
                aria-pressed={priority === p.value}
                title={p.name}
                className={cn(
                  "relative h-full px-2 max-[359px]:px-1.5 rounded-[9px] font-bold text-[11px] transition-colors cursor-pointer after:absolute after:-inset-y-2 after:inset-x-0 after:content-['']",
                  priority === p.value
                    ? 'bg-accent text-white'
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
