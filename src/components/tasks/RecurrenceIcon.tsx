import React from 'react'
import { Repeat } from 'lucide-react'
import { getRepeatName } from '../../lib/recurrence'

export interface RecurrenceIconProps {
  rule: string | null
}

export const RecurrenceIcon: React.FC<RecurrenceIconProps> = ({ rule }) => {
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
      className="inline-flex items-center h-5 text-lavender-accent bg-lavender-accent/10 px-1.5 rounded-md border border-lavender-accent/25"
      title={`Repeats: ${text}`}
    >
      <Repeat className="w-3 h-3 stroke-[2.2]" />
    </span>
  )
}
