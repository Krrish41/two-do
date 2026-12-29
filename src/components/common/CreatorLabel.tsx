import React from 'react'
import { CoupleAvatar } from './CoupleAvatar'
import type { AuthorizedUser } from '../../lib/database.types'
import { cn } from '../../lib/utils'

export interface CreatorLabelProps {
  user: AuthorizedUser
  className?: string
}

/** Who made a task or note: picture and name. */
export const CreatorLabel: React.FC<CreatorLabelProps> = ({ user, className }) => (
  <span
    title={`Added by ${user.display_name}`}
    className={cn('inline-flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-ink-muted', className)}
  >
    <CoupleAvatar userId={user.id} displayName={user.display_name} size={15} className="flex-shrink-0" />
    <span className="truncate max-w-[120px]">{user.display_name}</span>
  </span>
)
