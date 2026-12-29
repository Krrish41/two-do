import React from 'react'
import { motion } from 'framer-motion'

export interface BackdropProps {
  onClick: () => void
}

/** Dims the page behind an open window. The same for every window. */
export const Backdrop: React.FC<BackdropProps> = ({ onClick }) => (
  <motion.div
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
    transition={{ duration: 0.2 }}
    onClick={onClick}
    className="fixed inset-0 bg-black/40 backdrop-blur-sm"
  />
)
