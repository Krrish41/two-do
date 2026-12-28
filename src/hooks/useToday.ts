import { useSyncExternalStore } from 'react'
import { getTodayDateString } from '../lib/dates'

/** Timers stand still while a computer sleeps, so the date is also checked this often. */
const CHECK_EVERY_MS = 60_000

// One clock for the whole app, so the page, its lists and the badges change at the same moment
const listeners = new Set<() => void>()
let timer = 0

function checkDate() {
  window.clearTimeout(timer)
  const nextDay = new Date()
  nextDay.setHours(24, 0, 0, 0)
  timer = window.setTimeout(checkDate, Math.min(CHECK_EVERY_MS, nextDay.getTime() - Date.now()))
  // React renders again only when the date is a new one
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    document.addEventListener('visibilitychange', checkDate)
    checkDate()
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    document.removeEventListener('visibilitychange', checkDate)
    window.clearTimeout(timer)
  }
}

/** Today's local date. Changes at midnight, also when the app stays open overnight. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, getTodayDateString)
}