import React from 'react'
import { cn } from '../../lib/utils'

export interface FilterChipProps {
  /** `choice` is switched on and off, `add` creates something, `clear` takes the choices back. */
  kind?: 'choice' | 'add' | 'clear'
  isSelected?: boolean
  title?: string
  onClick: () => void
  children: React.ReactNode
}

/** A small round button in a row of folders or tags. */
export const FilterChip: React.FC<FilterChipProps> = ({ kind = 'choice', isSelected, title, onClick, children }) => (
  <button
    type="button"
    title={title}
    aria-pressed={isSelected}
    onClick={onClick}
    className={cn(
      'max-w-[min(100%,14rem)] h-8 inline-flex items-center gap-1.5 px-3 rounded-full text-xs font-semibold border whitespace-nowrap transition-colors duration-150 select-none cursor-pointer',
      kind === 'add' && 'border-dashed border-lavender-accent/40 text-lavender-accent hover:bg-lavender-accent/15',
      kind === 'clear' && 'border-rose-500/20 bg-rose-500/10 text-rose-600 dark:text-rose-300 hover:bg-rose-500/20',
      kind === 'choice' &&
        (isSelected
          ? 'border-transparent bg-accent text-on-accent shadow-xs'
          : 'border-glass-border bg-surface text-ink-muted hover:text-ink hover:bg-surface-elevated')
    )}
  >
    {children}
  </button>
)
