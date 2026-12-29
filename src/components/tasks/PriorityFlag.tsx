import React from 'react'
import { cn } from '../../lib/utils'

const PRIORITIES: Record<number, { label: string; dot: string }> = {
  1: { label: 'Low', dot: 'bg-blossom-400' },
  2: { label: 'Medium', dot: 'bg-skyblue-600' },
  3: { label: 'Urgent', dot: 'bg-lavender-600' },
}

export interface PriorityFlagProps {
  priority: number
}

/** Coloured dot beside the title. An urgent one has a ring around it. */
export const PriorityFlag: React.FC<PriorityFlagProps> = ({ priority }) => {
  if (priority <= 0) return null
  const { label, dot } = PRIORITIES[priority] ?? PRIORITIES[3]

  return (
    <span className="relative flex items-center justify-center h-4 w-4 flex-shrink-0" title={`Priority: ${label}`}>
      {priority >= 3 && <span className={cn('absolute inset-0 rounded-full opacity-25', dot)} />}
      <span className={cn('relative rounded-full h-2 w-2', dot)} />
    </span>
  )
}
