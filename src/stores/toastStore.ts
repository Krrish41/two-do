import { create } from 'zustand'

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

export function showSaveError(message: string, error: unknown, retry?: () => void) {
  console.error(message, error)
  showToast({ message, tone: 'error', action: retry && { label: 'Try again', onClick: retry } })
}
