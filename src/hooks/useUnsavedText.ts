import { useEffect } from 'react'
import { hasUnsavedText, resendFailedText, saveWaitingText } from '../lib/unsavedText'

/**
 * Saves typed text without waiting when the app goes to the background, asks before the tab is closed
 * with unsaved text, and sends text again that could not be saved before. Mount this once.
 */
export function useUnsavedText() {
  useEffect(() => {
    const sendAgain = () => {
      saveWaitingText()
      resendFailedText()
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') saveWaitingText()
      else sendAgain()
    }
    const handleLeave = (e: BeforeUnloadEvent) => {
      saveWaitingText()
      if (hasUnsavedText()) e.preventDefault()
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', sendAgain)
    window.addEventListener('beforeunload', handleLeave)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', sendAgain)
      window.removeEventListener('beforeunload', handleLeave)
    }
  }, [])
}
