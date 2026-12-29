import React from 'react'
import { Repeat } from 'lucide-react'
import { getRepeatName } from '../../lib/recurrence'
import { cn } from '../../lib/utils'

export interface RecurrenceIconProps {
  rule: string | null | undefined
  className?: string
  showText?: boolean
}

export const RecurrenceIcon: React.FC<RecurrenceIconProps> = ({
  rule,
  className,
  showText = false,
}) => {
  if (!rule) return null

  const getFormat = (r: string) => {
    switch (getRepeatName(r)) {
      case 'DAILY':
        return 'Daily'
      case 'WEEKLY':
        return 'Weekly'
      case 'MONTHLY':
        return 'Monthly'
      default:
        return r
    }
  }

  const text = getFormat(rule)

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 h-5 text-[10.5px] text-lavender-accent bg-lavender-accent/10 px-1.5 rounded-md border border-lavender-accent/25 font-medium',
        className
      )}
      title={`Repeats: ${text}`}
    >
      <Repeat className="w-3 h-3 stroke-[2.2]" />
      {showText && <span>{text}</span>}
    </span>
  )
}
