import React from 'react'
import { Repeat } from 'lucide-react'
import { getRepeatName } from '../../lib/recurrence'

const LABELS: Record<string, string> = { DAILY: 'Daily', WEEKLY: 'Weekly', MONTHLY: 'Monthly' }

export interface RecurrenceIconProps {
  rule: string | null
}

export const RecurrenceIcon: React.FC<RecurrenceIconProps> = ({ rule }) => {
  const label = rule && LABELS[getRepeatName(rule)]
  // A task with a rule that the app does not know is not repeated
  if (!label) return null

  return (
    <span
      className="inline-flex items-center h-5 text-lavender-accent bg-lavender-accent/10 px-1.5 rounded-md border border-lavender-accent/25"
      title={`Repeats: ${label}`}
    >
      <Repeat className="w-3 h-3 stroke-[2.2]" />
    </span>
  )
}
