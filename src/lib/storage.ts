import { isDemoVisit } from './demo'

/**
 * The storage of the browser. If it is full or switched off, any access to it is an error. The app works without it
 * and only forgets more, so nothing but this file touches it.
 */
type Area = 'localStorage' | 'sessionStorage'

/** What the demo writes down. It must not replace anything of a person who is signed in on the same browser. */
const demoMemory = isDemoVisit ? new Map<string, string>() : null

export function readStorage(key: string, area: Area = 'localStorage'): string | null {
  if (area === 'localStorage' && demoMemory?.has(key)) return demoMemory.get(key)!
  try {
    return globalThis[area].getItem(key)
  } catch {
    return null
  }
}

/** False if the browser did not keep it */
export function writeStorage(key: string, value: string, area: Area = 'localStorage'): boolean {
  if (demoMemory && area === 'localStorage') {
    demoMemory.set(key, value)
    return true
  }
  try {
    globalThis[area].setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function removeFromStorage(key: string): void {
  if (demoMemory) return void demoMemory.delete(key)
  try {
    localStorage.removeItem(key)
  } catch {
    // Then there is nothing to remove
  }
}

export function getStorageKeys(): string[] {
  if (demoMemory) return [...demoMemory.keys()]
  try {
    return Object.keys(localStorage)
  } catch {
    return []
  }
}
