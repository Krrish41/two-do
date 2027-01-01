import React, { useLayoutEffect } from 'react'
import { CoupleAvatar } from './CoupleAvatar'
import { SlidingTabs } from './SlidingTabs'
import { useAuthStore } from '../../stores/authStore'
import { useCreatorTabStore, type Creator } from '../../stores/creatorTabStore'

export interface CreatorFilterTabsProps {
  value: Creator
  onChange: (val: Creator) => void
}

export const CreatorFilterTabs: React.FC<CreatorFilterTabsProps> = ({ value, onChange }) => {
  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)

  useLayoutEffect(() => {
    useCreatorTabStore.setState({ creator: value })
    return () => useCreatorTabStore.setState({ creator: 'all' })
  }, [value])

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

  return <SlidingTabs items={[{ id: 'all', label: 'All' }, ...people]} value={value} onChange={onChange} />
}
