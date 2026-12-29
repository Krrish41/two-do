import React from 'react'
import { motion, type HTMLMotionProps } from 'framer-motion'
import { cn } from '../../lib/utils'

export interface GlassButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'blossom' | 'skyblue'
  /** `bar` is as high as the search field, for buttons beside it */
  size?: 'sm' | 'md' | 'bar'
  loading?: boolean
  children?: React.ReactNode
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  style,
  ...props
}) => {
  const sizeClasses = {
    sm: 'h-8 px-3.5 text-xs rounded-xl font-bold gap-1.5',
    md: 'h-10 px-4 text-sm rounded-2xl font-bold gap-2',
    bar: 'h-[42px] px-3.5 text-[13px] rounded-2xl font-bold gap-1.5',
  }[size]

  const variantClasses = {
    primary:
      'text-white shadow-md border border-white/20 hover:brightness-110 disabled:opacity-60 disabled:cursor-not-allowed disabled:shadow-none',
    secondary:
      'bg-surface hover:bg-surface-elevated text-ink shadow-xs border border-glass-border disabled:opacity-50 disabled:cursor-not-allowed',
    ghost:
      'bg-transparent hover:bg-surface text-ink-muted hover:text-ink border border-transparent hover:border-glass-border-subtle',
    danger:
      'bg-rose-600 hover:bg-rose-700 text-white shadow-sm border border-white/20 disabled:opacity-50',
    blossom:
      'bg-blossom-accent text-white shadow-sm hover:brightness-110 border border-white/20 disabled:opacity-50',
    skyblue:
      'bg-skyblue-accent text-white shadow-sm hover:brightness-110 border border-white/20 disabled:opacity-50',
  }[variant]

  const defaultStyle: any =
    variant === 'primary'
      ? {
          background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)',
          color: '#FFFFFF',
          ...style,
        }
      : style || {}

  return (
    <motion.button
      whileHover={disabled || loading ? {} : { scale: 1.02, y: -1 }}
      whileTap={disabled || loading ? {} : { scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 320, damping: 24 }}
      disabled={disabled || loading}
      style={defaultStyle}
      className={cn(
        // Not transition-all: the size is moved by the spring above, and a transition on top of it lags behind
        'inline-flex items-center justify-center transition-[filter,background-color,box-shadow,color,opacity] select-none',
        sizeClasses,
        variantClasses,
        className
      )}
      {...props}
    >
      {loading ? (
        <span className="inline-block w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin mr-1.5" />
      ) : null}
      {children}
    </motion.button>
  )
}
