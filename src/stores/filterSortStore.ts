import { create } from 'zustand'

export type SortField = 'position' | 'created_at' | 'title'
export type SortDirection = 'asc' | 'desc'
export type DueDateFilter = 'all' | 'today' | 'upcoming' | 'overdue' | 'no-date'

interface FilterSortState {
  sortField: SortField
  sortDirection: SortDirection
  priorityFilter: number | null
  dueDateFilter: DueDateFilter
  folderFilter: string | null
  showBucketListInAll: boolean

  // Actions
  /** The second click on the same field turns the order around. The manual order has only one direction. */
  chooseSort: (field: SortField) => void
  setPriorityFilter: (priority: number | null) => void
  setDueDateFilter: (filter: DueDateFilter) => void
  setFolderFilter: (folderId: string | null) => void
  toggleShowBucketListInAll: () => void
  /** Shows every task again and leaves the order as it is. */
  clearFilters: () => void
  resetFilters: () => void
}

const NO_FILTERS = { priorityFilter: null, dueDateFilter: 'all', folderFilter: null } as const

export const useFilterSortStore = create<FilterSortState>((set) => ({
  sortField: 'position',
  sortDirection: 'asc',
  ...NO_FILTERS,
  showBucketListInAll: false,

  chooseSort: (field) =>
    set((s) => ({
      sortField: field,
      sortDirection: field !== 'position' && field === s.sortField && s.sortDirection === 'asc' ? 'desc' : 'asc',
    })),
  setPriorityFilter: (priority) => set({ priorityFilter: priority }),
  setDueDateFilter: (filter) => set({ dueDateFilter: filter }),
  setFolderFilter: (folderId) => set({ folderFilter: folderId }),
  toggleShowBucketListInAll: () => set((s) => ({ showBucketListInAll: !s.showBucketListInAll })),

  clearFilters: () => set(NO_FILTERS),
  resetFilters: () => set({ ...NO_FILTERS, sortField: 'position', sortDirection: 'asc', showBucketListInAll: false }),
}))
