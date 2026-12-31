import React, { useState, useRef, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  format,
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
import { useKeepOnScreen } from '../../hooks/useKeepOnScreen'
import { useEscapeKey } from '../../hooks/useOverlay'
import { formatDate } from '../../lib/dates'
import { cn } from '../../lib/utils'

export interface GlassDatePickerProps {
  value?: string | null // 'YYYY-MM-DD'
  onChange: (date: string | null) => void
  placeholder?: string
  className?: string
  size?: 'sm' | 'md'
  disabled?: boolean
  align?: 'left' | 'right'
  onOpenChange?: (isOpen: boolean) => void
}

export const GlassDatePicker: React.FC<GlassDatePickerProps> = ({
  value,
  onChange,
  placeholder = 'Due Date',
  className,
  size = 'sm',
  disabled = false,
  align = 'left',
  onOpenChange,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [currentMonth, setCurrentMonth] = useState<Date>(
    value ? parseISO(value) : new Date()
  )
  const containerRef = useRef<HTMLDivElement>(null)

  const changeOpen = (next: boolean) => {
    // Always start on the month of the chosen date, not where the calendar was left last time
    if (next) setCurrentMonth(value ? parseISO(value) : new Date())
    setIsOpen(next)
    onOpenChange?.(next)
  }
  useEscapeKey(isOpen, () => changeOpen(false))
  const panelRef = useKeepOnScreen(isOpen)

  // Close on outside click/touch
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
        onOpenChange?.(false)
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside)
      document.addEventListener('touchstart', handleClickOutside)
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isOpen, onOpenChange])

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
    onChange(format(d, 'yyyy-MM-dd'))
    changeOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange(null)
    changeOpen(false)
  }

  const formattedDisplay = selectedDate
    ? isToday(selectedDate)
      ? 'Today'
      : formatDate(value)
    : null

  const sizeClasses = {
    sm: 'h-8 px-3 text-xs rounded-xl gap-2',
    md: 'h-9 px-3 text-xs rounded-xl gap-2',
  }[size]

  return (
    <div ref={containerRef} className={cn('relative inline-block text-left select-none', isOpen && 'z-50', className)}>
      {/* Trigger Button */}
      <button
        type="button"
        disabled={disabled}
        onClick={() => changeOpen(!isOpen)}
        aria-expanded={isOpen}
        className={cn(
          'w-full flex items-center justify-between font-semibold transition-all duration-200 border',
          'bg-surface hover:bg-surface-elevated text-ink border-glass-border shadow-xs',
          isOpen && 'ring-2 ring-lavender-accent/30 border-lavender-accent',
          disabled && 'opacity-50 cursor-not-allowed',
          sizeClasses,
          selectedDate && 'gap-1 pr-2'
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <CalendarIcon size={14} className={cn('flex-shrink-0', selectedDate ? 'text-lavender-accent' : 'text-ink-muted')} />
          {formattedDisplay ? (
            <span className="truncate text-ink font-semibold">{formattedDisplay}</span>
          ) : (
            <span className="truncate text-ink-muted font-normal">{placeholder}</span>
          )}
        </div>

        {selectedDate ? (
          <span
            onClick={handleClear}
            className="flex-shrink-0 p-0.5 -mr-1 rounded-full hover:bg-surface text-ink-muted hover:text-ink transition-colors"
            title="Clear date"
          >
            <CloseIcon size={16} />
          </span>
        ) : (
          <ChevronDownIcon
            size={14}
            className={cn(
              'text-ink-muted flex-shrink-0 transition-transform duration-200 ml-1',
              isOpen && 'rotate-180 text-lavender-accent'
            )}
          />
        )}
      </button>

      {/* Glass Calendar Popover */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={panelRef}
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className={cn(
              'absolute top-full mt-2 scroll-mb-3 z-[70] w-[275px] bg-white dark:bg-[#1E1630] p-3.5 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.25)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.9)] border border-black/10 dark:border-white/15 flex flex-col gap-2.5',
              align === 'right' ? 'right-0' : 'left-0'
            )}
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
                {format(currentMonth, 'MMMM yyyy')}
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
                        aria-label={format(d, 'd MMMM yyyy')}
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
                        {format(d, 'd')}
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
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
