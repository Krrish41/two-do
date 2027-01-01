import React from 'react'
import { Appearing } from '../common/Appearing'

export interface BackdropProps {
  onClick: () => void
  onPointerDown?: () => void
}

/** Dims the page behind an open window. The same for every window. */
export const Backdrop: React.FC<BackdropProps> = (props) => (
  <Appearing {...props} className="fixed inset-0 bg-[#1F1630]/45 backdrop-blur-sm" />
)
