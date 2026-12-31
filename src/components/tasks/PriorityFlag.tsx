import React from 'react'
import { PRIORITIES, URGENT } from '../../lib/priorities'
import { cn } from '../../lib/utils'

export interface PriorityFlagProps {
  priority: number
}

/** Coloured dot beside the title. An urgent one has a ring around it. */
export const PriorityFlag: React.FC<PriorityFlagProps> = ({ priority }) => {
  if (priority <= 0) return null
  const { name, dot } = PRIORITIES[priority] ?? PRIORITIES[URGENT]

  return (
    <span className="relative flex items-center justify-center h-4 w-4 flex-shrink-0" title={name}>
      {priority >= URGENT && <span className={cn('absolute inset-0 rounded-full opacity-25', dot)} />}
      <span className={cn('relative rounded-full h-2 w-2', dot)} />
    </span>
  )
}
