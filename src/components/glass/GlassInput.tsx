import React, { forwardRef, useId } from 'react'
import { Fold } from '../common/Fold'
import { cn } from '../../lib/utils'

export interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode
  containerClassName?: string
  /** What is wrong with the value, shown below the field. The form needs `noValidate`, or the browser shows its own bubble. */
  error?: string
}

export const GlassInput = forwardRef<HTMLInputElement, GlassInputProps>(
  ({ icon, className, containerClassName, error, ...props }, ref) => {
    const errorId = useId()

    return (
      <div className={cn('w-full', containerClassName)}>
        <div className="relative flex items-center w-full">
          <input
            ref={ref}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              'w-full glass-input text-ink font-medium text-sm rounded-2xl h-[42px] px-4 text-ellipsis outline-none transition-all',
              icon && 'pl-10',
              className
            )}
            {...props}
          />
          {icon && (
            <div
              style={{ color: 'var(--color-ink-muted)' }}
              className="absolute left-3.5 z-10 flex items-center pointer-events-none text-ink-muted flex-shrink-0"
            >
              {icon}
            </div>
          )}
        </div>
        <Fold isAnimated className="pt-1.5">
          {error && (
            <p id={errorId} className="ml-1 text-xs font-semibold leading-snug text-rose-700 dark:text-rose-300">
              {error}
            </p>
          )}
        </Fold>
      </div>
    )
  }
)

GlassInput.displayName = 'GlassInput'
