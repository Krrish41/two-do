import React from 'react'
import { cn } from '../../lib/utils'

export interface ChoiceButtonProps {
  isSelected: boolean
  onClick: () => void
  title?: string
  children: React.ReactNode
  className?: string
}

/** One of several choices next to each other in a window, such as the priorities. */
export const ChoiceButton: React.FC<ChoiceButtonProps> = ({ isSelected, onClick, title, children, className }) => (
  <button
    type="button"
    title={title}
    aria-pressed={isSelected}
    onClick={onClick}
    className={cn(
      'relative h-9 min-w-0 px-1 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors select-none cursor-pointer',
      isSelected
        ? 'bg-accent text-on-accent border-transparent shadow-xs'
        : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated',
      className
    )}
  >
    {children}
  </button>
)
