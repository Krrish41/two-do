import { useEffect } from 'react'
import { saveWaitingText } from '../lib/unsavedText'
import { hasPendingWrites, retryWrites } from '../lib/writeQueue'

/**
 * Saves typed text without waiting when the app goes to the background, sends waiting changes as soon as there
 * is a connection, and asks before the tab is closed while something is being sent. Mount this once.
 */
export function useUnsavedText() {
  useEffect(() => {
    const handleVisibility = () => {
      saveWaitingText()
      if (document.visibilityState === 'visible') retryWrites()
    }
    const handleLeave = (e: BeforeUnloadEvent) => {
      saveWaitingText()
      // Without a connection there is nothing to wait for. The changes are kept on this device.
      if (hasPendingWrites() && navigator.onLine) e.preventDefault()
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', retryWrites)
    window.addEventListener('beforeunload', handleLeave)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', retryWrites)
      window.removeEventListener('beforeunload', handleLeave)
    }
  }, [])
}
