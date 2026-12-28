import { useEffect, useState } from 'react'
import { getTodayDateString } from '../lib/dates'

/** Today's local date. Changes at midnight, also when the app stays open overnight. */
export function useToday(): string {
  const [today, setToday] = useState(getTodayDateString)

  useEffect(() => {
    const update = () => setToday(getTodayDateString())
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  return today
}
