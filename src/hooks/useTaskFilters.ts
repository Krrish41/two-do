import { useFilterSortStore, type DueDateFilter } from '../stores/filterSortStore'
import { useNoteStore } from '../stores/noteStore'
import { IMPORTANT_FROM } from '../lib/priorities'

export type TaskView = 'all' | 'important' | 'completed' | 'bucket-list' | 'folder'

/** The lowest priority that can be found in this view */
export const getLowestPriority = (view: TaskView) => (view === 'important' ? IMPORTANT_FROM : 0)

/**
 * The filters as far as this view can have a match for them. The others stay chosen for the views they belong to,
 * but do nothing here: nothing under "Important" is low, and nothing that is completed is overdue.
 */
export function useTaskFilters(view: TaskView) {
  const chosenPriority = useFilterSortStore((s) => s.priorityFilter)
  const chosenDueDate = useFilterSortStore((s) => s.dueDateFilter)
  const chosenFolder = useFilterSortStore((s) => s.folderFilter)
  const showBucketListInAll = useFilterSortStore((s) => s.showBucketListInAll)
  // The chosen folder may be deleted by now
  const isFolderThere = useNoteStore((s) => s.folders.some((f) => f.id === chosenFolder))

  const priority = chosenPriority !== null && chosenPriority >= getLowestPriority(view) ? chosenPriority : null
  const dueDate: DueDateFilter = view === 'completed' && chosenDueDate === 'overdue' ? 'all' : chosenDueDate
  const folderId = view === 'all' && isFolderThere ? chosenFolder : null
  return {
    priority,
    dueDate,
    folderId,
    /** Whether they hide a task */
    isHiding: priority !== null || dueDate !== 'all' || folderId !== null,
    showBucketList: view === 'all' && showBucketListInAll,
  }
}
