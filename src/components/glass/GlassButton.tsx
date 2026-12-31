import React from 'react'
import { cn } from '../../lib/utils'

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger'
  /** `bar` is as high as the search field, for buttons beside it */
  size?: 'sm' | 'md' | 'bar'
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className,
  ...props
}) => {
  const sizeClasses = {
    sm: 'h-8 px-3.5 text-xs rounded-xl font-bold gap-1.5',
    md: 'h-10 px-4 text-sm rounded-2xl font-bold gap-2',
    bar: 'h-[42px] px-3.5 text-[13px] rounded-2xl font-bold gap-1.5',
  }[size]

  const variantClasses = {
    primary:
      'text-white bg-[linear-gradient(135deg,#683CB8_0%,#1B6CB5_100%)] shadow-md border border-white/20 hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none',
    secondary:
      'bg-surface hover:bg-surface-elevated text-ink shadow-xs border border-glass-border disabled:opacity-50 disabled:cursor-not-allowed',
    danger:
      'bg-rose-600 hover:bg-rose-700 text-white shadow-sm border border-white/20 disabled:opacity-50',
  }[variant]

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center transition-[transform,filter,background-color,box-shadow,color,opacity] duration-150 select-none',
        '[@media(hover:hover)]:enabled:hover:scale-[1.02] enabled:active:scale-[0.98] motion-reduce:!transform-none',
        sizeClasses,
        variantClasses,
        className
      )}
      {...props}
    />
  )
}
