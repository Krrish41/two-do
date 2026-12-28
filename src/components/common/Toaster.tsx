import React, { useEffect } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CloseIcon } from '../icons'
import { useToastStore } from '../../stores/toastStore'
import { cn } from '../../lib/utils'

const VISIBLE_FOR_MS = 6000

export const Toaster: React.FC = () => {
  const toast = useToastStore((s) => s.toast)
  const dismiss = useToastStore((s) => s.dismiss)

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(dismiss, VISIBLE_FOR_MS)
    return () => window.clearTimeout(timer)
  }, [toast, dismiss])

  return (
    <div
      aria-live="polite"
      className="fixed inset-x-0 z-[80] bottom-[calc(6rem+env(safe-area-inset-bottom,0px))] md:bottom-6 flex justify-center px-4 pointer-events-none"
    >
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className={cn(
              'pointer-events-auto glass-panel-elevated flex items-center gap-3 max-w-md py-2.5 pl-4 pr-2 text-xs sm:text-sm font-semibold text-ink',
              toast.tone === 'error' && 'border-rose-500/50'
            )}
          >
            <span>{toast.message}</span>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.onClick()
                  dismiss()
                }}
                className="flex-shrink-0 px-2.5 py-1.5 rounded-xl font-bold text-lavender-accent hover:bg-lavender-accent/15 transition-colors"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss message"
              className="flex-shrink-0 p-1.5 rounded-xl text-ink-muted hover:text-ink hover:bg-surface transition-colors"
            >
              <CloseIcon size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
