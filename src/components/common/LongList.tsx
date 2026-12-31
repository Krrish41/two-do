import React from 'react'
import { useDrawnCount } from '../../hooks/useDrawnCount'
import { BrokenEntry, type BrokenEntryProps } from './BrokenEntry'
import { ErrorBoundary } from './ErrorBoundary'

export interface LongListProps<T> {
  items: T[]
  name: BrokenEntryProps['name']
  className: string
  /** The size of an entry that is not drawn yet */
  placeholderClassName: string
  children: (item: T) => React.ReactNode
}

/** A component of its own, so that an error in it belongs to this entry and not to the list. */
function Entry<T>({ item, children }: { item: T; children: (item: T) => React.ReactNode }) {
  return <>{children(item)}</>
}

/** A list or grid of any length that draws only what is on the screen or near it. */
export function LongList<T extends { id: string }>({ items, name, className, placeholderClassName, children }: LongListProps<T>) {
  const { drawn, restRef } = useDrawnCount(items.length)
  return (
    <div className={className}>
      {items.slice(0, drawn).map((item) => (
        <ErrorBoundary
          key={item.id}
          resetKey={item}
          fallback={<BrokenEntry name={name} className={placeholderClassName} />}
        >
          <Entry item={item}>{children}</Entry>
        </ErrorBoundary>
      ))}
      {items.slice(drawn).map((_, index) => (
        <div key={index} ref={index === 0 ? restRef : undefined} aria-hidden="true" className={placeholderClassName} />
      ))}
    </div>
  )
}
