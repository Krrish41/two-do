import React, { useId } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Appearing } from '../common/Appearing'
import { ChevronDownIcon, CheckIcon } from '../icons'
import { usePopover } from '../../hooks/usePopover'
import { cn } from '../../lib/utils'

export interface DropdownOption<T = string> {
  value: T
  label: string
  icon?: React.ReactNode
}

export interface GlassDropdownProps<T = string> {
  options: DropdownOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Shown in grey as long as the value is empty */
  placeholder: string
  /** Names the button together with the chosen option, for screen readers */
  'aria-labelledby'?: string
  className?: string
  size?: 'sm' | 'md'
  onOpenChange?: (isOpen: boolean) => void
  actionItem?: {
    label: string
    icon?: React.ReactNode
    onClick: () => void
  }
}

export function GlassDropdown<T extends string = string>({
  options,
  value,
  onChange,
  placeholder,
  'aria-labelledby': labelledBy,
  className,
  size = 'sm',
  onOpenChange,
  actionItem,
}: GlassDropdownProps<T>) {
  const { isOpen, setOpen, containerRef, panelRef } = usePopover(onOpenChange)
  const valueId = useId()

  const selectedOption = options.find((opt) => opt.value === value)

  const handleSelect = (val: T) => {
    onChange(val)
    setOpen(false)
  }

  const handleAction = () => {
    setOpen(false)
    actionItem?.onClick()
  }

  const sizeClasses = {
    sm: 'h-8 px-3 text-xs rounded-xl gap-2',
    md: 'h-9 px-3 text-xs rounded-xl gap-2',
  }[size]

  return (
    <div
      ref={containerRef}
      className={cn(
        'relative inline-block w-full text-left select-none',
        isOpen ? 'z-50' : 'z-auto',
        className
      )}
    >
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-labelledby={labelledBy && `${labelledBy} ${valueId}`}
        className={cn(
          'w-full flex items-center justify-between font-semibold transition-all duration-200 border',
          'bg-surface hover:bg-surface-elevated text-ink border-glass-border shadow-xs',
          isOpen && 'ring-2 ring-lavender-accent/30 border-lavender-accent',
          sizeClasses
        )}
      >
        <div className="flex items-center gap-2 truncate">
          <div id={valueId} className="flex items-center gap-1.5 truncate">
            {selectedOption?.icon && <span className="flex-shrink-0">{selectedOption.icon}</span>}
            {selectedOption && value ? (
              <span className="truncate">{selectedOption.label}</span>
            ) : (
              <span className="truncate text-ink-muted font-normal">{placeholder}</span>
            )}
          </div>
        </div>

        <ChevronDownIcon
          size={14}
          className={cn(
            'text-ink-muted flex-shrink-0 transition-transform duration-200 ml-1.5',
            isOpen && 'rotate-180 text-lavender-accent'
          )}
        />
      </button>

      {/* Glass Panel Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <Appearing
            ref={panelRef}
            from="translateY(6px) scale(0.97)"
            className="absolute left-0 right-0 top-full mt-1.5 scroll-mb-3 z-50 min-w-[200px] max-h-64 overflow-y-auto bg-white dark:bg-[#1E1630] p-1.5 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.3)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.85)] border border-black/10 dark:border-white/15 flex flex-col gap-0.5"
          >
            {options.map((opt) => {
              const isSelected = opt.value === value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelect(opt.value)}
                  className={cn(
                    'w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors text-left',
                    isSelected
                      ? 'bg-lavender-accent/15 text-lavender-accent'
                      : 'text-ink-muted hover:text-ink hover:bg-surface'
                  )}
                >
                  <div className="flex items-center gap-2 truncate">
                    {opt.icon && <span className="flex-shrink-0">{opt.icon}</span>}
                    <span className="truncate">{opt.label}</span>
                  </div>
                  {isSelected && <CheckIcon size={14} className="text-lavender-accent flex-shrink-0 ml-2" />}
                </button>
              )
            })}

            {actionItem && (
              <div className="pt-1 mt-1 border-t border-glass-border-subtle">
                <button
                  type="button"
                  onClick={handleAction}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-lavender-accent hover:bg-lavender-accent/15 transition-colors text-left"
                >
                  {actionItem.icon}
                  <span className="truncate">{actionItem.label}</span>
                </button>
              </div>
            )}
          </Appearing>
        )}
      </AnimatePresence>
    </div>
  )
}
