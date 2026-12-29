import { create } from 'zustand'

export type SortField = 'position' | 'updated_at' | 'created_at' | 'title'
export type SortDirection = 'asc' | 'desc'
export type DueDateFilter = 'all' | 'today' | 'upcoming' | 'overdue' | 'no-date'

interface FilterSortState {
  sortField: SortField
  sortDirection: SortDirection
  priorityFilter: number | null
  dueDateFilter: DueDateFilter
  folderFilter: string | null
  showBucketListInAll: boolean
  isDrawerOpen: boolean

  // Actions
  setSortField: (field: SortField) => void
  setSortDirection: (direction: SortDirection) => void
  toggleSortDirection: () => void
  setPriorityFilter: (priority: number | null) => void
  setDueDateFilter: (filter: DueDateFilter) => void
  setFolderFilter: (folderId: string | null) => void
  setShowBucketListInAll: (show: boolean) => void
  toggleShowBucketListInAll: () => void
  setIsDrawerOpen: (isOpen: boolean) => void
  /** Shows every task again and leaves the order as it is. */
  clearFilters: () => void
  resetFilters: () => void
}

export const useFilterSortStore = create<FilterSortState>((set, get) => ({
  sortField: 'position',
  sortDirection: 'asc',
  priorityFilter: null,
  dueDateFilter: 'all',
  folderFilter: null,
  showBucketListInAll: false,
  isDrawerOpen: false,

  setSortField: (field) => set({ sortField: field }),
  setSortDirection: (direction) => set({ sortDirection: direction }),
  toggleSortDirection: () =>
    set({ sortDirection: get().sortDirection === 'asc' ? 'desc' : 'asc' }),

  setPriorityFilter: (priority) => set({ priorityFilter: priority }),
  setDueDateFilter: (filter) => set({ dueDateFilter: filter }),
  setFolderFilter: (folderId) => set({ folderFilter: folderId }),
  setShowBucketListInAll: (show) => set({ showBucketListInAll: show }),
  toggleShowBucketListInAll: () =>
    set({ showBucketListInAll: !get().showBucketListInAll }),
  setIsDrawerOpen: (isOpen) => set({ isDrawerOpen: isOpen }),

  clearFilters: () => set({ priorityFilter: null, dueDateFilter: 'all', folderFilter: null }),
  resetFilters: () =>
    set({
      sortField: 'position',
      sortDirection: 'asc',
      priorityFilter: null,
      dueDateFilter: 'all',
      folderFilter: null,
      showBucketListInAll: false,
    }),
}))
