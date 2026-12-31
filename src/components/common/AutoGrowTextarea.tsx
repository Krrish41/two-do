import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { cn } from '../../lib/utils'

export interface AutoGrowTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  value: string
}

/** Textarea that is always as tall as its text. */
export const AutoGrowTextarea: React.FC<AutoGrowTextareaProps> = ({ value, className, rows = 1, ...props }) => {
  const ref = useRef<HTMLTextAreaElement>(null)

  const fit = useCallback(() => {
    const el = ref.current
    if (!el) return
    const scroller = el.closest('.overflow-y-auto')
    const top = scroller?.scrollTop
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
    // While it was small there was less to scroll, and that moved the whole window
    if (scroller && top !== undefined) scroller.scrollTop = top
  }, [])
  useLayoutEffect(fit, [fit, value])

  // In another width the text has more lines or fewer: a phone was turned, or a scrollbar has come up beside it
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let width = el.clientWidth
    let frame = 0
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      frame = requestAnimationFrame(fit)
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [fit])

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
