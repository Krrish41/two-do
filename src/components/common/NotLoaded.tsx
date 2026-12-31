import React from 'react'
import { AlertCircle } from 'lucide-react'
import { GlassButton } from '../glass/GlassButton'
import { EmptyState } from './EmptyState'
import { useNoteStore } from '../../stores/noteStore'
import { useTaskStore } from '../../stores/taskStore'
import { cn } from '../../lib/utils'

/** Everything that is missing, whichever page asks for it: the folders of the tasks come with the notes. */
function loadMissing() {
  for (const { getState } of [useTaskStore, useNoteStore]) if (getState().hasFailed) getState().retryLoad()
}

const getLoadState = ({ hasLoaded, hasFailed }: { hasLoaded: boolean; hasFailed: boolean }) =>
  hasLoaded ? 'loaded' : hasFailed ? 'failed' : 'loading'

/** For the line below the title of a page */
export const getLoadingText = (hasFailed: boolean) => (hasFailed ? 'Not loaded' : 'Loading...')

export interface NotLoadedProps {
  name: 'tasks' | 'notes'
  /** Of the list, and of one entry in it */
  className: string
  placeholderClassName: string
}

/**
 * Stands above a list until it is loaded, also when single entries are there already: a new one, or a live change from
 * the other person. When loading fails it says so, and the page does not look as if that were everything.
 */
export const NotLoaded: React.FC<NotLoadedProps> = ({ name, className, placeholderClassName }) => {
  const tasks = useTaskStore(getLoadState)
  const notes = useNoteStore(getLoadState)
  const state = name === 'tasks' ? tasks : notes
  if (state === 'loaded') return null

  return state === 'failed' ? (
    <EmptyState
      icon={<AlertCircle size={32} />}
      title={`Couldn't load your ${name}`}
      text="Something is wrong with the connection or the server."
    >
      <GlassButton size="sm" onClick={loadMissing}>
        Try again
      </GlassButton>
    </EmptyState>
  ) : (
    <div role="status" aria-label={`Loading ${name}`} className={className}>
      {[0, 1, 2].map((n) => (
        <div
          key={n}
          className={cn('rounded-2xl bg-surface/60 border border-glass-border-subtle animate-pulse', placeholderClassName)}
        />
      ))}
    </div>
  )
}
