import React, { useState, useMemo } from 'react'
import {
  TrashIcon,
  RestoreIcon,
  NotesIcon,
  CheckCircleIcon,
} from '../components/icons'
import { GlassButton } from '../components/glass/GlassButton'
import { GlassConfirmDialog } from '../components/glass/GlassConfirmDialog'
import { NoteCard } from '../components/notes/NoteCard'
import { CreatorLabel } from '../components/common/CreatorLabel'
import { EmptyState } from '../components/common/EmptyState'
import { LongList } from '../components/common/LongList'
import { NotLoaded } from '../components/common/NotLoaded'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'
import { useAuthStore } from '../stores/authStore'
import { formatDate } from '../lib/dates'
import { getLoadingText, getLoadState } from '../lib/loadState'
import { getDeletedTasks } from '../lib/taskQueries'
import { orUntitled } from '../lib/utils'
import { SlidingTabs } from '../components/common/SlidingTabs'
import { PageLayout } from '../components/layout/PageLayout'

const NOTE_GRID = 'grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-3'
const TASK_LIST = 'flex flex-col gap-2.5'

const count = (items: unknown[], name: string) => `${items.length} ${items.length === 1 ? name : `${name}s`}`

export const RecycleBinPage: React.FC = () => {
  const notes = useNoteStore((s) => s.notes)
  const notesState = useNoteStore(getLoadState)
  const tasksState = useTaskStore(getLoadState)
  const emptyNotesRecycleBin = useNoteStore((s) => s.emptyRecycleBin)

  const tasks = useTaskStore((s) => s.tasks)
  const restoreTask = useTaskStore((s) => s.restoreTask)
  const deleteForeverTask = useTaskStore((s) => s.deleteForeverTask)
  const emptyTasksRecycleBin = useTaskStore((s) => s.emptyTasksRecycleBin)
  const allUsers = useAuthStore((s) => s.allUsers)

  const [activeTab, setActiveTab] = useState<'notes' | 'tasks'>('notes')
  const [isEmptyNotesConfirmOpen, setIsEmptyNotesConfirmOpen] = useState(false)
  const [isEmptyTasksConfirmOpen, setIsEmptyTasksConfirmOpen] = useState(false)
  const [taskToDeleteForever, setTaskToDeleteForever] = useState<string | null>(null)

  const deletedNotes = useMemo(
    () =>
      notes
        .filter((n) => n.deleted_at !== null)
        .sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!)),
    [notes]
  )
  const deletedTasks = useMemo(() => getDeletedTasks(tasks), [tasks])
  const titles = useMemo(() => new Map(tasks.map((t) => [t.id, orUntitled(t.title)])), [tasks])
  const subtaskCounts = useMemo(() => {
    const counts = new Map<string, number>()
    tasks.forEach(({ parent_task_id: parent }) => parent && counts.set(parent, (counts.get(parent) ?? 0) + 1))
    return counts
  }, [tasks])
  const getSubtitle = () => {
    if (notesState === 'loaded' && tasksState === 'loaded') {
      return `${count(deletedNotes, 'note')}, ${count(deletedTasks, 'task')}`
    }
    return getLoadingText(notesState === 'failed' ? notesState : tasksState)
  }

  return (
    <PageLayout
      title="Recycle Bin"
      subtitle={getSubtitle()}
      isInMenu
      actions={
        // Stays while one of the two bins is empty, so that the tabs below do not move
        (deletedNotes.length > 0 || deletedTasks.length > 0) && (
          <GlassButton
            variant="danger"
            size="bar"
            disabled={(activeTab === 'notes' ? deletedNotes : deletedTasks).length === 0}
            onClick={() => (activeTab === 'notes' ? setIsEmptyNotesConfirmOpen(true) : setIsEmptyTasksConfirmOpen(true))}
          >
            <TrashIcon size={16} />
            {activeTab === 'notes' ? 'Empty Notes Bin' : 'Empty Tasks Bin'}
          </GlassButton>
        )
      }
    >
      <SlidingTabs
        items={[
          {
            id: 'notes',
            label: notesState === 'loaded' ? `Notes (${deletedNotes.length})` : 'Notes',
            icon: <NotesIcon size={16} />,
          },
          {
            id: 'tasks',
            label: tasksState === 'loaded' ? `Tasks (${deletedTasks.length})` : 'Tasks',
            icon: <CheckCircleIcon size={16} />,
          },
        ]}
        value={activeTab}
        onChange={setActiveTab}
      />

      {/* Notes Tab Content */}
      {activeTab === 'notes' && (
        <>
          <NotLoaded state={notesState} name="notes" className={NOTE_GRID} placeholderClassName="h-[170px]" />
          {notesState === 'loaded' && deletedNotes.length === 0 && (
            <EmptyState
              icon={<TrashIcon size={32} />}
              title="No deleted notes"
              text="Notes you delete are kept here until you delete them for good."
            />
          )}
          {deletedNotes.length > 0 && (
            <LongList items={deletedNotes} name="note" className={NOTE_GRID} placeholderClassName="h-[170px]">
              {(note) => <NoteCard note={note} isRecycleBin={true} />}
            </LongList>
          )}
        </>
      )}

      {/* Tasks Tab Content */}
      {activeTab === 'tasks' && (
        <>
          <NotLoaded state={tasksState} name="tasks" className={TASK_LIST} placeholderClassName="h-[72px]" />
          {tasksState === 'loaded' && deletedTasks.length === 0 && (
            <EmptyState
              icon={<TrashIcon size={32} />}
              title="No deleted tasks"
              text="Tasks you delete are kept here until you delete them for good."
            />
          )}
          {deletedTasks.length > 0 && (
            <LongList items={deletedTasks} name="task" className={TASK_LIST} placeholderClassName="h-[72px] flex-shrink-0">
              {(task) => {
                const title = orUntitled(task.title)
                const creatorUser = allUsers.find((u) => u.id === task.created_by)
                const subtaskCount = subtaskCounts.get(task.id) ?? 0
                const parentTitle = task.parent_task_id ? titles.get(task.parent_task_id) : undefined

                return (
                  <div
                    className="flex items-center justify-between gap-3 min-h-[72px] py-3 pl-4 pr-3 rounded-2xl bg-surface border border-glass-border"
                  >
                    <div className="flex flex-col gap-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-ink truncate line-through opacity-80">
                          {title}
                        </span>
                        {subtaskCount > 0 && (
                          <span className="flex-shrink-0 text-[10px] font-bold text-ink-muted bg-surface px-1.5 py-0.5 rounded-md border border-glass-border">
                            +{subtaskCount} {subtaskCount === 1 ? 'subtask' : 'subtasks'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] font-medium text-ink-muted">
                        {creatorUser && (
                          <>
                            <CreatorLabel user={creatorUser} />
                            <span>•</span>
                          </>
                        )}
                        <span className="flex-shrink-0">Deleted {formatDate(task.deleted_at)}</span>
                        {parentTitle && (
                          <>
                            <span>•</span>
                            <span className="truncate">Subtask of {parentTitle}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        type="button"
                        onClick={() => restoreTask(task.id)}
                        className="p-2 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25 transition-colors"
                        title="Restore task"
                        aria-label={`Restore ${title}`}
                      >
                        <RestoreIcon size={18} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaskToDeleteForever(task.id)}
                        className="p-2 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors"
                        title="Delete forever"
                        aria-label={`Delete ${title} forever`}
                      >
                        <TrashIcon size={18} />
                      </button>
                    </div>
                  </div>
                )
              }}
            </LongList>
          )}
        </>
      )}

      {/* Confirmation Modals */}
      <GlassConfirmDialog
        isOpen={isEmptyNotesConfirmOpen}
        title="Empty Notes Recycle Bin?"
        description="All notes in the Recycle Bin are deleted for good. This cannot be undone."
        confirmText="Empty Bin"
        variant="danger"
        onConfirm={() => {
          setIsEmptyNotesConfirmOpen(false)
          emptyNotesRecycleBin()
        }}
        onCancel={() => setIsEmptyNotesConfirmOpen(false)}
      />

      <GlassConfirmDialog
        isOpen={isEmptyTasksConfirmOpen}
        title="Empty Tasks Recycle Bin?"
        description="All tasks in the Recycle Bin are deleted for good. This cannot be undone."
        confirmText="Empty Bin"
        variant="danger"
        onConfirm={() => {
          setIsEmptyTasksConfirmOpen(false)
          emptyTasksRecycleBin()
        }}
        onCancel={() => setIsEmptyTasksConfirmOpen(false)}
      />

      <GlassConfirmDialog
        isOpen={Boolean(taskToDeleteForever)}
        title="Delete Task Forever?"
        description="The task and its subtasks are deleted for good. This cannot be undone."
        confirmText="Delete Forever"
        variant="danger"
        onConfirm={() => {
          if (taskToDeleteForever) {
            deleteForeverTask(taskToDeleteForever)
            setTaskToDeleteForever(null)
          }
        }}
        onCancel={() => setTaskToDeleteForever(null)}
      />
    </PageLayout>
  )
}
