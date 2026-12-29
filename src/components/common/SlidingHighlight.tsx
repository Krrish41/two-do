import React from 'react'
import { cn } from '../../lib/utils'

export interface SlidingHighlightProps {
  /** Position of the chosen button */
  index: number
  /** How many buttons there are. All have the same width. */
  count: number
  /** Space between the edge of the row and the buttons */
  inset: string
  /** Space between two buttons */
  gap?: string
  className?: string
}

/**
 * The highlight behind the chosen one of several buttons. It is moved by a CSS transition of `transform`, so it
 * starts at once and keeps gliding while the page or list that belongs to the button is still being built.
 * Put it first into a row with `relative`.
 */
export const SlidingHighlight: React.FC<SlidingHighlightProps> = ({ index, count, inset, gap = '0rem', className }) => (
  <div
    aria-hidden="true"
    className="absolute transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
    style={{
      left: inset,
      top: inset,
      bottom: inset,
      width: `calc((100% - 2 * ${inset} - ${count - 1} * ${gap}) / ${count})`,
      transform: `translateX(calc(${index} * (100% + ${gap})))`,
    }}
  >
    <div
      className={cn(
        'w-full h-full bg-white dark:bg-white/[0.14] border border-white/80 dark:border-white/20 shadow-[0_2px_8px_rgba(0,0,0,0.08),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.22)]',
        className
      )}
    />
  </div>
)
