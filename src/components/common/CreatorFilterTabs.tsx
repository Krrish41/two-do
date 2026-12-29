import React from 'react'
import { CoupleAvatar } from './CoupleAvatar'
import { SlidingTabs } from './SlidingTabs'
import { useAuthStore } from '../../stores/authStore'

type Creator = 'all' | 'mine' | 'partner'

export interface CreatorFilterTabsProps {
  value: Creator
  onChange: (val: Creator) => void
  allLabel?: string
}

export const CreatorFilterTabs: React.FC<CreatorFilterTabsProps> = ({ value, onChange, allLabel = 'All Tasks' }) => {
  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)

  const people = [
    { id: 'mine' as const, user: authorizedUser },
    { id: 'partner' as const, user: partnerUser },
  ].flatMap(({ id, user }) =>
    user
      ? {
          id,
          label: user.display_name,
          icon: <CoupleAvatar userId={user.id} displayName={user.display_name} size={16} className="flex-shrink-0" />,
        }
      : []
  )

  return <SlidingTabs items={[{ id: 'all', label: allLabel }, ...people]} value={value} onChange={onChange} />
}
