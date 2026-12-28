import React, { useLayoutEffect, useRef } from 'react'
import { cn } from '../../lib/utils'

export interface AutoGrowTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string
}

/** Textarea that is always as tall as its text. */
export const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({ value, className, rows = 1, ...props }) => {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [value])

  return (
    <textarea
      ref={ref}
      value={value}
      rows={rows}
      className={cn('w-full bg-transparent text-ink outline-none resize-none break-words', className)}
      {...props}
    />
  )
}
