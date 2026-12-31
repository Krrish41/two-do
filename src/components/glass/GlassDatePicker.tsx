import React, { useId, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import {
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  isSameMonth,
  isSameDay,
  addDays,
  isToday,
  parseISO,
} from 'date-fns'
import { CalendarIcon, ChevronDownIcon, ChevronRightIcon, CloseIcon } from '../icons'
import { Appearing } from '../common/Appearing'
import { usePopover } from '../../hooks/usePopover'
import { formatDate, formatFullDate, formatMonth, toDateString } from '../../lib/dates'
import { cn } from '../../lib/utils'

export interface GlassDatePickerProps {
  value?: string | null // 'YYYY-MM-DD'
  onChange: (date: string | null) => void
  placeholder?: string
  /** Names the button together with the chosen date, for screen readers */
  'aria-labelledby'?: string
  className?: string
  onOpenChange?: (isOpen: boolean) => void
}

export const GlassDatePicker: React.FC<GlassDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'Due Date',
  'aria-labelledby': labelledBy,
  className,
  onOpenChange,
}) => {
  const { isOpen, setOpen, containerRef, panelRef } = usePopover(onOpenChange)
  const valueId = useId()
  const [currentMonth, setCurrentMonth] = useState<Date>(
    value ? parseISO(value) : new Date()
  )

  const changeOpen = (next: boolean) => {
    // Always start on the month of the chosen date, not where the calendar was left last time
    if (next) setCurrentMonth(value ? parseISO(value) : new Date())
    setOpen(next)
  }

  const selectedDate = value ? parseISO(value) : null

  // Generate calendar grid dates
  const monthStart = startOfMonth(currentMonth)
  const monthEnd = endOfMonth(monthStart)
  const startDate = startOfWeek(monthStart)
  const endDate = endOfWeek(monthEnd)

  const rows: Date[][] = []
  let days: Date[] = []
  let day = startDate

  while (day <= endDate) {
    for (let i = 0; i < 7; i++) {
      days.push(day)
      day = addDays(day, 1)
    }
    rows.push(days)
    days = []
  }

  const handleDateSelect = (d: Date) => {
    onChange(toDateString(d))
    changeOpen(false)
  }

  const handleClear = () => {
    onChange(null)
    changeOpen(false)
  }

  const formattedDisplay = selectedDate
    ? isToday(selectedDate)
      ? 'Today'
      : formatDate(value)
    : null

  return (
    <div ref={containerRef} className={cn('relative inline-block text-left select-none', isOpen && 'z-50', className)}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => changeOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-labelledby={labelledBy && `${labelledBy} ${valueId}`}
        className={cn(
          'w-full h-8 px-3 text-xs rounded-xl gap-2 flex items-center justify-between font-semibold transition-all duration-200 border',
          'bg-surface hover:bg-surface-elevated text-ink border-glass-border shadow-xs',
          isOpen && 'ring-2 ring-lavender-accent/30 border-lavender-accent',
          // Room for the cross, which lies over the button
          selectedDate && 'pr-7'
        )}
      >
        <div id={valueId} className="flex items-center gap-1.5 min-w-0">
          <CalendarIcon size={14} className={cn('flex-shrink-0', selectedDate ? 'text-lavender-accent' : 'text-ink-muted')} />
          {formattedDisplay ? (
            <span className="truncate text-ink font-semibold">{formattedDisplay}</span>
          ) : (
            <span className="truncate text-ink-muted font-normal">{placeholder}</span>
          )}
        </div>

        {!selectedDate && (
          <ChevronDownIcon
            size={14}
            className={cn(
              'text-ink-muted flex-shrink-0 transition-transform duration-200 ml-1',
              isOpen && 'rotate-180 text-lavender-accent'
            )}
          />
        )}
      </button>
      {selectedDate && (
        <button
          type="button"
          onClick={handleClear}
          className="absolute right-1 top-4 -translate-y-1/2 p-0.5 rounded-full text-ink-muted hover:text-ink hover:bg-surface transition-colors after:absolute after:-inset-1.5 after:content-['']"
          title="Clear date"
          aria-label="Clear date"
        >
          <CloseIcon size={16} />
        </button>
      )}

      {/* Glass Calendar Popover */}
      <AnimatePresence>
        {isOpen && (
          <Appearing
            ref={panelRef}
            from="translateY(6px) scale(0.97)"
            className="absolute left-0 top-full mt-2 scroll-mb-3 z-[70] w-[275px] bg-white dark:bg-[#1E1630] p-3.5 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.25)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.9)] border border-black/10 dark:border-white/15 flex flex-col gap-2.5"
          >
            {/* Month & Year Navigation Header */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                className="p-1.5 rounded-xl hover:bg-surface text-ink-muted hover:text-ink transition-colors"
                title="Previous Month"
                aria-label="Previous month"
              >
                <ChevronDownIcon size={16} className="rotate-90" />
              </button>

              <span className="font-bold text-xs sm:text-sm text-ink tracking-tight">
                {formatMonth(currentMonth)}
              </span>

              <button
                type="button"
                onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                className="p-1.5 rounded-xl hover:bg-surface text-ink-muted hover:text-ink transition-colors"
                title="Next Month"
                aria-label="Next month"
              >
                <ChevronRightIcon size={16} />
              </button>
            </div>

            {/* Days of the Week Header */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-ink-muted uppercase">
              {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            {/* Dates Grid */}
            <div className="flex flex-col gap-1">
              {rows.map((row, rIdx) => (
                <div key={rIdx} className="grid grid-cols-7 gap-1">
                  {row.map((d, dIdx) => {
                    const isSelected = selectedDate ? isSameDay(d, selectedDate) : false
                    const isCurrentMonth = isSameMonth(d, currentMonth)
                    const isTodayDate = isToday(d)

                    return (
                      <button
                        key={dIdx}
                        type="button"
                        // The days of the months before and after are only there to fill the weeks
                        disabled={!isCurrentMonth}
                        onClick={() => handleDateSelect(d)}
                        aria-label={formatFullDate(d)}
                        aria-pressed={isSelected}
                        className={cn(
                          'w-8 h-8 rounded-xl text-xs font-semibold flex items-center justify-center transition-all',
                          !isCurrentMonth && 'opacity-25',
                          isSelected
                            ? 'bg-accent text-white font-bold'
                            : isTodayDate
                            ? 'border border-lavender-accent text-lavender-accent font-bold hover:bg-surface'
                            : 'text-ink hover:bg-surface-elevated'
                        )}
                      >
                        {d.getDate()}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>

            {/* Quick Presets Footer */}
            <div className="flex items-center justify-between pt-2 border-t border-glass-border-subtle text-[11px] font-semibold text-ink-muted">
              <button
                type="button"
                onClick={() => handleDateSelect(new Date())}
                className="px-2 py-1 rounded-lg hover:bg-surface hover:text-lavender-accent transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleDateSelect(addDays(new Date(), 1))}
                className="px-2 py-1 rounded-lg hover:bg-surface hover:text-lavender-accent transition-colors"
              >
                Tomorrow
              </button>
              <button
                type="button"
                onClick={() => handleDateSelect(addDays(new Date(), 7))}
                className="px-2 py-1 rounded-lg hover:bg-surface hover:text-lavender-accent transition-colors"
              >
                Next Week
              </button>
              {selectedDate && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-2 py-1 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  Clear
                </button>
              )}
            </div>
          </Appearing>
        )}
      </AnimatePresence>
    </div>
  )
}
