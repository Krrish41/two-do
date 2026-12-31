import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { readStorage, writeStorage } from './storage'

const RELOADED_AT_KEY = 'two_do_chunk_reload_at'

/**
 * React.lazy for named exports, with a `preload` function.
 *
 * A new deployment removes the old files, so a tab that is still open can ask for a chunk that no
 * longer exists. One reload picks up the new version. It is not repeated within a minute, so a real
 * network problem ends at the error screen and not in a reload loop.
 */
export function lazyWithReload<TModule, TName extends keyof TModule>(
  load: () => Promise<TModule>,
  name: TName
): LazyExoticComponent<Extract<TModule[TName], ComponentType>> & { preload: () => void } {
  type Component = Extract<TModule[TName], ComponentType>

  const component = lazy(async () => {
    try {
      return { default: (await load())[name] as Component }
    } catch (error) {
      const reloadedAt = Number(readStorage(RELOADED_AT_KEY, 'sessionStorage'))
      if (Date.now() - reloadedAt < 60_000) throw error
      // A browser that cannot remember it would reload forever
      if (!writeStorage(RELOADED_AT_KEY, String(Date.now()), 'sessionStorage')) throw error
      window.location.reload()
      return new Promise<never>(() => {})
    }
  })

  return Object.assign(component, { preload: () => void load().catch(() => {}) })
}
