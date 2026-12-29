import React from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { motion, useScroll, useTransform } from 'framer-motion'
import { useOnline } from '../../hooks/useOnline'

export interface CollapsingHeaderProps {
  title: string
  /** Shows the way back to the menu instead of the logo */
  isInMenu?: boolean
}

/**
 * Top of every page on phones: a bar that stays, and below it the large title that scrolls away with the page.
 * While the title goes, it fades out and shows up small in the bar. Only opacity and position change, never a
 * height: a header that shrinks while scrolling changes the page height, which moves the page, which changes
 * the header again. On pages a little taller than the screen that never ends.
 */
export const CollapsingHeader: React.FC<CollapsingHeaderProps> = ({ title, isInMenu = false }) => {
  const isOnline = useOnline()
  const { scrollY } = useScroll()

  const wordmarkOpacity = useTransform(scrollY, [0, 20], [1, 0])
  const wordmarkY = useTransform(scrollY, [0, 20], [0, -4])
  const largeTitleOpacity = useTransform(scrollY, [0, 26], [1, 0])
  const smallTitleOpacity = useTransform(scrollY, [20, 40], [0, 1])
  const smallTitleY = useTransform(scrollY, [20, 40], [4, 0])
  // At the top the bar has no background of its own, so there is no edge between it and the page
  const glassOpacity = useTransform(scrollY, [0, 40], [0, 1])

  return (
    <>
      <header
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        className="md:hidden sticky top-0 z-40 w-full select-none"
      >
        <motion.div
          style={{ opacity: glassOpacity }}
          className="absolute inset-0 bg-white/80 dark:bg-[#181226]/85 backdrop-blur-xl border-b border-glass-border-subtle pointer-events-none"
        />

        <div className="relative flex items-center gap-2 h-11 px-3.5 sm:px-0 min-w-0">
          {isInMenu ? (
            // The area to tap reaches over the word "Menu" beside it
            <Link
              to="/menu"
              className="relative flex-shrink-0 inline-flex items-center text-lavender-accent active:opacity-75 after:absolute after:-inset-3 after:-right-14 after:content-['']"
              aria-label="Back to Menu"
            >
              <ChevronLeft className="w-5 h-5 -ml-1" />
            </Link>
          ) : (
            <Link
              to="/today"
              className="relative flex-shrink-0 inline-flex items-center focus:outline-none active:opacity-75 after:absolute after:-inset-3 after:content-['']"
              title="Two-Do"
            >
              <img src="./logo.svg" alt="Two-Do" className="w-5 h-5" />
            </Link>
          )}

          <div className="relative flex-1 h-5 flex items-center min-w-0 overflow-hidden pointer-events-none">
            <motion.span
              aria-hidden="true"
              style={{ opacity: wordmarkOpacity, y: wordmarkY }}
              className="absolute left-0 text-xs font-semibold text-ink-muted tracking-tight"
            >
              {isInMenu ? 'Menu' : 'Two-Do'}
            </motion.span>
            <motion.span
              aria-hidden="true"
              style={{ opacity: smallTitleOpacity, y: smallTitleY }}
              className="absolute left-0 max-w-full text-sm font-bold text-ink tracking-tight truncate"
            >
              {title}
            </motion.span>
          </div>

          {!isOnline && (
            <span
              role="status"
              className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Offline
            </span>
          )}
        </div>
      </header>

      <motion.h1
        style={{ opacity: largeTitleOpacity }}
        className="md:hidden h-8 px-3.5 sm:px-0 text-2xl font-extrabold text-ink tracking-tight leading-8 truncate select-none"
      >
        {title}
      </motion.h1>
    </>
  )
}
