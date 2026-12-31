import React, { useId } from 'react'
import { AnimatePresence } from 'framer-motion'
import { AlertCircle } from 'lucide-react'
import { CloseIcon, TrashIcon } from '../icons'
import { GlassButton } from './GlassButton'
import { GlassWindow } from './GlassWindow'
import { cn } from '../../lib/utils'

export interface GlassConfirmDialogProps {
  isOpen: boolean
  title: string
  description?: string
  confirmText?: string
  variant?: 'danger' | 'primary'
  onConfirm: () => void
  onCancel: () => void
}

export const GlassConfirmDialog: React.FC<GlassConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmText = 'Confirm',
  variant = 'danger',
  onConfirm,
  onCancel,
}) => {
  const titleId = useId()

  return (
    <AnimatePresence>
      {isOpen && (
        <GlassWindow
          onClose={onCancel}
          role="alertdialog"
          aria-labelledby={titleId}
          from="translateY(12px) scale(0.96)"
          className="max-w-sm glass-panel-elevated p-6 rounded-3xl shadow-2xl border border-glass-border gap-4"
        >
            {/* Header with Icon */}
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  'w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-xs',
                  variant === 'danger'
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/20'
                    : 'bg-lavender-accent/15 text-lavender-accent border border-lavender-accent/20'
                )}
              >
                {variant === 'danger' ? (
                  <TrashIcon size={20} />
                ) : (
                  <AlertCircle className="w-5 h-5" />
                )}
              </div>

              <div className="flex flex-col min-w-0 flex-1 pt-0.5">
                <h3 id={titleId} className="font-bold text-base text-ink tracking-tight">
                  {title}
                </h3>
                {description && (
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">{description}</p>
                )}
              </div>

              <button
                type="button"
                onClick={onCancel}
                aria-label="Close"
                className="p-2 -mt-1.5 -mr-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface transition-colors cursor-pointer"
              >
                <CloseIcon size={20} />
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-2 pt-4 border-t border-glass-border-subtle">
              <GlassButton type="button" variant="secondary" size="sm" onClick={onCancel}>
                Cancel
              </GlassButton>
              <GlassButton
                type="button"
                variant={variant}
                size="sm"
                onClick={onConfirm}
              >
                {confirmText}
              </GlassButton>
            </div>
        </GlassWindow>
      )}
    </AnimatePresence>
  )
}
