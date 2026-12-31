import { useEffect, useRef, useState, type RefObject } from 'react'

/** So far below the screen everything is drawn already, or fast scrolling would run into empty places. */
const AHEAD_PX = 1000
const STEP = 12
/** The least room that a task, or a third of a row of notes, takes up */
const ITEM_HEIGHT_PX = 62

/**
 * How many entries of a long list are drawn. It starts with one screen of them and goes on as the end comes
 * closer. What is not drawn yet needs a placeholder that keeps its room; `restRef` belongs on the first one.
 */
export function useDrawnCount(total: number, isFarDown = false): { drawn: number; restRef: RefObject<HTMLDivElement> } {
  const [drawn, setDrawn] = useState(() => (isFarDown ? 0 : Math.ceil(window.innerHeight / ITEM_HEIGHT_PX) + 4))
  const restRef = useRef<HTMLDivElement>(null)
  const isComplete = drawn >= total

  useEffect(() => {
    const rest = restRef.current
    if (isComplete || !rest) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        // An empty place on the screen, after a jump to the end: fill it in a few big steps
        const isSeen = entry.boundingClientRect.top < window.innerHeight
        setDrawn((count) => (isSeen ? Math.max(count * 2, STEP) : count + STEP))
      },
      // Without an end at the top: after a jump the first placeholder lies above the screen
      { rootMargin: `1000000px 0px ${AHEAD_PX}px` }
    )
    // Reports once at the start, so this goes on until enough is drawn
    observer.observe(rest)
    return () => observer.disconnect()
  }, [drawn, isComplete])

  return { drawn, restRef }
}
