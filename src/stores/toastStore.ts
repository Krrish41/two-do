import { create } from 'zustand'
import { isTemporary } from '../lib/answers'

export interface Toast {
  id: number
  message: string
  tone: 'info' | 'error'
  action?: { label: string; onClick: () => void }
}

interface ToastState {
  toast: Toast | null
  show: (toast: Omit<Toast, 'id' | 'tone'> & { tone?: Toast['tone'] }) => void
  dismiss: () => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  toast: null,
  show: ({ tone = 'info', ...rest }) => set({ toast: { ...rest, tone, id: nextId++ } }),
  dismiss: () => set({ toast: null }),
}))

export const showToast: ToastState['show'] = (toast) => useToastStore.getState().show(toast)

export function showSaveError(message: string, error: unknown) {
  console.error(message, error)
  showToast({ message, tone: 'error' })
}

/** After deleting from the bin. The server does not delete what was restored on another device before. */
export const tellAboutRestored = () =>
  showToast({ message: 'Something was restored in the meantime, so it was not deleted.' })

/**
 * Without a connection the app goes on with what it has, and the page shows that it is offline. `isKnown`: there is
 * something to go on with, or the page says already that the list is missing.
 */
export function showLoadError(message: string, error: unknown, isKnown: boolean, retry: () => void) {
  console.error(message, error)
  if (isKnown && isTemporary(error)) return
  showToast({ message, tone: 'error', action: { label: 'Try again', onClick: retry } })
}
