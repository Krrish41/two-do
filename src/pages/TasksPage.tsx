import React, { useCallback, useDeferredValue, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import {
  CheckCircleIcon,
  PlusIcon,
  SearchIcon,
  CheckCheckIcon,
  FlameIcon,
  HeartIcon,
  FolderIcon,
} from '../components/icons'
import { TaskList } from '../components/tasks/TaskList'
import { QuickAddForm } from '../components/tasks/QuickAddForm'
import { FilterSortDrawer } from '../components/common/FilterSortDrawer'
import { GlassInput } from '../components/glass/GlassInput'
import { GlassDatePicker } from '../components/glass/GlassDatePicker'
import { GlassDropdown } from '../components/glass/GlassDropdown'
import { CreatorFilterTabs } from '../components/common/CreatorFilterTabs'
import { FolderIconRenderer } from '../components/common/FolderIconRenderer'
import { CreateFolderModal } from '../components/common/CreateFolderModal'
import { CollapsingHeader } from '../components/layout/CollapsingHeader'
import { useTaskStore } from '../stores/taskStore'
import { useAuthStore } from '../stores/authStore'
import { useNoteStore } from '../stores/noteStore'
import { useFilterSortStore } from '../stores/filterSortStore'
import { showToast } from '../stores/toastStore'
import { useToday } from '../hooks/useToday'
import type { Task } from '../lib/database.types'
import { cn } from '../lib/utils'
import {
  getBucketListFolderId,
  getCustomFolders,
  isBucketTask,
  matchesDueDateFilter,
  sortByCompletedAt,
  sortTasks,
} from '../lib/taskQueries'

export interface TasksPageProps {
  viewType?: 'all' | 'important' | 'completed' | 'bucket-list' | 'folder'
}

const VIEWS = {
  all: {
    badge: 'Workspace',
    icon: <CheckCircleIcon size={16} />,
    color: 'text-lavender-accent',
    title: 'All Tasks',
    subtitle: 'Organize, prioritize, and collaborate on shared tasks.',
    emptyMessage: 'No pending tasks',
  },
  important: {
    badge: 'High Priority',
    icon: <FlameIcon size={16} />,
    color: 'text-rose-500',
    title: 'Important Tasks',
    subtitle: 'Urgent priorities and high-impact action items.',
    emptyMessage: 'No high priority items pending',
  },
  completed: {
    badge: 'Archive',
    icon: <CheckCheckIcon size={16} />,
    color: 'text-emerald-500',
    title: 'Completed Tasks',
    subtitle: 'All finished deliverables and shared accomplishments.',
    emptyMessage: 'No completed tasks yet',
  },
  'bucket-list': {
    badge: 'Bucket List',
    icon: <HeartIcon size={16} />,
    color: 'text-blossom-accent',
    title: 'Bucket List',
    subtitle: 'Things we wanna do together 💕',
    emptyMessage: 'No bucket list items yet 💕',
  },
  folder: {
    badge: 'Folder',
    icon: <FolderIcon size={16} />,
    color: 'text-amber-500',
    title: 'Folder Tasks',
    subtitle: 'Tasks organized inside this project container.',
    emptyMessage: 'No pending tasks',
  },
}

export const TasksPage: React.FC<TasksPageProps> = ({ viewType = 'all' }) => {
  const { folderId } = useParams<{ folderId?: string }>()
  const navigate = useNavigate()
  const today = useToday()

  const tasks = useTaskStore((s) => s.tasks)
  const addTask = useTaskStore((s) => s.addTask)

  const authorizedUser = useAuthStore((s) => s.authorizedUser)
  const partnerUser = useAuthStore((s) => s.partnerUser)
  const folders = useNoteStore((s) => s.folders)
  const hasLoadedFolders = useNoteStore((s) => s.hasLoaded)

  const sortField = useFilterSortStore((s) => s.sortField)
  const sortDirection = useFilterSortStore((s) => s.sortDirection)
  const priorityFilter = useFilterSortStore((s) => s.priorityFilter)
  const dueDateFilter = useFilterSortStore((s) => s.dueDateFilter)
  const folderFilter = useFilterSortStore((s) => s.folderFilter)
  const showBucketListInAll = useFilterSortStore((s) => s.showBucketListInAll)
  const toggleShowBucketListInAll = useFilterSortStore((s) => s.toggleShowBucketListInAll)
  const clearFilters = useFilterSortStore((s) => s.clearFilters)

  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false)
  const [selectedDueDate, setSelectedDueDate] = useState<string | null>(null)
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [isBucketQuickAdd, setIsBucketQuickAdd] = useState(false)

  const [creatorFilter, setCreatorFilter] = useState<'all' | 'mine' | 'partner'>('all')
  // The tabs answer at once, the list follows as soon as it is ready
  const listCreator = useDeferredValue(creatorFilter)
  const [searchQuery, setSearchQuery] = useState('')
  const deferredQuery = useDeferredValue(searchQuery.trim().toLowerCase())
  const [showCompleted, setShowCompleted] = useState(true)

  const bucketListFolderId = getBucketListFolderId(folders)
  const customFolders = getCustomFolders(folders)
  const currentFolder = viewType === 'folder' ? folders.find((f) => f.id === folderId) : undefined
  // The drawer offers this filter in "All Tasks" only, and the chosen folder may be gone by now
  const activeFolderFilter =
    viewType === 'all' && customFolders.some((f) => f.id === folderFilter) ? folderFilter : null
  const newTaskFolder = customFolders.some((f) => f.id === selectedFolder) ? selectedFolder : null

  const folderDropdownOptions = [
    { value: '', label: 'Folder', icon: <FolderIcon size={14} className="text-ink-muted" /> },
    ...customFolders.map((f) => ({
      value: f.id,
      label: f.name,
      icon: <FolderIconRenderer icon={f.icon} size={14} className="flex-shrink-0" />,
    })),
  ]

  // Top-level tasks, without the ones in the bin
  const rootTasks = useMemo(() => tasks.filter((t) => !t.parent_task_id && t.deleted_at === null), [tasks])

  // Open bucket list items, for the number on the toggle
  const bucketListCount = useMemo(
    () => rootTasks.filter((t) => !t.is_completed && isBucketTask(t, bucketListFolderId)).length,
    [rootTasks, bucketListFolderId]
  )

  /** The filters from the drawer. They stay on when the page changes. */
  const passesFilters = useCallback(
    (task: Pick<Task, 'folder_id' | 'priority' | 'due_date' | 'is_completed'>) =>
      (!activeFolderFilter || task.folder_id === activeFolderFilter) &&
      (priorityFilter === null || task.priority === priorityFilter) &&
      matchesDueDateFilter(task, dueDateFilter, today),
    [activeFolderFilter, priorityFilter, dueDateFilter, today]
  )

  const { pendingTasks, completedTasks } = useMemo(() => {
    const matching = rootTasks.filter((task) => {
      const isBucket = isBucketTask(task, bucketListFolderId)

      // Route View Types
      if (viewType === 'important' && task.priority < 2) return false
      if (viewType === 'bucket-list' && !isBucket) return false
      // 'All Tasks' leaves bucket list dreams out unless they are switched on
      if (viewType === 'all' && isBucket && !showBucketListInAll) return false
      if (viewType === 'folder' && task.folder_id !== folderId) return false

      if (
        deferredQuery &&
        !task.title.toLowerCase().includes(deferredQuery) &&
        !task.notes?.toLowerCase().includes(deferredQuery)
      ) {
        return false
      }

      if (listCreator === 'mine' && task.created_by !== authorizedUser?.id) return false
      if (listCreator === 'partner' && task.created_by !== partnerUser?.id) return false

      return passesFilters(task)
    })

    const completed = matching.filter((t) => t.is_completed)
    return {
      pendingTasks: sortTasks(
        matching.filter((t) => !t.is_completed),
        sortField,
        sortDirection
      ),
      // Manual order says nothing about finished tasks: show the latest first
      completedTasks:
        sortField === 'position' ? sortByCompletedAt(completed) : sortTasks(completed, sortField, sortDirection),
    }
  }, [
    rootTasks,
    viewType,
    folderId,
    bucketListFolderId,
    showBucketListInAll,
    deferredQuery,
    listCreator,
    authorizedUser,
    partnerUser,
    passesFilters,
    sortField,
    sortDirection,
  ])

  const listView = [
    listCreator,
    deferredQuery,
    activeFolderFilter,
    priorityFilter,
    dueDateFilter,
    showBucketListInAll,
    sortField,
    sortDirection,
  ].join('|')

  // Deleted folder, here or on the other person's device
  if (viewType === 'folder' && hasLoadedFolders && !currentFolder) return <Navigate to="/tasks" replace />

  const isAddingToBucket = viewType === 'bucket-list' || isBucketQuickAdd

  const handleAdd = async (title: string, chosenPriority: number) => {
    const fields = {
      priority: viewType === 'important' && chosenPriority < 2 ? 3 : chosenPriority,
      due_date: selectedDueDate,
      folder_id: isAddingToBucket ? bucketListFolderId : folderId || newTaskFolder,
    }
    const adding = addTask({ title, ...fields })
    setSelectedDueDate(null)
    setIsBucketQuickAdd(false)

    // Without the new task in the list it would look as if nothing had happened
    setSearchQuery('')
    if (creatorFilter === 'partner') setCreatorFilter('all')
    if (isBucketQuickAdd && (viewType === 'folder' || (viewType === 'all' && !showBucketListInAll))) {
      showToast({ message: 'Added to the Bucket List.' })
    } else if (!passesFilters({ ...fields, is_completed: false })) {
      showToast({ message: 'Added, but your filter hides it.', action: { label: 'Show all', onClick: clearFilters } })
    }
    return (await adding) !== null
  }

  const view = VIEWS[viewType]
  const title = currentFolder?.name ?? view.title
  const icon = currentFolder ? <FolderIconRenderer icon={currentFolder.icon} size={16} /> : view.icon
  const isSubView = viewType === 'important' || viewType === 'completed' || viewType === 'folder'

  return (
    <div className="flex flex-col max-w-4xl mx-auto pb-32 sm:pb-16">
      {/* Mobile Collapsing Large-Title Header (<768px) */}
      <CollapsingHeader title={title} />

      {/* Main Page Content */}
      <div className="flex flex-col gap-2.5 sm:gap-4 px-3.5 sm:px-0 pt-1 sm:pt-0">
        {/* Back to Menu Navigation Button for Sub-Views */}
        {isSubView && (
          <div className="-mb-1">
            <button
              type="button"
              onClick={() => navigate('/menu')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface/80 hover:bg-surface-elevated text-ink font-bold text-xs border border-glass-border shadow-sm transition-all hover:scale-[1.02] active:scale-95 group cursor-pointer select-none"
            >
              <ChevronLeft size={16} className="text-lavender-accent group-hover:-translate-x-0.5 transition-transform" />
              <span>Back to Menu</span>
            </button>
          </div>
        )}

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
          <div className="hidden sm:block">
            <div className={cn('flex items-center gap-2 font-bold text-xs uppercase tracking-wider mb-1', view.color)}>
              {icon}
              <span>{view.badge}</span>
            </div>
            <h1 className="hidden md:block text-xl sm:text-3xl font-extrabold text-ink tracking-tight">{title}</h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-0.5">{view.subtitle}</p>
          </div>

          {/* Search & Sort / Filter */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:w-64">
              <GlassInput
                type="search"
                data-shortcut="search"
                aria-label="Search tasks"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                icon={<SearchIcon size={15} />}
              />
            </div>
            {viewType === 'all' && (
              <button
                type="button"
                onClick={toggleShowBucketListInAll}
                aria-pressed={showBucketListInAll}
                className={cn(
                  'flex items-center gap-1.5 px-3 h-[42px] rounded-2xl text-xs font-bold transition-all border select-none cursor-pointer flex-shrink-0',
                  showBucketListInAll
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400 shadow-sm'
                    : 'bg-surface/80 border-glass-border text-ink-muted hover:text-ink'
                )}
                title={showBucketListInAll ? 'Hide Bucket List items' : 'Show Bucket List items in All Tasks'}
              >
                <HeartIcon size={14} className={cn(showBucketListInAll ? 'text-rose-500 fill-rose-500/40' : 'text-ink-muted')} />
                <span className="hidden min-[380px]:inline">Bucket</span>
                {bucketListCount > 0 && (
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.5 rounded-full font-extrabold',
                      showBucketListInAll
                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                        : 'bg-surface-subtle text-ink-muted'
                    )}
                  >
                    {bucketListCount}
                  </span>
                )}
              </button>
            )}
            <FilterSortDrawer showDueDateFilter={true} showFolderFilter={viewType === 'all'} />
          </div>
        </div>

        {/* Quick Add Task */}
        {viewType !== 'completed' && (
          <QuickAddForm
            placeholder={isAddingToBucket ? 'Add a new dream to the list...' : 'Add a task...'}
            defaultPriority={viewType === 'important' ? 3 : 0}
            onAdd={handleAdd}
          >
            {/* Bucket List Quick Toggle (when not already on bucket-list view) */}
            {viewType !== 'bucket-list' && (
              <button
                type="button"
                onClick={() => setIsBucketQuickAdd(!isBucketQuickAdd)}
                aria-pressed={isBucketQuickAdd}
                className={cn(
                  'h-7 px-2.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1 cursor-pointer border select-none flex-shrink-0',
                  isBucketQuickAdd
                    ? 'bg-rose-500/15 border-rose-500/30 text-rose-600 dark:text-rose-400 shadow-sm'
                    : 'bg-surface/80 border-glass-border text-ink-muted hover:text-ink'
                )}
                title={isBucketQuickAdd ? 'Adding as Bucket List dream' : 'Mark as Bucket List dream'}
              >
                <HeartIcon size={14} className={cn(isBucketQuickAdd ? 'text-rose-500 fill-rose-500/40' : 'text-ink-muted')} />
                <span>Bucket</span>
              </button>
            )}

            {/* Custom Glass Date Picker */}
            <GlassDatePicker value={selectedDueDate} onChange={setSelectedDueDate} size="sm" className="flex-shrink-0" />

            {/* Custom Glass Dropdown for Folder */}
            {viewType === 'all' && !isBucketQuickAdd && (
              <GlassDropdown
                options={folderDropdownOptions}
                value={newTaskFolder || ''}
                onChange={(val) => setSelectedFolder(val || null)}
                placeholder="Folder"
                size="sm"
                className="flex-shrink-0 w-[130px]"
                actionItem={{
                  label: 'Create New Folder...',
                  icon: <PlusIcon size={14} className="text-lavender-accent" />,
                  onClick: () => setIsFolderModalOpen(true),
                }}
              />
            )}
          </QuickAddForm>
        )}

        {/* Centralized Full-Width Creator Filter Tabs */}
        <CreatorFilterTabs
          value={creatorFilter}
          onChange={setCreatorFilter}
          allLabel="All"
        />

        {viewType === 'completed' ? (
          <TaskList
            tasks={completedTasks}
            pageSize={50}
            view={listView}
            emptyMessage={view.emptyMessage}
            emptySubtext="Complete tasks to celebrate achievements together here!"
          />
        ) : (
          <>
            {/* Pending Tasks List */}
            <TaskList
              tasks={pendingTasks}
              view={listView}
              sortable={sortField === 'position' && sortDirection === 'asc'}
              emptyMessage={view.emptyMessage}
              emptySubtext={
                viewType === 'bucket-list'
                  ? 'Add things you wanna do together using the box above.'
                  : 'Add new items using the field above or switch active filters.'
              }
            />

            {/* Completed Tasks Accordion */}
            {completedTasks.length > 0 && (
              <div className="mt-4 pt-4 border-t border-glass-border-subtle flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => setShowCompleted(!showCompleted)}
                  aria-expanded={showCompleted}
                  className="flex items-center gap-2 py-2 -my-2 text-xs font-bold text-ink-muted hover:text-ink transition-colors w-fit"
                >
                  <CheckCheckIcon size={16} className="text-emerald-500" />
                  <span>Completed ({completedTasks.length})</span>
                </button>

                {showCompleted && <TaskList tasks={completedTasks} pageSize={20} view={listView} />}
              </div>
            )}
          </>
        )}

        {/* New Folder Modal */}
        <CreateFolderModal
          isOpen={isFolderModalOpen}
          onClose={() => setIsFolderModalOpen(false)}
          onCreated={(id) => setSelectedFolder(id)}
        />
      </div>
    </div>
  )
}
