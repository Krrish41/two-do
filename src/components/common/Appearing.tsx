import React, { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import { usePresence, useReducedMotion } from 'framer-motion'

const COMING: KeyframeAnimationOptions = { duration: 160, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
const GOING: KeyframeAnimationOptions = { duration: 110, easing: 'ease-in', fill: 'forwards' }

export interface AppearingProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Where it comes from and leaves to besides fading, as a CSS transform */
  from?: string
}

/**
 * Fades in, and fades out before it is removed. Put it into AnimatePresence, which only notices who leaves: the
 * browser moves it, so it stays smooth while the app calculates. From the moment it leaves it is `inert`, or it
 * would swallow clicks that are meant for what is below it.
 */
export const Appearing = forwardRef<HTMLDivElement, AppearingProps>(({ from = 'none', ...props }, ref) => {
  const elementRef = useRef<HTMLDivElement>(null)
  useImperativeHandle(ref, () => elementRef.current!, [])
  const [isPresent, remove] = usePresence()
  const prefersReducedMotion = useReducedMotion()
  const away: Keyframe = { opacity: 0, transform: prefersReducedMotion ? 'none' : from }

  useLayoutEffect(() => {
    const coming = elementRef.current?.animate([away, {}], COMING)
    return () => coming?.cancel()
    // Only when it appears
  }, [])

  useLayoutEffect(() => {
    const element = elementRef.current
    if (isPresent || !element) return
    element.inert = true
    const going = element.animate([{}, away], GOING)
    going.onfinish = () => remove?.()
    // It is back before it was gone
    return () => {
      going.cancel()
      element.inert = false
    }
    // `remove` is a new function with every render. That must not start the animation again.
  }, [isPresent])

  return <div ref={elementRef} {...props} />
})
Appearing.displayName = 'Appearing'
