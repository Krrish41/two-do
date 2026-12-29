import React from 'react'
import avatarA from '../../assets/avatar-a.svg'
import avatarB from '../../assets/avatar-b.svg'
import { useAuthStore } from '../../stores/authStore'

export interface CoupleAvatarProps {
  userId?: string | null
  displayName?: string | null
  size?: number | string
  className?: string
  showOnlineBadge?: boolean
}

export const CoupleAvatar: React.FC<CoupleAvatarProps> = ({
  userId,
  displayName = '',
  size = 28,
  className = '',
  showOnlineBadge = false,
}) => {
  // Pick the mascot from the user's stored accent colour (set per deployment in the
  // authorized_users table) so no names or user IDs are hardcoded in the app.
  const allUsers = useAuthStore((s) => s.allUsers)
  const accent = allUsers.find((u) => u.id === userId)?.accent_color?.toLowerCase()
  const isVariantB = accent === '#a7c7e7'

  return (
    <div
      className={`relative inline-flex items-center justify-center flex-shrink-0 select-none ${className}`}
      style={{ width: size, height: size }}
      title={displayName || 'User'}
    >
      {/* A picture instead of a drawing in the page: there is one in every row, and each drawing has 22 parts */}
      <img src={isVariantB ? avatarB : avatarA} alt="" draggable={false} className="w-full h-full" />

      {showOnlineBadge && (
        <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#1E1630]" />
      )}
    </div>
  )
}
