import React, { useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import avatarA from '../../assets/avatar-a.svg'
import avatarB from '../../assets/avatar-b.svg'
import { getTodayDateString } from '../../lib/dates'
import { DEMO_NOTES, DEMO_TASKS } from '../../lib/demoData'
import { NoteCard } from '../notes/NoteCard'
import { TaskItem } from '../tasks/TaskItem'

const today = getTodayDateString()
const showTask = (id: string) => <TaskItem task={DEMO_TASKS.find((task) => task.id === id)!} today={today} />
const showNote = (id: string) => <NoteCard note={DEMO_NOTES.find((note) => note.id === id)!} />
const showAvatar = (picture: string) => <img src={picture} alt="" className="w-full" />

interface Card {
  content: React.ReactNode
  width: number
  /** Its middle, in pixels from the middle of the page */
  x: number
  y: number
  /** In degrees */
  turn: number
  /** How far it goes with the pointer. What moves more seems to be closer. */
  reach: number
}

const CARDS: Card[] = [
  { content: showTask('demo-task-1'), width: 330, x: -450, y: -310, turn: -4, reach: 18 },
  { content: showNote('demo-note-1'), width: 290, x: -610, y: -70, turn: -6, reach: 34 },
  { content: showAvatar(avatarA), width: 84, x: -345, y: -130, turn: 8, reach: 50 },
  { content: showTask('demo-task-5'), width: 330, x: -460, y: 170, turn: 5, reach: 26 },
  { content: showTask('demo-task-7'), width: 330, x: -680, y: 330, turn: -3, reach: 14 },
  { content: showNote('demo-note-2'), width: 290, x: 510, y: -240, turn: 5, reach: 30 },
  { content: showTask('demo-task-2'), width: 330, x: 640, y: 0, turn: -4, reach: 20 },
  { content: showAvatar(avatarB), width: 84, x: 345, y: 50, turn: -8, reach: 50 },
  { content: showTask('demo-task-3'), width: 330, x: 470, y: 190, turn: 4, reach: 26 },
  { content: showTask('demo-task-9'), width: 330, x: 690, y: 345, turn: -5, reach: 14 },
]

/** So often the pointer is looked at. The transition fills the time in between, on any screen. */
const FOLLOW_EVERY_MS = 30

/** A few cards of the sample lists around the login form. They are only a picture: nothing in them can be reached. */
export const LoginCards: React.FC = () => {
  const areaRef = useRef<HTMLDivElement>(null)
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    const area = areaRef.current!
    area.inert = true
    if (prefersReducedMotion) return

    let followedAt = 0
    const follow = ({ pointerType, clientX, clientY, timeStamp }: PointerEvent) => {
      if (pointerType !== 'mouse' || timeStamp - followedAt < FOLLOW_EVERY_MS) return
      followedAt = timeStamp
      const x = clientX / window.innerWidth - 0.5
      const y = clientY / window.innerHeight - 0.5
      CARDS.forEach(({ reach }, i) => {
        const card = area.children[i] as HTMLElement
        card.style.translate = `${(x * reach).toFixed(1)}px ${(y * reach).toFixed(1)}px`
      })
    }
    window.addEventListener('pointermove', follow, { passive: true })
    return () => window.removeEventListener('pointermove', follow)
  }, [prefersReducedMotion])

  return (
    <div ref={areaRef} aria-hidden="true" className="absolute inset-0 hidden lg:block">
      {CARDS.map(({ content, width, x, y, turn }, i) => (
        <div
          key={i}
          className="absolute transition-[translate] duration-500 ease-out"
          style={{
            width,
            left: `calc(50% + ${x}px)`,
            top: `calc(50% + ${y}px)`,
            transform: `translate(-50%, -50%) rotate(${turn}deg)`,
          }}
        >
          {content}
        </div>
      ))}
    </div>
  )
}
