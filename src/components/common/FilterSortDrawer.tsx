import React, { useState } from 'react'
import { motion } from 'framer-motion'
import {
  SortIcon,
  FilterIcon,
  FlagIcon,
  CalendarIcon,
  FolderIcon,
  HeartIcon,
} from '../icons'
import { GlassButton } from '../glass/GlassButton'
import { GlassModal } from '../glass/GlassModal'
import { ChoiceButton } from './ChoiceButton'
import { FolderIconRenderer } from './FolderIconRenderer'
import {
  useFilterSortStore,
  type SortField,
  type DueDateFilter,
} from '../../stores/filterSortStore'
import { useNoteStore } from '../../stores/noteStore'
import { getCustomFolders } from '../../lib/taskQueries'
import { cn } from '../../lib/utils'

const SORT_FIELDS: { field: SortField; label: string }[] = [
  { field: 'position', label: 'Manual' },
  { field: 'created_at', label: 'Created' },
  { field: 'title', label: 'Title' },
]

const PRIORITIES = [
  { value: null, label: 'All' },
  { value: 0, label: 'None' },
  { value: 1, label: 'Low' },
  { value: 2, label: 'Med' },
  { value: 3, label: 'Urgent' },
]

const DUE_DATES: { value: DueDateFilter; label: string }[] = [
  { value: 'all', label: 'All Dates' },
  { value: 'today', label: 'Due Today' },
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'no-date', label: 'No Date' },
]

const Section: React.FC<{ icon: React.ReactNode; label: string; children: React.ReactNode }> = ({ icon, label, children }) => (
  <div role="group" aria-label={label} className="flex flex-col gap-2">
    <div className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
      <span className="text-lavender-accent">{icon}</span>
      {label}
    </div>
    {children}
  </div>
)

export interface FilterSortDrawerProps {
  showDueDateFilter?: boolean
  showFolderFilter?: boolean
}

