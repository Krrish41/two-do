import { useEffect } from 'react'
import { hasUnsavedText, saveWaitingText, sendUnsavedText } from '../lib/unsavedText'

/**
 * Saves typed text without waiting when the app goes to the background, asks before the tab is closed
 * with unsaved text, and sends text again that could not be saved before. Mount this once.
 */
export function useUnsavedText() {
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') saveWaitingText()
      else sendUnsavedText()
    }
    const handleLeave = (e: BeforeUnloadEvent) => {
      saveWaitingText()
      if (hasUnsavedText()) e.preventDefault()
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', sendUnsavedText)
    window.addEventListener('beforeunload', handleLeave)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', sendUnsavedText)
      window.removeEventListener('beforeunload', handleLeave)
    }
  }, [])
}
