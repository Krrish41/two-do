import { useMemo } from 'react'
import { getTagCounts } from '../lib/noteQueries'
import { getDeletedTasks, getTaskCounts } from '../lib/taskQueries'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'
import { useBucketList } from './useBucketList'
import { useToday } from './useToday'

/** The numbers beside the pages, folders and tags, for the sidebar and for the menu on phones. */
export function useCounts() {
  const tasks = useTaskStore((s) => s.tasks)
  const notes = useNoteStore((s) => s.notes)
  const noteTags = useNoteStore((s) => s.noteTags)
  const bucketList = useBucketList()
  const today = useToday()

  const taskCounts = useMemo(() => getTaskCounts(tasks, bucketList.folderId, today), [tasks, bucketList.folderId, today])
  const deletedTasks = useMemo(() => getDeletedTasks(tasks).length, [tasks])
  const deletedNotes = useMemo(() => notes.filter((n) => n.deleted_at !== null).length, [notes])
  const byTag = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])

  return {
    ...taskCounts,
    // Until it is known what belongs to the Bucket List this number would be too high, and jump a moment later
    all: bucketList.state === 'loading' ? 0 : taskCounts.all,
    notes: notes.length - deletedNotes,
    bin: deletedTasks + deletedNotes,
    byTag,
  }
}