export const FilterSortDrawer: React.FC<FilterSortDrawerProps> = ({
  showDueDateFilter = true,
  showFolderFilter = true,
}) => {
  const [isOpen, setIsOpen] = useState(false)

  const sortField = useFilterSortStore((s) => s.sortField)
  const sortDirection = useFilterSortStore((s) => s.sortDirection)
  const priorityFilter = useFilterSortStore((s) => s.priorityFilter)
  const dueDateFilter = useFilterSortStore((s) => s.dueDateFilter)
  const chosenFolder = useFilterSortStore((s) => s.folderFilter)
  const showBucketListInAll = useFilterSortStore((s) => s.showBucketListInAll)

  const setSortField = useFilterSortStore((s) => s.setSortField)
  const setSortDirection = useFilterSortStore((s) => s.setSortDirection)
  const setPriorityFilter = useFilterSortStore((s) => s.setPriorityFilter)
  const setDueDateFilter = useFilterSortStore((s) => s.setDueDateFilter)
  const setFolderFilter = useFilterSortStore((s) => s.setFolderFilter)
  const toggleShowBucketListInAll = useFilterSortStore((s) => s.toggleShowBucketListInAll)
  const resetFilters = useFilterSortStore((s) => s.resetFilters)

  const folders = useNoteStore((s) => s.folders)
  const assignableFolders = getCustomFolders(folders)
  // The chosen folder may be deleted by now, and then it filters nothing
  const folderFilter = assignableFolders.some((f) => f.id === chosenFolder) ? chosenFolder : null

  // Only the filters this page uses. The others may still be set from another page.
  const hasActiveFilters =
    priorityFilter !== null ||
    (showDueDateFilter && dueDateFilter !== 'all') ||
    (showFolderFilter && (folderFilter !== null || showBucketListInAll))

  return (
    <>
      {/* Trigger Button */}
      <GlassButton
        variant={hasActiveFilters ? 'primary' : 'secondary'}
        size="bar"
        onClick={() => setIsOpen(true)}
        className="relative flex-shrink-0"
      >
        <FilterIcon size={16} />
        <span className="hidden min-[400px]:inline">Sort & Filter</span>
        <span className="min-[400px]:hidden">Filter</span>
        {hasActiveFilters && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white dark:border-[#181226]" />
        )}
      </GlassButton>

      <GlassModal isOpen={isOpen} onClose={() => setIsOpen(false)} title="Sort & Filter" icon={<FilterIcon size={18} />}>
        <div className="flex flex-col gap-5">
          <Section icon={<SortIcon size={14} />} label="Sort by">
            <div className="grid grid-cols-3 gap-2">
              {SORT_FIELDS.map(({ field, label }) => {
                const isSelected = sortField === field
                return (
                  <ChoiceButton
                    key={field}
                    isSelected={isSelected}
                    onClick={() => {
                      setSortField(field)
                      setSortDirection(isSelected && sortDirection === 'asc' ? 'desc' : 'asc')
                    }}
                  >
                    {label}
                    {isSelected && (
                      <span className="absolute right-2.5" aria-label={sortDirection === 'asc' ? 'Ascending' : 'Descending'}>
                        {sortDirection === 'asc' ? '↑' : '↓'}
                      </span>
                    )}
                  </ChoiceButton>
                )
              })}
            </div>
          </Section>

          <Section icon={<FlagIcon size={14} />} label="Priority">
            <div className="grid grid-cols-5 gap-1.5">
              {PRIORITIES.map(({ value, label }) => (
                <ChoiceButton key={label} isSelected={priorityFilter === value} onClick={() => setPriorityFilter(value)}>
                  {label}
                </ChoiceButton>
              ))}
            </div>
          </Section>

          {showDueDateFilter && (
            <Section icon={<CalendarIcon size={14} />} label="Due date">
              <div className="grid grid-cols-3 gap-2">
                {DUE_DATES.map(({ value, label }) => (
                  <ChoiceButton key={value} isSelected={dueDateFilter === value} onClick={() => setDueDateFilter(value)}>
                    {label}
                  </ChoiceButton>
                ))}
              </div>
            </Section>
          )}

          {showFolderFilter && assignableFolders.length > 0 && (
            <Section icon={<FolderIcon size={14} />} label="Folder">
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                <ChoiceButton isSelected={folderFilter === null} onClick={() => setFolderFilter(null)} className="px-3">
                  All Folders
                </ChoiceButton>
                {assignableFolders.map((f) => (
                  <ChoiceButton
                    key={f.id}
                    isSelected={folderFilter === f.id}
                    onClick={() => setFolderFilter(f.id)}
                    className="px-3 max-w-full"
                  >
                    <FolderIconRenderer icon={f.icon} size={14} className="flex-shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </ChoiceButton>
                ))}
              </div>
            </Section>
          )}

          {/* Only "All Tasks" can show the bucket list, too */}
          {showFolderFilter && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-2xl glass-panel-subtle">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors',
                    showBucketListInAll ? 'bg-rose-500/20 text-rose-500' : 'bg-surface text-ink-muted'
                  )}
                >
                  <HeartIcon size={18} className={cn(showBucketListInAll && 'fill-rose-500/40')} />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-bold text-ink">Include Bucket List</span>
                  <span className="text-[11px] text-ink-muted">Show dreams in All Tasks, too</span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={showBucketListInAll}
                aria-label="Include Bucket List"
                onClick={toggleShowBucketListInAll}
                className={cn(
                  'w-11 h-6 rounded-full transition-colors relative cursor-pointer flex-shrink-0',
                  showBucketListInAll ? 'bg-rose-500' : 'bg-slate-300 dark:bg-white/20'
                )}
              >
                <motion.div
                  initial={false}
                  animate={{ x: showBucketListInAll ? 22 : 2 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  className="w-5 h-5 rounded-full bg-white shadow-xs"
                />
              </button>
            </div>
          )}

          {/* The choices count at once, there is nothing to apply */}
          <div className="flex items-center justify-between pt-4 border-t border-glass-border-subtle">
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 px-3 -ml-3 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              Reset All
            </button>
            <GlassButton type="button" size="sm" onClick={() => setIsOpen(false)}>
              Done
            </GlassButton>
          </div>
        </div>
      </GlassModal>
    </>
  )
}
