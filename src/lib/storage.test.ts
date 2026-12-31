import { afterEach, expect, it, vi } from 'vitest'
import { getStorageKeys, readStorage, removeFromStorage, writeStorage } from './storage'

afterEach(() => vi.unstubAllGlobals())

it('a storage that refuses everything counts as empty', () => {
  const refuse = () => {
    throw new Error('SecurityError')
  }
  for (const area of ['localStorage', 'sessionStorage'] as const) {
    vi.stubGlobal(area, new Proxy({}, { get: refuse, ownKeys: refuse }))
    expect(readStorage('theme', area)).toBeNull()
    expect(writeStorage('theme', 'dark', area)).toBe(false)
  }
  expect(getStorageKeys()).toEqual([])
  expect(() => removeFromStorage('theme')).not.toThrow()
})
