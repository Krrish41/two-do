import React, { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useOnline } from '../../hooks/useOnline'
import { isDemoVisit, leaveDemo } from '../../lib/demo'

export interface CollapsingHeaderProps {
  title: string
  /** Shows the way back to the menu instead of the logo */
  isInMenu?: boolean
}

/** After this way the change is complete, and scrolling on costs nothing. */
const COLLAPSED_AT = 40

/**
 * Top of every page on phones: a bar that stays, and below it the large title that scrolls away with the page.
 * While the title goes, it fades out and shows up small in the bar. Only opacity and position change, never a
 * height: a header that shrinks while scrolling changes the page height, which moves the page, which changes
 * the header again. On pages a little taller than the screen that never ends.
 *
 * The scroll position is a CSS variable from 0 to 40 on the two elements that need it. React does not render.
 */
export const CollapsingHeader: React.FC<CollapsingHeaderProps> = ({ title, isInMenu = false }) => {
  const isOnline = useOnline()
  const barRef = useRef<HTMLElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    let shown = -1
    const update = () => {
      const scrolled = Math.min(Math.max(window.scrollY, 0), COLLAPSED_AT)
      if (scrolled === shown) return
      shown = scrolled
      barRef.current?.style.setProperty('--scrolled', String(scrolled))
      titleRef.current?.style.setProperty('--scrolled', String(scrolled))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])

  return (
    <>
      <header
        ref={barRef}
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
        className="md:hidden sticky top-0 z-40 w-full select-none"
      >
        {/* At the top the bar has no background of its own, so there is no edge between it and the page */}
        <div
          style={{ opacity: 'calc(var(--scrolled) / 40)' }}
          className="absolute inset-0 bg-raised border-b border-glass-border-subtle pointer-events-none"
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
            <span
              aria-hidden="true"
              style={{
                opacity: 'calc(1 - var(--scrolled) / 20)',
                transform: 'translateY(calc(min(var(--scrolled) / 20, 1) * -4px))',
              }}
              className="absolute left-0 text-xs font-semibold text-ink-muted tracking-tight"
            >
              {isInMenu ? 'Menu' : 'Two-Do'}
            </span>
            <span
              aria-hidden="true"
              style={{
                opacity: 'calc(var(--scrolled) / 20 - 1)',
                transform: 'translateY(calc((2 - max(var(--scrolled) / 20, 1)) * 4px))',
              }}
              className="absolute left-0 max-w-full text-sm font-bold text-ink tracking-tight truncate"
            >
              {title}
            </span>
          </div>

          {!isOnline && (
            <span
              role="status"
              className="flex-shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-amber-accent bg-surface border border-glass-border"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Offline
            </span>
          )}

          {isDemoVisit && (
            <button
              type="button"
              onClick={leaveDemo}
              className="relative flex-shrink-0 text-xs font-bold text-lavender-accent active:opacity-75 after:absolute after:-inset-3 after:content-['']"
            >
              Back to sign-in
            </button>
          )}
        </div>
      </header>

      <h1
        ref={titleRef}
        style={{ opacity: 'calc(1 - var(--scrolled) / 26)' }}
        className="md:hidden h-8 px-3.5 sm:px-0 text-2xl font-extrabold text-ink tracking-tight leading-8 truncate select-none"
      >
        {title}
      </h1>
    </>
  )
}
