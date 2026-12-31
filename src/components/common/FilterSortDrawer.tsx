import React, { useState } from 'react'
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
import { getLowestPriority, useTaskFilters, type TaskView } from '../../hooks/useTaskFilters'
import { PRIORITIES } from '../../lib/priorities'
import { getCustomFolders } from '../../lib/taskQueries'
import { cn, orUntitled } from '../../lib/utils'

const SORT_FIELDS: { field: SortField; label: string }[] = [
  { field: 'position', label: 'Manual' },
  { field: 'created_at', label: 'Created' },
  { field: 'title', label: 'Title' },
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
  /** Only what can change something in this view is offered. */
  view: TaskView
}

export const FilterSortDrawer: React.FC<FilterSortDrawerProps> = ({ view }) => {
  const [isOpen, setIsOpen] = useState(false)

  const sortField = useFilterSortStore((s) => s.sortField)
  const sortDirection = useFilterSortStore((s) => s.sortDirection)
  const filters = useTaskFilters(view)

  const chooseSort = useFilterSortStore((s) => s.chooseSort)
  const setPriorityFilter = useFilterSortStore((s) => s.setPriorityFilter)
  const setDueDateFilter = useFilterSortStore((s) => s.setDueDateFilter)
  const setFolderFilter = useFilterSortStore((s) => s.setFolderFilter)
  const toggleShowBucketListInAll = useFilterSortStore((s) => s.toggleShowBucketListInAll)
  const resetFilters = useFilterSortStore((s) => s.resetFilters)

  const folders = useNoteStore((s) => s.folders)
  const assignableFolders = getCustomFolders(folders)
  const priorities = PRIORITIES.filter((p) => p.value >= getLowestPriority(view))

  const isActive = filters.isHiding || filters.showBucketList || sortField !== 'position'

  return (
    <>
      {/* Trigger Button */}
      <GlassButton
        variant={isActive ? 'primary' : 'secondary'}
        size="bar"
        onClick={() => setIsOpen(true)}
        className="relative flex-shrink-0"
      >
        <FilterIcon size={16} />
        <span className="hidden min-[400px]:inline">Sort & Filter</span>
        <span className="min-[400px]:hidden">Filter</span>
        {isActive && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white dark:border-[#181226]" />
        )}
      </GlassButton>

      <GlassModal isOpen={isOpen} onClose={() => setIsOpen(false)} title="Sort & Filter" icon={<FilterIcon size={18} />}>
        <div className="flex flex-col gap-5">
          <Section icon={<SortIcon size={14} />} label="Sort By">
            <div className="grid grid-cols-3 gap-2">
              {SORT_FIELDS.map(({ field, label }) => {
                const isSelected = sortField === field
                return (
                  <ChoiceButton key={field} isSelected={isSelected} onClick={() => chooseSort(field)}>
                    {/* Finished tasks have no manual order, the latest one comes first */}
                    {field === 'position' && view === 'completed' ? 'Finished' : label}
                    {isSelected && field !== 'position' && (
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
            <div className={cn('grid gap-1.5', priorities.length < PRIORITIES.length ? 'grid-cols-3' : 'grid-cols-5')}>
              <ChoiceButton isSelected={filters.priority === null} onClick={() => setPriorityFilter(null)}>
                All
              </ChoiceButton>
              {priorities.map(({ value, label, name }) => (
                <ChoiceButton
                  key={value}
                  title={name}
                  isSelected={filters.priority === value}
                  onClick={() => setPriorityFilter(value)}
                >
                  {label}
                </ChoiceButton>
              ))}
            </div>
          </Section>

          <Section icon={<CalendarIcon size={14} />} label="Due Date">
            <div className="grid grid-cols-3 gap-2">
              {DUE_DATES.filter(({ value }) => view !== 'completed' || value !== 'overdue').map(({ value, label }) => (
                <ChoiceButton key={value} isSelected={filters.dueDate === value} onClick={() => setDueDateFilter(value)}>
                  {label}
                </ChoiceButton>
              ))}
            </div>
          </Section>

          {view === 'all' && assignableFolders.length > 0 && (
            <Section icon={<FolderIcon size={14} />} label="Folder">
              <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                <ChoiceButton isSelected={filters.folderId === null} onClick={() => setFolderFilter(null)} className="px-3">
                  All Folders
                </ChoiceButton>
                {assignableFolders.map((f) => (
                  <ChoiceButton
                    key={f.id}
                    isSelected={filters.folderId === f.id}
                    onClick={() => setFolderFilter(f.id)}
                    className="px-3 max-w-full"
                  >
                    <FolderIconRenderer folder={f} size={14} isOnAccent={filters.folderId === f.id} className="flex-shrink-0" />
                    <span className="truncate">{orUntitled(f.name)}</span>
                  </ChoiceButton>
                ))}
              </div>
            </Section>
          )}

          {/* Only "All Tasks" can show the bucket list, too */}
          {view === 'all' && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-2xl glass-panel-subtle">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={cn(
                    'w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors',
                    filters.showBucketList ? 'bg-rose-500/20 text-rose-500' : 'bg-surface text-ink-muted'
                  )}
                >
                  <HeartIcon size={18} className={cn(filters.showBucketList && 'fill-rose-500/40')} />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-xs font-bold text-ink">Include Bucket List</span>
                  <span className="text-[11px] text-ink-muted">Show dreams in All Tasks, too</span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={filters.showBucketList}
                aria-label="Include Bucket List"
                onClick={toggleShowBucketListInAll}
                className={cn(
                  'w-11 h-6 rounded-full transition-colors relative cursor-pointer flex-shrink-0',
                  filters.showBucketList ? 'bg-rose-500' : 'bg-slate-300 dark:bg-white/20'
                )}
              >
                <span
                  className={cn(
                    'block w-5 h-5 rounded-full bg-white shadow-xs transition-transform duration-200 motion-reduce:transition-none',
                    filters.showBucketList ? 'translate-x-[22px]' : 'translate-x-0.5'
                  )}
                />
              </button>
            </div>
          )}

          {/* The choices count at once, there is nothing to apply */}
          <div className="flex items-center justify-between pt-4 border-t border-glass-border-subtle">
            <button
              type="button"
              onClick={resetFilters}
              disabled={!isActive}
              className="h-8 px-3 -ml-3 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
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
