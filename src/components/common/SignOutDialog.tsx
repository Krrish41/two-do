import React from 'react'
import { useNavigate } from 'react-router-dom'
import { GlassConfirmDialog } from '../glass/GlassConfirmDialog'
import { useOnline } from '../../hooks/useOnline'
import { hasPendingWrites } from '../../lib/writeQueue'
import { useAuthStore } from '../../stores/authStore'
import { useConnectionStore } from '../../stores/connectionStore'

export interface SignOutDialogProps {
  isOpen: boolean
  onClose: () => void
}

/** Signing out removes everything from this device, so it warns about changes that are only here. */
export const SignOutDialog: React.FC<SignOutDialogProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate()
  const signOut = useAuthStore((s) => s.signOut)
  const isOnline = useOnline()
  const hasWaitingWrites = useConnectionStore((s) => s.waitingWrites > 0)
  const hasUnsentChanges = hasWaitingWrites || (!isOnline && hasPendingWrites())

  const handleConfirm = async () => {
    onClose()
    await signOut()
    navigate('/login')
  }

  return (
    <GlassConfirmDialog
      isOpen={isOpen}
      title={hasUnsentChanges ? 'Sign out and lose changes?' : 'Sign Out?'}
      description={
        hasUnsentChanges
          ? 'Some of your changes are only on this device because there is no connection. Signing out deletes them.'
          : 'Are you sure you want to sign out of Two-Do?'
      }
      confirmText="Sign Out"
      variant={hasUnsentChanges ? 'danger' : 'primary'}
      onConfirm={() => void handleConfirm()}
      onCancel={onClose}
    />
  )
}
