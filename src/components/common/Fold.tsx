import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { AnimatePresence, usePresence, usePresenceData } from 'framer-motion'

// The same for all, so that everything below stays where it is when a ticked task moves from one list to the other
const SLIDE: KeyframeAnimationOptions = { duration: 200, easing: 'ease-out' }
const SHUT: Keyframe = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0 }

export interface FoldItemProps {
  /** Room above and below has to be padding of this element, or it would be gone in one step. */
  className?: string
  children: React.ReactNode
}

/**
 * Slides open, and shut before it is removed, so that everything below moves along and does not jump. For the entries
 * of a list, which lies in AnimatePresence. Its `custom` says whether they slide now, see `useIsAnimated`.
 */
export const FoldItem: React.FC<FoldItemProps> = ({ className, children }) => {
  const elementRef = useRef<HTMLDivElement>(null)
  const [isPresent, remove] = usePresence()
  const isAnimated: boolean = usePresenceData()
  const isSkipped = !isPresent && !isAnimated

  useLayoutEffect(() => {
    const element = elementRef.current
    if (!isAnimated || !element) return
    const coming = element.animate([SHUT, { height: `${element.offsetHeight}px` }], SLIDE)
    element.style.overflow = 'hidden'
    coming.onfinish = () => {
      // Unless it is on its way out again
      if (element.getAnimations().length === 0) element.style.overflow = ''
    }
    // Only when it appears
  }, [])

  useLayoutEffect(() => {
    if (isPresent || isSkipped) return
    const element = elementRef.current
    if (!element) return

    const leaving = element.animate([{ height: `${element.offsetHeight}px` }, SHUT], { ...SLIDE, fill: 'forwards' })
    element.style.overflow = 'hidden'
    // The next click is meant for what comes up in its place
    element.inert = true
    leaving.onfinish = () => remove()
    // It is back before it was gone, or the view changed in the meantime
    return () => {
      leaving.cancel()
      element.style.overflow = ''
      element.inert = false
    }
    // `remove` is a new function with every change in the list. That must not start the animation again.
  }, [isPresent, isSkipped])

  // Not in a layout effect: AnimatePresence notes who is leaving only after those have run
  useEffect(() => {
    if (isSkipped) remove()
  }, [isSkipped])

  if (isSkipped) return null

  return (
    <div ref={elementRef} className={className}>
      {children}
    </div>
  )
}

export interface FoldProps extends FoldItemProps {
  /** From `useIsAnimated` */
  isAnimated: boolean
}

/** A part of a page that comes and goes. It is open as long as there is something in it. */
export const Fold: React.FC<FoldProps> = ({ isAnimated, className, children }) => (
  <AnimatePresence custom={isAnimated} presenceAffectsLayout={false}>
    {children && (
      <FoldItem key="content" className={className}>
        {children}
      </FoldItem>
    )}
  </AnimatePresence>
)
