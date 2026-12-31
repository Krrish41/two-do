import { useMemo } from 'react'
import { getTagCounts } from '../lib/noteQueries'
import { getBucketListFolderId, getDeletedTasks, getTaskCounts } from '../lib/taskQueries'
import { useNoteStore } from '../stores/noteStore'
import { useTaskStore } from '../stores/taskStore'
import { useToday } from './useToday'

/** The numbers beside the pages, folders and tags, for the sidebar and for the menu on phones. */
export function useCounts() {
  const tasks = useTaskStore((s) => s.tasks)
  const notes = useNoteStore((s) => s.notes)
  const noteTags = useNoteStore((s) => s.noteTags)
  const bucketListFolderId = useNoteStore((s) => getBucketListFolderId(s.folders))
  const today = useToday()

  const taskCounts = useMemo(() => getTaskCounts(tasks, bucketListFolderId, today), [tasks, bucketListFolderId, today])
  const deletedTasks = useMemo(() => getDeletedTasks(tasks).length, [tasks])
  const deletedNotes = useMemo(() => notes.filter((n) => n.deleted_at !== null).length, [notes])
  const byTag = useMemo(() => getTagCounts(notes, noteTags), [notes, noteTags])

  return { ...taskCounts, notes: notes.length - deletedNotes, bin: deletedTasks + deletedNotes, byTag }
}
