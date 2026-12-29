import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  SortIcon,
  FilterIcon,
  CloseIcon,
  FlagIcon,
  CalendarIcon,
  FolderIcon,
  HeartIcon,
} from '../icons'
import { GlassButton } from '../glass/GlassButton'
import { FolderIconRenderer } from './FolderIconRenderer'
import {
  useFilterSortStore,
  type SortField,
  type DueDateFilter,
} from '../../stores/filterSortStore'
import { useNoteStore } from '../../stores/noteStore'
import { useDialog } from '../../hooks/useOverlay'
import { getCustomFolders } from '../../lib/taskQueries'
import { cn } from '../../lib/utils'

export interface FilterSortDrawerProps {
  showDueDateFilter?: boolean
  showFolderFilter?: boolean
}

export const FilterSortDrawer: React.FC<FilterSortDrawerProps> = ({
  showDueDateFilter = true,
  showFolderFilter = true,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const panelRef = useDialog(isOpen, () => setIsOpen(false))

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
        size="sm"
        onClick={() => setIsOpen(true)}
        className="relative flex items-center gap-1.5 font-bold flex-shrink-0"
      >
        <FilterIcon size={14} />
        <span className="hidden min-[400px]:inline">Sort & Filter</span>
        <span className="min-[400px]:hidden">Filter</span>
        {hasActiveFilters && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-rose-500 border-2 border-white dark:border-[#181226]" />
        )}
      </GlassButton>

      {/* Drawer Dialog */}
      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm"
            />

            {/* Modal Dialog Body */}
            <motion.div
              ref={panelRef}
              tabIndex={-1}
              role="dialog"
              aria-modal="true"
              aria-label="Sort and filter"
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ type: 'spring', stiffness: 350, damping: 28 }}
              className="outline-none relative w-full max-w-md glass-panel-elevated p-6 rounded-3xl shadow-2xl border border-glass-border z-10 flex flex-col gap-5 max-h-[90vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-glass-border-subtle">
                <div className="flex items-center gap-2">
                  <FilterIcon size={18} className="text-lavender-accent" />
                  <h3 className="font-extrabold text-lg text-ink tracking-tight">Sort & Filter</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-xl hover:bg-surface text-ink-muted hover:text-ink transition-colors"
                >
                  <CloseIcon size={20} />
                </button>
              </div>

              {/* Sort By Section */}
              <div className="flex flex-col gap-2.5">
                <label className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                  <SortIcon size={14} className="text-lavender-accent" />
                  Sort By
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { field: 'position' as SortField, label: 'Manual Order' },
                    { field: 'created_at' as SortField, label: 'Date Created' },
                    { field: 'title' as SortField, label: 'Title (A–Z)' },
                  ].map(({ field, label }) => {
                    const isSelected = sortField === field
                    return (
                      <button
                        key={field}
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
                          } else {
                            setSortField(field)
                            setSortDirection('asc')
                          }
                        }}
                        style={
                          isSelected
                            ? { background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)', color: '#FFFFFF' }
                            : { color: 'var(--color-ink)' }
                        }
                        className={cn(
                          'px-3.5 py-2 rounded-xl text-xs font-bold transition-all border text-center flex items-center gap-1.5 flex-1 min-w-[100px] justify-center select-none',
                          isSelected
                            ? 'border-white/20 shadow-xs'
                            : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                        )}
                      >
                        <span className="whitespace-nowrap">{label}</span>
                        {isSelected && (
                          <span className="text-xs ml-0.5 font-bold">
                            {sortDirection === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Priority Filter Section */}
              <div className="flex flex-col gap-2.5">
                <label className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                  <FlagIcon size={14} className="text-lavender-accent" />
                  Priority
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { val: null, label: 'All' },
                    { val: 0, label: 'None' },
                    { val: 1, label: 'Low (P1)' },
                    { val: 2, label: 'Med (P2)' },
                    { val: 3, label: 'Urgent (P3)' },
                  ].map((p) => {
                    const isSelected = priorityFilter === p.val
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => setPriorityFilter(p.val)}
                        style={
                          isSelected
                            ? { background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)', color: '#FFFFFF' }
                            : { color: 'var(--color-ink)' }
                        }
                        className={cn(
                          'px-3 py-2 rounded-xl text-xs font-bold transition-all border text-center flex-1 min-w-[65px] select-none',
                          isSelected
                            ? 'border-white/20 shadow-xs'
                            : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                        )}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Due Date Filter Section */}
              {showDueDateFilter && (
                <div className="flex flex-col gap-2.5">
                  <label className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                    <CalendarIcon size={14} className="text-lavender-accent" />
                    Due Date
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { val: 'all' as DueDateFilter, label: 'All Dates' },
                      { val: 'today' as DueDateFilter, label: 'Due Today' },
                      { val: 'upcoming' as DueDateFilter, label: 'Upcoming' },
                      { val: 'overdue' as DueDateFilter, label: 'Overdue' },
                      { val: 'no-date' as DueDateFilter, label: 'No Date' },
                    ].map((d) => {
                      const isSelected = dueDateFilter === d.val
                      return (
                        <button
                          key={d.val}
                          type="button"
                          onClick={() => setDueDateFilter(d.val)}
                          style={
                            isSelected
                              ? { background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)', color: '#FFFFFF' }
                              : { color: 'var(--color-ink)' }
                          }
                          className={cn(
                            'px-2.5 py-2 rounded-xl text-xs font-bold transition-all border text-center select-none truncate cursor-pointer',
                            isSelected
                              ? 'border-white/20 shadow-xs'
                              : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                          )}
                        >
                          {d.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Folder Filter Section */}
              {showFolderFilter && assignableFolders.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <label className="text-xs font-bold text-ink-muted uppercase tracking-wider flex items-center gap-1.5">
                    <FolderIcon size={14} className="text-lavender-accent" />
                    Folder
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => setFolderFilter(null)}
                      style={
                        folderFilter === null
                          ? { background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)', color: '#FFFFFF' }
                          : { color: 'var(--color-ink)' }
                      }
                      className={cn(
                        'px-3 py-1.5 rounded-xl text-xs font-bold transition-all border',
                        folderFilter === null
                          ? 'border-white/20 shadow-xs'
                          : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                      )}
                    >
                      All Folders
                    </button>
                    {assignableFolders.map((f) => {
                      const isSelected = folderFilter === f.id
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFolderFilter(f.id)}
                          style={
                            isSelected
                              ? { background: 'linear-gradient(135deg, #683CB8 0%, #1B6CB5 100%)', color: '#FFFFFF' }
                              : { color: 'var(--color-ink)' }
                          }
                          className={cn(
                            'px-3 py-1.5 rounded-xl text-xs font-bold transition-all border flex items-center gap-1.5',
                            isSelected
                              ? 'border-white/20 shadow-xs'
                              : 'bg-surface text-ink border-glass-border hover:bg-surface-elevated'
                          )}
                        >
                          <FolderIconRenderer icon={f.icon} size={14} className="flex-shrink-0" />
                          <span>{f.name}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Include Bucket List Toggle (for All Tasks view) */}
              {showFolderFilter && (
                <div className="flex items-center justify-between p-3.5 rounded-2xl glass-panel-subtle border border-glass-border">
                  <div className="flex items-center gap-2.5">
                    <div className={cn(
                      'w-8 h-8 rounded-xl flex items-center justify-center transition-colors',
                      showBucketListInAll ? 'bg-rose-500/20 text-rose-500' : 'bg-surface text-ink-muted'
                    )}>
                      <HeartIcon size={16} className={showBucketListInAll ? 'fill-rose-500/40' : ''} />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-ink">Include Bucket List</span>
                      <span className="text-[10.5px] text-ink-muted">Show dream goals in All Tasks</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showBucketListInAll}
                    aria-label="Include Bucket List"
                    onClick={toggleShowBucketListInAll}
                    className={cn(
                      'w-11 h-6 rounded-full transition-colors relative cursor-pointer',
                      showBucketListInAll ? 'bg-rose-500' : 'bg-slate-300 dark:bg-white/20'
                    )}
                  >
                    <motion.div
                      animate={{ x: showBucketListInAll ? 22 : 2 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                      className="w-5 h-5 rounded-full bg-white shadow-xs mt-0.5"
                    />
                  </button>
                </div>
              )}

              {/* Actions Footer */}
              <div className="flex items-center justify-between pt-3 border-t border-glass-border-subtle mt-2">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-bold text-rose-500 hover:underline px-2 py-1"
                >
                  Reset All
                </button>
                <GlassButton
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => setIsOpen(false)}
                  className="font-bold px-6 shadow-md"
                >
                  Apply Filters
                </GlassButton>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
