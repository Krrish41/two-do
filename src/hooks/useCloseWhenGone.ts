import { useEffect } from 'react'
import { showToast } from '../stores/toastStore'

export interface GoneItem {
  name: 'task' | 'note'
  /** It was open in the window and is not in the list any more */
  isGone: boolean
  /** It can still be restored */
  isInBin: boolean
  close: () => void
  restore: () => void
}

/** Closes the window of a task or note that was deleted on another device, and says why it closes. */
export function useCloseWhenGone({ name, isGone, isInBin, close, restore }: GoneItem) {
  useEffect(() => {
    if (!isGone) return
    close()
    if (isInBin) {
      showToast({
        message: `This ${name} was just moved to the Recycle Bin.`,
        action: { label: 'Restore', onClick: restore },
      })
    } else {
      showToast({ message: `This ${name} was just deleted for good.` })
    }
    // Once, at the moment it is gone
  }, [isGone])
}
