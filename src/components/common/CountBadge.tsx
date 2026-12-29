import React from 'react'
import { cn } from '../../lib/utils'

export interface CountBadgeProps {
  children: React.ReactNode
  isActive?: boolean
  className?: string
}

/** A number behind a name. Always equally high, also when it is highlighted, or the rows below would move. */
export const CountBadge: React.FC<CountBadgeProps> = ({ children, isActive = false, className }) => (
  <span
    className={cn(
      'inline-flex items-center justify-center flex-shrink-0 h-[22px] min-w-[26px] px-1.5 rounded-full border text-[11px] font-bold tabular-nums whitespace-nowrap transition-colors',
      isActive
        ? 'bg-lavender-accent/25 text-lavender-accent dark:text-[#E4DBF7] border-lavender-accent/35'
        : 'bg-ink/[0.06] text-ink-muted border-transparent',
      className
    )}
  >
    {children}
  </span>
)
