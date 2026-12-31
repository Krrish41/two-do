import React from 'react'
import { useDrawnCount } from '../../hooks/useDrawnCount'

export interface LongListProps<T> {
  items: T[]
  className: string
  /** The size of an entry that is not drawn yet */
  placeholderClassName: string
  children: (item: T) => React.ReactNode
}

/** A list or grid of any length that draws only what is on the screen or near it. */
export function LongList<T>({ items, className, placeholderClassName, children }: LongListProps<T>) {
  const { drawn, restRef } = useDrawnCount(items.length)
  return (
    <div className={className}>
      {items.slice(0, drawn).map(children)}
      {items.slice(drawn).map((_, index) => (
        <div key={index} ref={index === 0 ? restRef : undefined} aria-hidden="true" className={placeholderClassName} />
      ))}
    </div>
  )
}
