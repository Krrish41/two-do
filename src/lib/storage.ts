/**
 * The storage of the browser. If it is full or switched off, any access to it is an error. The app works without it
 * and only forgets more, so nothing but this file touches it.
 */
type Area = 'localStorage' | 'sessionStorage'

export function readStorage(key: string, area: Area = 'localStorage'): string | null {
  try {
    return globalThis[area].getItem(key)
  } catch {
    return null
  }
}

/** False if the browser did not keep it */
export function writeStorage(key: string, value: string, area: Area = 'localStorage'): boolean {
  try {
    globalThis[area].setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function removeFromStorage(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Then there is nothing to remove
  }
}

export function getStorageKeys(): string[] {
  try {
    return Object.keys(localStorage)
  } catch {
    return []
  }
}
