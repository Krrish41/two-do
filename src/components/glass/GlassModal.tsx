import React, { useId } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Backdrop } from './Backdrop'
import { CloseIcon } from '../icons'
import { useDialog } from '../../hooks/useOverlay'
import { cn } from '../../lib/utils'

export interface GlassModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  icon: React.ReactNode
  children: React.ReactNode
  maxWidth?: 'sm' | 'md'
}

/** A window in the middle of the screen. The title stays, the rest scrolls when it is higher than the screen. */
export const GlassModal: React.FC<GlassModalProps> = ({ isOpen, onClose, title, icon, children, maxWidth = 'md' }) => {
  const panelRef = useDialog(isOpen, onClose)
  const titleId = useId()

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 overflow-hidden">
          <Backdrop onClick={onClose} />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className={cn(
              'relative w-full max-h-[calc(100dvh-2rem)] sm:max-h-[88vh] glass-panel-elevated rounded-3xl shadow-2xl z-10 flex flex-col overflow-hidden outline-none',
              maxWidth === 'sm' ? 'max-w-sm' : 'max-w-md'
            )}
          >
            <div className="flex-shrink-0 mx-5 sm:mx-6 pt-5 pb-4 border-b border-glass-border-subtle flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-lavender-accent/15 text-lavender-accent flex items-center justify-center flex-shrink-0">
                {icon}
              </div>
              <h2 id={titleId} className="flex-1 min-w-0 text-lg font-bold text-ink tracking-tight truncate">
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="p-2 -mr-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
