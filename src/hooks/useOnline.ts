import { useSyncExternalStore } from 'react'
import { useConnectionStore } from '../stores/connectionStore'

function subscribe(onChange: () => void) {
  window.addEventListener('online', onChange)
  window.addEventListener('offline', onChange)
  return () => {
    window.removeEventListener('online', onChange)
    window.removeEventListener('offline', onChange)
  }
}

/** False without a network, and also with a network that does not reach the server. */
export function useOnline(): boolean {
  const hasNetwork = useSyncExternalStore(subscribe, () => navigator.onLine)
  const isServerReachable = useConnectionStore((s) => s.isServerReachable)
  return hasNetwork && isServerReachable
}
