import React from 'react'
import { cn } from '../../lib/utils'

export interface BrokenEntryProps {
  name: 'task' | 'note'
  /** The size of an entry in this list */
  className: string
}

/** In place of a task or note that cannot be drawn, so that the rest of the list stays. */
export const BrokenEntry: React.FC<BrokenEntryProps> = ({ name, className }) => (
  <div
    className={cn(
      'flex items-center px-4 rounded-2xl bg-surface border border-glass-border text-xs font-medium text-ink-muted',
      className
    )}
  >
    This {name} couldn't be shown.
  </div>
)
