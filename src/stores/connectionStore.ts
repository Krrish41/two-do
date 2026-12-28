import { create } from 'zustand'

interface ConnectionState {
  /** False after a request that got no answer, until one is answered again. */
  isServerReachable: boolean
  /** Changes that could not be sent yet and are kept. */
  waitingWrites: number
}

export const useConnectionStore = create<ConnectionState>(() => ({ isServerReachable: true, waitingWrites: 0 }))

export function setServerReachable(isServerReachable: boolean) {
  if (useConnectionStore.getState().isServerReachable !== isServerReachable) {
    useConnectionStore.setState({ isServerReachable })
  }
}
