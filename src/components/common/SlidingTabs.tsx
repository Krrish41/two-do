import React from 'react'
import { SlidingHighlight } from './SlidingHighlight'
import { cn } from '../../lib/utils'

export interface SlidingTabsProps<T extends string> {
  items: { id: T; label: string; icon?: React.ReactNode }[]
  value: T
  onChange: (id: T) => void
}

/** A row of equally wide tabs over the full width. */
export function SlidingTabs<T extends string>({ items, value, onChange }: SlidingTabsProps<T>) {
  return (
    <div className="relative flex w-full items-center gap-1 p-1 rounded-[22px] bg-slate-200/75 dark:bg-white/[0.05] border border-black/5 dark:border-white/[0.08] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25)] select-none">
      <SlidingHighlight
        index={Math.max(0, items.findIndex((item) => item.id === value))}
        count={items.length}
        inset="0.25rem"
        gap="0.25rem"
        className="rounded-[18px]"
      />
      {items.map((item) => {
        const isSelected = value === item.id
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(item.id)}
            className={cn(
              'relative flex-1 min-w-0 h-8 px-1 sm:px-2.5 rounded-[18px] text-[11px] sm:text-xs tracking-tight transition-colors flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer focus:outline-none',
              isSelected ? 'text-ink font-extrabold' : 'text-ink-muted hover:text-ink font-semibold'
            )}
          >
            {item.icon}
            <span className="min-w-0 truncate pr-0.5 leading-4">{item.label}</span>
          </button>
        )
      })}
    </div>
  )
}
