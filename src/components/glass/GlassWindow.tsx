import React, { useLayoutEffect, useRef } from 'react'
import { useIsPresent } from 'framer-motion'
import { Appearing } from '../common/Appearing'
import { Backdrop } from './Backdrop'
import { useDialog } from '../../hooks/useOverlay'
import { cn } from '../../lib/utils'

export interface GlassWindowProps {
  onClose: () => void
  role?: 'dialog' | 'alertdialog'
  'aria-label'?: string
  'aria-labelledby'?: string
  /** Where the panel lies on the screen. In the middle without it. */
  place?: string
  /** Where the panel comes from, as a CSS transform */
  from: string
  className?: string
  style?: React.CSSProperties
  children: React.ReactNode
}

/**
 * What every window has in common: the dark area behind it, Escape, the back button, the focus, how it comes and
 * goes. Put it into AnimatePresence. The moment it is closed it lets every click through to the page.
 */
export const GlassWindow: React.FC<GlassWindowProps> = ({
  onClose,
  role = 'dialog',
  place = 'items-center justify-center p-4',
  className,
  children,
  ...panel
}) => {
  const isPresent = useIsPresent()
  const { panelRef, isTop } = useDialog(isPresent, onClose)
  const layerRef = useRef<HTMLDivElement>(null)
  // A press on the dark area first closes a list that is open in the window, like Escape does
  const closesList = useRef(false)

  useLayoutEffect(() => {
    if (layerRef.current) layerRef.current.inert = !isPresent
  }, [isPresent])

  return (
    <div ref={layerRef} className={cn('fixed inset-0 z-[60] flex overflow-hidden', place)}>
      <Backdrop
        onPointerDown={() => {
          closesList.current = !isTop()
        }}
        onClick={() => {
          if (!closesList.current) onClose()
          closesList.current = false
        }}
      />
      <Appearing
        ref={panelRef}
        tabIndex={-1}
        role={role}
        aria-modal="true"
        className={cn('relative w-full z-10 flex flex-col outline-none', className)}
        {...panel}
      >
        {children}
      </Appearing>
    </div>
  )
}
