import React, { useId } from 'react'
import { AnimatePresence } from 'framer-motion'
import { GlassWindow } from './GlassWindow'
import { CloseIcon } from '../icons'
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
  const titleId = useId()

  return (
    <AnimatePresence>
      {isOpen && (
        <GlassWindow
          onClose={onClose}
          aria-labelledby={titleId}
          from="translateY(12px) scale(0.96)"
          className={cn(
            'max-h-[calc(100dvh-2rem)] sm:max-h-[88vh] glass-panel-elevated rounded-3xl shadow-2xl overflow-hidden',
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
        </GlassWindow>
      )}
    </AnimatePresence>
  )
}
