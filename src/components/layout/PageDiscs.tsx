import React from 'react'
import { useLocation } from 'react-router-dom'
import { Appearing } from '../common/Appearing'
import { useCreatorTabStore, type Creator } from '../../stores/creatorTabStore'
import { cn } from '../../lib/utils'

/** The middle of a disc, in percent of the width and height of the window */
type Place = readonly [x: number, y: number]
type Places = Record<'mine' | 'partner', Place>

const ON_PAGE: Record<string, Places> = {
  '/login': { mine: [33, 38], partner: [67, 62] },
  '/today': { mine: [38, 26], partner: [80, 80] },
  '/tasks': { mine: [80, 22], partner: [44, 82] },
  '/important': { mine: [30, 74], partner: [72, 20] },
  '/notes': { mine: [60, 88], partner: [88, 24] },
  '/completed': { mine: [86, 78], partner: [42, 28] },
  '/bucket-list': { mine: [46, 12], partner: [62, 86] },
  '/recycle-bin': { mine: [24, 30], partner: [84, 62] },
  '/menu': { mine: [70, 30], partner: [30, 78] },
}
const IN_FOLDER: Places = { mine: [76, 70], partner: [36, 30] }

/** The disc of the chosen person fills the page, the other one only looks in from a corner. */
const ON_TAB: Record<Exclude<Creator, 'all'>, Places> = {
  mine: { mine: [56, 48], partner: [104, 104] },
  partner: { mine: [12, -8], partner: [58, 52] },
}

const DISC = 'w-[--disc] h-[--disc] rounded-full'
const MOVING =
  'transition-transform duration-[900ms] ease-[cubic-bezier(0.45,0,0.15,1)] will-change-transform motion-reduce:transition-none'

const moveTo = ([x, y]: Place) => `translate(calc(${x}vw - 50%), calc(${y}lvh - 50%))`

/**
 * Two large discs behind everything, one for each of the two people, like the two in the logo. Where they overlap is
 * a third color of its own: nothing is see-through, so every color that can be behind a text is known, see
 * theme.test.ts.
 *
 * The overlap is the partner's disc drawn once more inside of mine, which cuts it off. It moves by the difference of
 * the two places, in the same time, and so it stays exactly above the partner's disc while both are on their way.
 * For this the two discs need the same size.
 */
export const PageDiscs: React.FC = () => {
  const { pathname } = useLocation()
  const creator = useCreatorTabStore((s) => s.creator)
  const isFolder = pathname.startsWith('/folder/')
  const { mine, partner } =
    creator !== 'all' ? ON_TAB[creator] : isFolder ? IN_FOLDER : (ON_PAGE[pathname] ?? ON_PAGE['/today'])

  return (
    <Appearing
      aria-hidden="true"
      data-discs
      className="fixed inset-x-0 top-0 h-lvh -z-10 overflow-hidden pointer-events-none [--disc:max(66vw,78lvh)]"
    >
      <div className={cn('absolute left-0 top-0 bg-disc-partner', DISC, MOVING)} style={{ transform: moveTo(partner) }} />
      <div
        className={cn('absolute left-0 top-0 bg-disc-mine overflow-hidden', DISC, MOVING)}
        style={{ transform: moveTo(mine) }}
      >
        <div
          className={cn('bg-disc-both', DISC, MOVING)}
          style={{ transform: `translate(${partner[0] - mine[0]}vw, ${partner[1] - mine[1]}lvh)` }}
        />
      </div>
    </Appearing>
  )
}
