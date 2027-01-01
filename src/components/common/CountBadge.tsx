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
      'inline-flex items-center justify-center flex-shrink-0 h-[22px] min-w-[26px] px-1.5 rounded-full text-[11px] font-bold tabular-nums whitespace-nowrap transition-colors',
      isActive
        ? 'bg-on-accent text-accent'
        : 'bg-count text-on-count',
      className
    )}
  >
    {children}
  </span>
)
