import React from 'react'
import { CoupleAvatar } from './CoupleAvatar'
import { useAuthStore } from '../../stores/authStore'
import { cn } from '../../lib/utils'

export interface CreatorFilterTabsProps {
  value: 'all' | 'mine' | 'partner'
  onChange: (val: 'all' | 'mine' | 'partner') => void
  allLabel?: string
}

export const CreatorFilterTabs: React.FC<CreatorFilterTabsProps> = ({
  value,
  onChange,
  allLabel = 'All Tasks',
}) => {
  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)

  const items = [
    { id: 'all' as const, label: allLabel, avatar: null },
    ...(authorizedUser
      ? [
          {
            id: 'mine' as const,
            label: authorizedUser.display_name,
            avatar: (
              <CoupleAvatar
                userId={authorizedUser.id}
                displayName={authorizedUser.display_name}
                size={14}
                className="flex-shrink-0"
              />
            ),
          },
        ]
      : []),
    ...(partnerUser
      ? [
          {
            id: 'partner' as const,
            label: partnerUser.display_name,
            avatar: (
              <CoupleAvatar
                userId={partnerUser.id}
                displayName={partnerUser.display_name}
                size={14}
                className="flex-shrink-0"
              />
            ),
          },
        ]
      : []),
  ]

  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === value)
  )

  return (
    <div className="relative flex w-full items-center gap-1 p-1 rounded-[22px] bg-slate-200/75 dark:bg-white/[0.05] border border-black/5 dark:border-white/[0.08] shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.25)] overflow-x-auto scrollbar-none select-none">
      {/* All tabs have the same width. A CSS transition of `transform` keeps gliding while the list below is built. */}
      <div
        aria-hidden="true"
        className="absolute left-1 top-1 h-8 rounded-[18px] bg-white dark:bg-white/[0.14] border border-white/80 dark:border-white/20 shadow-[0_2px_8px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.22)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          width: `calc((100% - 0.5rem - ${items.length - 1} * 0.25rem) / ${items.length})`,
          transform: `translateX(calc(${selectedIndex} * (100% + 0.25rem)))`,
        }}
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
              'relative flex-1 min-w-0 h-8 px-1 sm:px-2.5 rounded-[18px] text-[11px] sm:text-xs tracking-tight transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer focus:outline-none select-none',
              isSelected ? 'text-ink font-extrabold' : 'text-ink-muted hover:text-ink font-semibold'
            )}
          >
            <span className="flex items-center justify-center gap-1 sm:gap-1.5 leading-none min-w-0">
              {item.avatar}
              <span className="whitespace-nowrap pr-0.5">{item.label}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
