import React, { forwardRef } from 'react'
import { cn } from '../../lib/utils'

export interface GlassInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  icon?: React.ReactNode
  containerClassName?: string
}

export const GlassInput = forwardRef<HTMLInputElement, GlassInputProps>(
  ({ icon, className, containerClassName, ...props }, ref) => {
    return (
      <div className={cn('w-full flex flex-col gap-1', containerClassName)}>
        <div className="relative flex items-center w-full">
          <input
            ref={ref}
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
      </div>
    )
  }
)

GlassInput.displayName = 'GlassInput'
